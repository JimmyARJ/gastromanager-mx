import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CfdiService } from './cfdi.service';
import { buildCfdiGlobalPayload } from './domain/cfdi-builder';
import { EmitirFacturaGlobalDto } from './dto/cfdi.dto';
import { EmisorFiscalService } from './emisor-fiscal.service';

export interface ConciliacionGlobalResult {
  fechaInicio: string;
  fechaFin: string;
  ordenesCobradasCount: number;
  ordenesIndividualesCount: number;
  ordenesEnGlobalCount: number;
  ordenesPendientesCount: number;
  totalVentasCobradas: string;
  totalFacturadoIndividual: string;
  totalFacturadoGlobal: string;
  totalPendienteGlobal: string;
  cuadreExacto: boolean;
}

@Injectable()
export class FacturaGlobalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly emisorService: EmisorFiscalService,
    private readonly cfdiService: CfdiService,
  ) {}

  private parseRange(fechaInicioIso: string, fechaFinIso: string): { inicio: Date; fin: Date } {
    const inicio = new Date(fechaInicioIso);
    const fin = new Date(fechaFinIso);
    if (Number.isNaN(inicio.getTime()) || Number.isNaN(fin.getTime()) || fin < inicio) {
      throw new BadRequestException({
        code: 'PERIODO_GLOBAL_INVALIDO',
        mensaje: 'El rango de fechas para la factura global no es válido.',
      });
    }
    return { inicio, fin };
  }

  async conciliarPeriodo(
    tenantId: string,
    fechaInicioIso: string,
    fechaFinIso: string,
  ): Promise<ConciliacionGlobalResult> {
    const { inicio, fin } = this.parseRange(fechaInicioIso, fechaFinIso);
    const ordenes = await this.prisma.runAsTenant(tenantId, (tx) =>
      tx.orden.findMany({
        where: {
          tenantId,
          estatus: { in: ['cerrada', 'pagada'] },
          fechaCierre: { gte: inicio, lte: fin },
        },
        include: {
          cfdis: {
            where: {
              tipo: 'INDIVIDUAL',
              estado: { in: ['PENDIENTE', 'TIMBRADO', 'PENDIENTE_CANCELACION'] },
            },
            select: { id: true },
          },
          cfdiLinks: { where: { activa: true }, select: { id: true } },
        },
      }),
    );

    let totalVentas = new Prisma.Decimal(0);
    let totalInd = new Prisma.Decimal(0);
    let totalGlob = new Prisma.Decimal(0);
    let totalPend = new Prisma.Decimal(0);
    let countInd = 0;
    let countGlob = 0;
    let countPend = 0;

    for (const o of ordenes) {
      totalVentas = totalVentas.plus(o.total);
      if (o.cfdis.length > 0) {
        totalInd = totalInd.plus(o.total);
        countInd++;
      } else if (o.cfdiLinks.length > 0) {
        totalGlob = totalGlob.plus(o.total);
        countGlob++;
      } else {
        totalPend = totalPend.plus(o.total);
        countPend++;
      }
    }

    return {
      fechaInicio: inicio.toISOString(),
      fechaFin: fin.toISOString(),
      ordenesCobradasCount: ordenes.length,
      ordenesIndividualesCount: countInd,
      ordenesEnGlobalCount: countGlob,
      ordenesPendientesCount: countPend,
      totalVentasCobradas: totalVentas.toFixed(2),
      totalFacturadoIndividual: totalInd.toFixed(2),
      totalFacturadoGlobal: totalGlob.toFixed(2),
      totalPendienteGlobal: totalPend.toFixed(2),
      cuadreExacto: totalInd.plus(totalGlob).plus(totalPend).equals(totalVentas),
    };
  }

  private async obtenerElegiblesTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    range: { inicio: Date; fin: Date },
  ) {
    const lock = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM "emisores_fiscales" WHERE tenant_id = ${tenantId}::uuid FOR UPDATE
    `;
    if (lock.length === 0) {
      throw new BadRequestException({
        code: 'EMISOR_NO_CONFIGURADO',
        mensaje: 'Configura los datos fiscales del emisor antes de emitir factura global.',
      });
    }
    const emisor = await tx.emisorFiscal.findUniqueOrThrow({ where: { tenantId } });
    if (emisor.csdModoCustodia === 'NO_CARGADO') {
      throw new BadRequestException({
        code: 'CSD_NO_CARGADO',
        mensaje: 'Carga el CSD antes de emitir la factura global.',
      });
    }
    const tenant = await tx.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { ivaTasa: true },
    });
    const candidatas = await tx.orden.findMany({
      where: {
        tenantId,
        estatus: { in: ['cerrada', 'pagada'] },
        fechaCierre: { gte: range.inicio, lte: range.fin },
      },
      include: {
        pagos: true,
        cfdis: {
          where: {
            tipo: 'INDIVIDUAL',
            estado: { in: ['PENDIENTE', 'TIMBRADO', 'PENDIENTE_CANCELACION'] },
          },
          select: { id: true },
        },
        cfdiLinks: { where: { activa: true }, select: { id: true } },
      },
      orderBy: { id: 'asc' },
    });
    const elegibles = candidatas.filter((o) => o.cfdis.length === 0 && o.cfdiLinks.length === 0);
    if (elegibles.length === 0) {
      throw new BadRequestException({
        code: 'PERIODO_SIN_VENTAS_FACTURABLES',
        mensaje: 'No existen órdenes pagadas pendientes de facturar en el periodo seleccionado.',
      });
    }
    return { emisor, tenant, elegibles };
  }

  private buildCfdiGlobalData(params: {
    cfdiId: string;
    tenantId: string;
    referenciaIdempotencia: string;
    serie: string;
    folioFiscal: number;
    payload: ReturnType<typeof buildCfdiGlobalPayload>;
    dto: EmitirFacturaGlobalDto;
    range: { inicio: Date; fin: Date };
    ordenesIncluidas: number;
    actorId: number | null;
  }) {
    return {
      id: params.cfdiId,
      tenantId: params.tenantId,
      ordenId: null,
      tipo: 'GLOBAL',
      estado: 'PENDIENTE',
      referenciaIdempotencia: params.referenciaIdempotencia,
      serie: params.serie,
      folioFiscal: params.folioFiscal,
      formaPago: params.payload.formaPago,
      metodoPago: params.payload.metodoPago,
      receptorRfc: params.payload.receptor.rfc,
      receptorNombre: params.payload.receptor.nombre,
      receptorSnapshot: params.payload.receptor as unknown as Prisma.InputJsonValue,
      payloadSnapshot: params.payload as unknown as Prisma.InputJsonValue,
      subtotal: new Prisma.Decimal(params.payload.subTotal),
      descuento: new Prisma.Decimal('0.00'),
      impuestos: new Prisma.Decimal(params.payload.totalImpuestosTrasladados),
      total: new Prisma.Decimal(params.payload.total),
      periodoGlobal: {
        periodicidad: params.dto.periodicidad,
        mes: params.dto.mes,
        anio: params.dto.anio,
        fechaInicio: params.range.inicio.toISOString(),
        fechaFin: params.range.fin.toISOString(),
        ordenesIncluidas: params.ordenesIncluidas,
      } as unknown as Prisma.InputJsonValue,
      emitidoPor: params.actorId,
    };
  }

  private async persistirGlobalTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      dto: EmitirFacturaGlobalDto;
      range: { inicio: Date; fin: Date };
      actorId: number | null;
    },
  ) {
    const { emisor, tenant, elegibles } = await this.obtenerElegiblesTx(
      tx,
      params.tenantId,
      params.range,
    );
    const folioFiscal = emisor.siguienteFolioGlobal;
    await tx.emisorFiscal.update({
      where: { tenantId: params.tenantId },
      data: { siguienteFolioGlobal: { increment: 1 } },
    });

    const cfdiId = randomUUID();
    const referenciaIdempotencia = `cfdi-global:${params.tenantId}:${cfdiId}`;
    const payload = buildCfdiGlobalPayload({
      referenciaIdempotencia,
      emisor,
      folioFiscal,
      fecha: new Date().toISOString().slice(0, 19),
      periodicidad: params.dto.periodicidad,
      meses: params.dto.mes,
      anio: params.dto.anio,
      ivaTasa: tenant.ivaTasa.toString(),
      ordenes: elegibles.map((o) => ({
        folio: o.folio,
        subtotal: o.subtotal.toFixed(2),
        descuento: o.descuento.toFixed(2),
        impuestos: o.impuestos.toFixed(2),
        total: o.total.toFixed(2),
        pagos: o.pagos.map((p) => ({ metodoPago: p.metodoPago, monto: p.monto.toFixed(2) })),
      })),
    });

    const cfdi = await tx.cfdi.create({
      data: this.buildCfdiGlobalData({
        cfdiId,
        tenantId: params.tenantId,
        referenciaIdempotencia,
        serie: emisor.serieGlobal,
        folioFiscal,
        payload,
        dto: params.dto,
        range: params.range,
        ordenesIncluidas: elegibles.length,
        actorId: params.actorId,
      }),
    });

    await tx.cfdiOrden.createMany({
      data: elegibles.map((o) => ({
        tenantId: params.tenantId,
        cfdiId: cfdi.id,
        ordenId: o.id,
        activa: true,
      })),
    });
    await tx.cfdiJob.create({
      data: {
        tenantId: params.tenantId,
        cfdiId: cfdi.id,
        estado: 'PENDIENTE',
        intentos: 0,
        maxIntentos: 5,
      },
    });

    return { cfdi, ordenesIncluidas: elegibles.length };
  }

  async emitirFacturaGlobal(tenantId: string, dto: EmitirFacturaGlobalDto, actorId: number | null) {
    await this.emisorService.validarEnCatalogo(
      'c_Periodicidad',
      dto.periodicidad,
      'PERIODICIDAD_INVALIDA',
    );
    await this.emisorService.validarEnCatalogo('c_Meses', dto.mes, 'MES_GLOBAL_INVALIDO');
    const range = this.parseRange(dto.fechaInicio, dto.fechaFin);

    const created = await this.prisma.runAsTenant(tenantId, (tx) =>
      this.persistirGlobalTx(tx, { tenantId, dto, range, actorId }),
    );
    const timbrado = await this.cfdiService.ejecutarTimbradoDeCfdi(
      tenantId,
      created.cfdi.id,
      actorId,
    );

    await this.audit.record(
      actorId,
      'EMITIR_CFDI_GLOBAL',
      'cfdis',
      timbrado.uuidFiscal ?? timbrado.id,
      null,
      { ordenesIncluidas: created.ordenesIncluidas, total: timbrado.total.toFixed(2) },
      tenantId,
    );

    const conciliacion = await this.conciliarPeriodo(tenantId, dto.fechaInicio, dto.fechaFin);
    return { cfdi: timbrado, ordenesIncluidas: created.ordenesIncluidas, conciliacion };
  }
}
