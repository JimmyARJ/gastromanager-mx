import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { buildCfdiIndividualPayload } from './domain/cfdi-builder';
import { validarCodigoPostalMx, validarRfcMx } from './domain/csd-vault';
import { EmitirCfdiOrdenDto } from './dto/cfdi.dto';
import { EmisorFiscalService } from './emisor-fiscal.service';
import { FiscalProviderError } from './providers/fake-fiscal.provider';
import {
  CfdiPayload,
  FISCAL_PROVIDER,
  FiscalProvider,
  TimbradoResult,
} from './providers/fiscal-provider.interface';

const BACKOFF_SECONDS = [30, 120, 600, 1800, 7200];

export function computeNextBackoffDate(intento: number, now = new Date()): Date {
  const idx = Math.min(Math.max(0, intento - 1), BACKOFF_SECONDS.length - 1);
  return new Date(now.getTime() + BACKOFF_SECONDS[idx] * 1000);
}

export function sha256Hex(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

@Injectable()
export class CfdiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly emisorService: EmisorFiscalService,
    @Inject(FISCAL_PROVIDER) private readonly fiscalProvider: FiscalProvider,
  ) {}

  private async validarReceptorDto(dto: EmitirCfdiOrdenDto): Promise<void> {
    const rfc = dto.rfc.trim().toUpperCase();
    if (!validarRfcMx(rfc)) {
      throw new BadRequestException({
        code: 'SAT_RFC_RECEPTOR_INVALIDO',
        mensaje: 'El RFC del receptor no tiene un formato válido ante el SAT.',
      });
    }
    if (!validarCodigoPostalMx(dto.codigoPostal)) {
      throw new BadRequestException({
        code: 'SAT_CP_RECEPTOR_INVALIDO',
        mensaje: 'El código postal del receptor debe tener 5 dígitos.',
      });
    }
    await this.emisorService.validarEnCatalogo(
      'c_RegimenFiscal',
      dto.regimenFiscal,
      'REGIMEN_FISCAL_INVALIDO',
    );
    await this.emisorService.validarEnCatalogo('c_UsoCFDI', dto.usoCfdi, 'USO_CFDI_INVALIDO');
  }

  private async validarPrecondicionesOrdenTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    ordenId: bigint,
  ) {
    const emisorRows = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM "emisores_fiscales" WHERE tenant_id = ${tenantId}::uuid FOR UPDATE
    `;
    if (emisorRows.length === 0) {
      throw new BadRequestException({
        code: 'EMISOR_NO_CONFIGURADO',
        mensaje: 'El restaurante no ha configurado sus datos fiscales de emisor.',
      });
    }

    const emisor = await tx.emisorFiscal.findUniqueOrThrow({ where: { tenantId } });
    if (emisor.csdModoCustodia === 'NO_CARGADO') {
      throw new BadRequestException({
        code: 'CSD_NO_CARGADO',
        mensaje: 'Debe cargarse el Certificado de Sello Digital (CSD) antes de emitir CFDI.',
      });
    }

    const orden = await tx.orden.findUnique({
      where: { id: ordenId },
      include: {
        tenant: { select: { ivaTasa: true } },
        detalles: { where: { estado: { not: 'cancelado' } }, include: { producto: true } },
        pagos: true,
      },
    });
    if (!orden) {
      throw new NotFoundException({
        code: 'ORDEN_NO_ENCONTRADA',
        mensaje: 'No se encontró la orden solicitada.',
      });
    }
    if (!['cerrada', 'pagada'].includes(orden.estatus)) {
      throw new BadRequestException({
        code: 'ORDEN_NO_PAGADA',
        mensaje: 'Solo es posible emitir CFDI para órdenes completamente pagadas.',
      });
    }

    const cfdiActivo = await tx.cfdi.findFirst({
      where: {
        tenantId,
        ordenId,
        tipo: 'INDIVIDUAL',
        estado: { in: ['PENDIENTE', 'TIMBRADO', 'PENDIENTE_CANCELACION'] },
      },
    });
    if (cfdiActivo) {
      throw new ConflictException({
        code: 'ORDEN_YA_FACTURADA',
        mensaje: `La orden ya cuenta con un CFDI activo (${cfdiActivo.serie}-${cfdiActivo.folioFiscal}).`,
        cfdiId: cfdiActivo.id,
      });
    }

    const enGlobal = await tx.cfdiOrden.findFirst({
      where: { tenantId, ordenId, activa: true },
    });
    if (enGlobal) {
      throw new ConflictException({
        code: 'ORDEN_EN_FACTURA_GLOBAL',
        mensaje:
          'Este ticket ya fue incluido en una factura global timbrada. Solicita apoyo en caja/administración.',
      });
    }

    return { emisor, orden };
  }

  async emitirParaOrden(
    tenantId: string,
    ordenId: bigint,
    dto: EmitirCfdiOrdenDto,
    actorId: number | null,
  ) {
    await this.validarReceptorDto(dto);

    const receptor = {
      rfc: dto.rfc.trim().toUpperCase(),
      nombre: dto.nombre.trim().toUpperCase(),
      domicilioFiscalReceptor: dto.codigoPostal.trim(),
      regimenFiscalReceptor: dto.regimenFiscal.trim(),
      usoCfdi: dto.usoCfdi.trim(),
    };

    const created = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const { emisor, orden } = await this.validarPrecondicionesOrdenTx(tx, tenantId, ordenId);
      const folioFiscal = emisor.siguienteFolio;
      await tx.emisorFiscal.update({
        where: { tenantId },
        data: { siguienteFolio: { increment: 1 } },
      });

      const cfdiId = randomUUID();
      const referenciaIdempotencia = `cfdi:${tenantId}:${cfdiId}`;
      const payload = this.armarPayloadIndividual(
        orden,
        emisor,
        receptor,
        folioFiscal,
        referenciaIdempotencia,
      );

      const cfdi = await tx.cfdi.create({
        data: {
          id: cfdiId,
          tenantId,
          ordenId,
          tipo: 'INDIVIDUAL',
          estado: 'PENDIENTE',
          referenciaIdempotencia,
          serie: emisor.serie,
          folioFiscal,
          formaPago: payload.formaPago,
          metodoPago: payload.metodoPago,
          receptorRfc: receptor.rfc,
          receptorNombre: receptor.nombre,
          receptorSnapshot: receptor as unknown as Prisma.InputJsonValue,
          payloadSnapshot: payload as unknown as Prisma.InputJsonValue,
          subtotal: new Prisma.Decimal(payload.subTotal),
          descuento: new Prisma.Decimal(payload.descuento ?? '0.00'),
          impuestos: new Prisma.Decimal(payload.totalImpuestosTrasladados),
          total: new Prisma.Decimal(payload.total),
          emitidoPor: actorId,
        },
      });

      await tx.cfdiJob.create({
        data: {
          tenantId,
          cfdiId: cfdi.id,
          estado: 'PENDIENTE',
          intentos: 0,
          maxIntentos: 5,
          proximoIntentoEn: new Date(),
        },
      });

      return cfdi;
    });

    if (dto.guardarCliente) {
      await this.emisorService.guardarClienteFrecuente({
        rfc: receptor.rfc,
        razonSocial: receptor.nombre,
        regimenFiscal: receptor.regimenFiscalReceptor,
        usoCfdi: receptor.usoCfdi,
        codigoPostal: receptor.domicilioFiscalReceptor,
        correo: dto.correo,
      });
    }

    return this.ejecutarTimbradoDeCfdi(tenantId, created.id, actorId);
  }

  private armarPayloadIndividual(
    orden: {
      total: Prisma.Decimal;
      descuento: Prisma.Decimal;
      tenant: { ivaTasa: Prisma.Decimal };
      detalles: Array<{
        cantidad: number;
        precioUnitario: Prisma.Decimal;
        modificadores: Prisma.JsonValue;
        producto: {
          nombre: string;
          ivaIncluido: boolean;
          claveProdServ: string | null;
          claveUnidad: string | null;
          objetoImp: string | null;
        };
      }>;
      pagos: Array<{ metodoPago: string; monto: Prisma.Decimal }>;
    },
    emisor: {
      rfc: string;
      razonSocial: string;
      regimenFiscal: string;
      codigoPostal: string;
      serie: string;
    },
    receptor: CfdiPayload['receptor'],
    folioFiscal: number,
    referenciaIdempotencia: string,
  ): CfdiPayload {
    try {
      return buildCfdiIndividualPayload({
        referenciaIdempotencia,
        emisor,
        receptor,
        folioFiscal,
        fecha: new Date().toISOString().slice(0, 19),
        ivaIncluido: orden.detalles[0]?.producto.ivaIncluido ?? true,
        ivaTasa: orden.tenant.ivaTasa.toString(),
        ordenTotalTicket: orden.total.toFixed(2),
        ordenDescuentoTicket: orden.descuento.toFixed(2),
        pagos: orden.pagos.map((p) => ({ metodoPago: p.metodoPago, monto: p.monto.toFixed(2) })),
        conceptos: orden.detalles.map((d) => ({
          nombre: d.producto.nombre,
          cantidad: d.cantidad,
          precioUnitario: d.precioUnitario.toFixed(2),
          modificadoresExtra: this.sumarModificadores(d.modificadores),
          claveProdServ: d.producto.claveProdServ,
          claveUnidad: d.producto.claveUnidad,
          objetoImp: d.producto.objetoImp,
        })),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ERROR_CONSTRUCCION_CFDI';
      const code = msg.includes('PRODUCTO_SIN_DATOS_FISCALES')
        ? 'PRODUCTO_SIN_DATOS_FISCALES'
        : 'ERROR_CONSTRUCCION_CFDI';
      throw new BadRequestException({ code, mensaje: msg });
    }
  }

  private sumarModificadores(mods: Prisma.JsonValue): string {
    if (!Array.isArray(mods)) return '0.00';
    let total = new Prisma.Decimal(0);
    for (const m of mods) {
      if (m && typeof m === 'object' && 'precioExtra' in m) {
        const val = (m as { precioExtra?: string | number }).precioExtra;
        if (val !== undefined && val !== null) {
          total = total.plus(new Prisma.Decimal(val));
        }
      }
    }
    return total.toFixed(2);
  }

  async procesarSiguienteTrabajo(tenantId: string) {
    const claimed = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; cfdi_id: string }>>`
        SELECT id, cfdi_id
        FROM "cfdi_jobs"
        WHERE tenant_id = ${tenantId}::uuid
          AND estado = 'PENDIENTE'
          AND proximo_intento_en <= NOW()
        ORDER BY proximo_intento_en ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      `;
      if (rows.length === 0) return null;

      await tx.cfdiJob.update({
        where: { id: rows[0].id },
        data: { estado: 'PROCESANDO' },
      });
      return rows[0];
    });

    if (!claimed) return null;
    return this.ejecutarTimbradoDeCfdi(tenantId, claimed.cfdi_id, null);
  }

  async ejecutarTimbradoDeCfdi(tenantId: string, cfdiId: string, actorId: number | null) {
    const cfdi = await this.prisma.runAsTenant(tenantId, (tx) =>
      tx.cfdi.findUnique({ where: { id: cfdiId } }),
    );
    if (!cfdi) {
      throw new NotFoundException({ code: 'CFDI_NO_ENCONTRADO', mensaje: 'CFDI no encontrado.' });
    }
    if (cfdi.estado === 'TIMBRADO') {
      return cfdi;
    }

    const payload = cfdi.payloadSnapshot as unknown as CfdiPayload;
    const nuevoIntento = cfdi.intentos + 1;

    try {
      let resultado: TimbradoResult | null = null;
      if (cfdi.resultadoIncierto || cfdi.intentos > 0) {
        resultado = await this.fiscalProvider.consultarPorReferencia(cfdi.referenciaIdempotencia);
      }
      if (!resultado) {
        resultado = await this.fiscalProvider.timbrar(payload);
      }

      const xmlSha256 = sha256Hex(resultado.xml);
      const timbrado = await this.prisma.runAsTenant(tenantId, async (tx) => {
        const updated = await tx.cfdi.update({
          where: { id: cfdiId },
          data: {
            estado: 'TIMBRADO',
            uuidFiscal: resultado.uuid,
            fechaTimbrado: resultado.fechaTimbrado,
            xmlContent: resultado.xml,
            xmlSha256,
            pdfBase64: resultado.pdfBase64,
            intentos: nuevoIntento,
            resultadoIncierto: false,
            ultimoErrorCodigo: null,
            ultimoErrorMensaje: null,
          },
        });
        await tx.cfdiJob.updateMany({
          where: { cfdiId },
          data: { estado: 'COMPLETADO', intentos: nuevoIntento, ultimoError: null },
        });
        return updated;
      });

      await this.audit.record(
        actorId ?? cfdi.emitidoPor,
        'TIMBRAR_CFDI',
        'cfdis',
        timbrado.uuidFiscal ?? timbrado.id,
        null,
        { tipo: timbrado.tipo, serie: timbrado.serie, folio: timbrado.folioFiscal },
        tenantId,
      );
      return timbrado;
    } catch (err) {
      return this.registrarFalloTimbrado(tenantId, cfdiId, nuevoIntento, err);
    }
  }

  private async registrarFalloTimbrado(
    tenantId: string,
    cfdiId: string,
    nuevoIntento: number,
    err: unknown,
  ) {
    const isProviderErr = err instanceof FiscalProviderError;
    const code = isProviderErr ? err.code : 'PAC_ERROR_INESPERADO';
    const message = err instanceof Error ? err.message : 'Error al comunicar con el PAC.';
    const retryable = isProviderErr ? err.retryable : true;
    const uncertain = isProviderErr ? err.uncertainOutcome : true;
    const agotado = !retryable || nuevoIntento >= 5;

    const updated = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const rec = await tx.cfdi.update({
        where: { id: cfdiId },
        data: {
          estado: agotado ? 'ERROR' : 'PENDIENTE',
          intentos: nuevoIntento,
          resultadoIncierto: uncertain,
          ultimoErrorCodigo: code.slice(0, 60),
          ultimoErrorMensaje: message,
        },
      });
      await tx.cfdiJob.updateMany({
        where: { cfdiId },
        data: {
          estado: agotado ? 'ERROR' : 'PENDIENTE',
          intentos: nuevoIntento,
          proximoIntentoEn: computeNextBackoffDate(nuevoIntento),
          ultimoError: `${code}: ${message}`,
        },
      });
      return rec;
    });

    if (agotado) {
      await this.audit.record(
        null,
        'ERROR_TIMBRADO_CFDI',
        'cfdis',
        cfdiId,
        null,
        { code, intentos: nuevoIntento },
        tenantId,
      );
    }

    return updated;
  }

  async listarCfdis(filtros: { estado?: string; rfc?: string; desde?: string; hasta?: string }) {
    return this.prisma.withTenant((tx) =>
      tx.cfdi.findMany({
        where: {
          ...(filtros.estado ? { estado: filtros.estado } : {}),
          ...(filtros.rfc ? { receptorRfc: { contains: filtros.rfc.toUpperCase() } } : {}),
          ...(filtros.desde || filtros.hasta
            ? {
                createdAt: {
                  ...(filtros.desde ? { gte: new Date(filtros.desde) } : {}),
                  ...(filtros.hasta ? { lte: new Date(filtros.hasta) } : {}),
                },
              }
            : {}),
        },
        select: {
          id: true,
          ordenId: true,
          tipo: true,
          estado: true,
          serie: true,
          folioFiscal: true,
          uuidFiscal: true,
          formaPago: true,
          receptorRfc: true,
          receptorNombre: true,
          subtotal: true,
          descuento: true,
          impuestos: true,
          total: true,
          intentos: true,
          ultimoErrorCodigo: true,
          ultimoErrorMensaje: true,
          motivoCancelacion: true,
          fechaTimbrado: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    );
  }

  async obtenerDetalle(cfdiId: string) {
    const cfdi = await this.prisma.withTenant((tx) =>
      tx.cfdi.findUnique({ where: { id: cfdiId } }),
    );
    if (!cfdi) {
      throw new NotFoundException({ code: 'CFDI_NO_ENCONTRADO', mensaje: 'CFDI no encontrado.' });
    }
    return {
      ...cfdi,
      ordenId: cfdi.ordenId?.toString() ?? null,
    };
  }
}
