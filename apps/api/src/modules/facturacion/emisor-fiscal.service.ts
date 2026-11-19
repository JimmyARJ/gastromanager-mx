import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  EmisorSafeView,
  encryptCsdSecret,
  sanitizeEmisorResponse,
  validarCodigoPostalMx,
  validarRfcMx,
} from './domain/csd-vault';
import {
  ActualizarProductosFiscalesMasivoDto,
  CargarCsdDto,
  UpsertClienteFacturacionDto,
  UpsertEmisorFiscalDto,
} from './dto/emisor.dto';
import { FISCAL_PROVIDER, FiscalProvider } from './providers/fiscal-provider.interface';

@Injectable()
export class EmisorFiscalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    @Inject(FISCAL_PROVIDER) private readonly fiscalProvider: FiscalProvider,
  ) {}

  async listarCatalogos(catalogo?: string) {
    const rows = await this.prisma.satCatalogo.findMany({
      where: {
        vigente: true,
        ...(catalogo ? { catalogo } : {}),
      },
      orderBy: [{ catalogo: 'asc' }, { clave: 'asc' }],
    });

    if (catalogo) {
      return rows;
    }

    const grouped: Record<string, typeof rows> = {};
    for (const row of rows) {
      if (!grouped[row.catalogo]) grouped[row.catalogo] = [];
      grouped[row.catalogo].push(row);
    }
    return grouped;
  }

  async validarEnCatalogo(catalogo: string, clave: string, errorCode: string): Promise<void> {
    const found = await this.prisma.satCatalogo.findUnique({
      where: { catalogo_clave: { catalogo, clave } },
    });
    if (!found || !found.vigente) {
      throw new BadRequestException({
        code: errorCode,
        mensaje: `La clave "${clave}" no es válida en el catálogo SAT ${catalogo}.`,
      });
    }
  }

  async obtenerEmisor(): Promise<EmisorSafeView | null> {
    const emisor = await this.prisma.withTenant((tx, tenantId) =>
      tx.emisorFiscal.findUnique({ where: { tenantId } }),
    );
    return emisor ? sanitizeEmisorResponse(emisor) : null;
  }

  async guardarEmisor(actorId: number, dto: UpsertEmisorFiscalDto): Promise<EmisorSafeView> {
    const rfc = dto.rfc.trim().toUpperCase();
    if (!validarRfcMx(rfc)) {
      throw new BadRequestException({
        code: 'RFC_EMISOR_INVALIDO',
        mensaje: 'El RFC del emisor no cumple con el formato oficial del SAT (12 o 13 caracteres).',
      });
    }
    if (!validarCodigoPostalMx(dto.codigoPostal)) {
      throw new BadRequestException({
        code: 'CP_EMISOR_INVALIDO',
        mensaje: 'El código postal de expedición debe contener exactamente 5 dígitos.',
      });
    }

    await this.validarEnCatalogo('c_RegimenFiscal', dto.regimenFiscal, 'REGIMEN_FISCAL_INVALIDO');
    if (dto.periodicidadGlobal) {
      await this.validarEnCatalogo(
        'c_Periodicidad',
        dto.periodicidadGlobal,
        'PERIODICIDAD_INVALIDA',
      );
    }
    if (dto.claveUnidadDefault) {
      await this.validarEnCatalogo(
        'c_ClaveUnidad',
        dto.claveUnidadDefault,
        'CLAVE_UNIDAD_INVALIDA',
      );
    }
    if (dto.objetoImpDefault) {
      await this.validarEnCatalogo('c_ObjetoImp', dto.objetoImpDefault, 'OBJETO_IMP_INVALIDO');
    }

    const { saved, tenantId } = await this.prisma.withTenant(async (tx, tid) => {
      const data = {
        rfc,
        razonSocial: dto.razonSocial.trim().toUpperCase(),
        regimenFiscal: dto.regimenFiscal.trim(),
        codigoPostal: dto.codigoPostal.trim(),
        ...(dto.serie ? { serie: dto.serie.trim().toUpperCase() } : {}),
        ...(dto.serieGlobal ? { serieGlobal: dto.serieGlobal.trim().toUpperCase() } : {}),
        ...(dto.periodicidadGlobal ? { periodicidadGlobal: dto.periodicidadGlobal } : {}),
        ...(dto.plazoAutofacturaModo ? { plazoAutofacturaModo: dto.plazoAutofacturaModo } : {}),
        ...(dto.plazoAutofacturaDias !== undefined
          ? { plazoAutofacturaDias: dto.plazoAutofacturaDias }
          : {}),
        ...(dto.claveProdServDefault ? { claveProdServDefault: dto.claveProdServDefault } : {}),
        ...(dto.claveUnidadDefault ? { claveUnidadDefault: dto.claveUnidadDefault } : {}),
        ...(dto.objetoImpDefault ? { objetoImpDefault: dto.objetoImpDefault } : {}),
      };

      const record = await tx.emisorFiscal.upsert({
        where: { tenantId: tid },
        create: { tenantId: tid, ...data },
        update: data,
      });
      return { saved: record, tenantId: tid };
    });

    await this.audit.record(
      actorId,
      'CONFIG_FISCAL',
      'emisores_fiscales',
      saved.id.toString(),
      null,
      { rfc: saved.rfc, regimenFiscal: saved.regimenFiscal, codigoPostal: saved.codigoPostal },
      tenantId,
    );

    return sanitizeEmisorResponse(saved);
  }

  async cargarCsd(actorId: number, dto: CargarCsdDto): Promise<EmisorSafeView> {
    const ctx = await this.prisma.withTenant(async (tx, tenantId) => {
      const emisor = await tx.emisorFiscal.findUnique({ where: { tenantId } });
      if (!emisor) {
        throw new NotFoundException({
          code: 'EMISOR_NO_CONFIGURADO',
          mensaje: 'Configura primero los datos fiscales del emisor antes de cargar el CSD.',
        });
      }
      return { emisor, tenantId };
    });

    let updateData: Record<string, unknown>;
    if (this.fiscalProvider.supportsCsdCustody && this.fiscalProvider.cargarCsd) {
      const res = await this.fiscalProvider.cargarCsd({
        tenantId: ctx.tenantId,
        rfc: ctx.emisor.rfc,
        cerBase64: dto.cerBase64,
        keyBase64: dto.keyBase64,
        csdPassword: dto.csdPassword,
        noCertificado: dto.noCertificado,
      });
      updateData = {
        csdModoCustodia: 'PAC_DELEGADO',
        csdNoCertificado: res.noCertificado,
        csdVigenteDesde: res.vigenteDesde,
        csdVigenteHasta: res.vigenteHasta,
        csdPacRef: res.pacCsdRef,
        csdCerCifrado: null,
        csdKeyCifrado: null,
        csdPasswordCifrado: null,
        csdKeyVersion: null,
      };
    } else {
      const masterKey =
        this.config.get<string>('FISCAL_CSD_MASTER_KEY') ??
        this.config.getOrThrow<string>('JWT_SECRET');
      const keyVersion = this.config.get<string>('FISCAL_CSD_KEY_VERSION') ?? 'v1';
      updateData = {
        csdModoCustodia: 'AES_256_GCM_LOCAL',
        csdNoCertificado: dto.noCertificado ?? 'LOCAL_CSD',
        csdVigenteDesde: dto.vigenteDesde ? new Date(dto.vigenteDesde) : new Date(),
        csdVigenteHasta: dto.vigenteHasta
          ? new Date(dto.vigenteHasta)
          : new Date(Date.now() + 4 * 365 * 24 * 60 * 60 * 1000),
        csdPacRef: null,
        csdCerCifrado: encryptCsdSecret(dto.cerBase64, ctx.tenantId, masterKey, keyVersion),
        csdKeyCifrado: encryptCsdSecret(dto.keyBase64, ctx.tenantId, masterKey, keyVersion),
        csdPasswordCifrado: encryptCsdSecret(dto.csdPassword, ctx.tenantId, masterKey, keyVersion),
        csdKeyVersion: keyVersion,
      };
    }

    const updated = await this.prisma.withTenant((tx, tenantId) =>
      tx.emisorFiscal.update({
        where: { tenantId },
        data: updateData,
      }),
    );

    await this.audit.record(
      actorId,
      'CARGAR_CSD',
      'emisores_fiscales',
      updated.id.toString(),
      null,
      { modoCustodia: updated.csdModoCustodia, noCertificado: updated.csdNoCertificado },
      ctx.tenantId,
    );

    return sanitizeEmisorResponse(updated);
  }

  async actualizarProductosFiscalesMasivo(
    actorId: number,
    dto: ActualizarProductosFiscalesMasivoDto,
  ) {
    for (const item of dto.items) {
      await this.validarEnCatalogo('c_ClaveUnidad', item.claveUnidad, 'CLAVE_UNIDAD_INVALIDA');
      await this.validarEnCatalogo('c_ObjetoImp', item.objetoImp, 'OBJETO_IMP_INVALIDO');
    }

    const { actualizados, tenantId } = await this.prisma.withTenant(async (tx, tid) => {
      let count = 0;
      for (const item of dto.items) {
        const res = await tx.producto.updateMany({
          where: { id: item.productoId, tenantId: tid, deletedAt: null },
          data: {
            claveProdServ: item.claveProdServ,
            claveUnidad: item.claveUnidad,
            objetoImp: item.objetoImp,
          },
        });
        count += res.count;
      }
      return { actualizados: count, tenantId: tid };
    });

    await this.audit.record(
      actorId,
      'PROD_FISCAL_MASIVO',
      'productos',
      `${actualizados}`,
      null,
      { cantidad: actualizados },
      tenantId,
    );

    return { actualizados };
  }

  async listarClientesFrecuentes(search?: string) {
    return this.prisma.withTenant((tx) =>
      tx.clienteFacturacion.findMany({
        where: search
          ? {
              OR: [
                { rfc: { contains: search.toUpperCase(), mode: 'insensitive' } },
                { razonSocial: { contains: search, mode: 'insensitive' } },
              ],
            }
          : undefined,
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    );
  }

  async guardarClienteFrecuente(dto: UpsertClienteFacturacionDto) {
    const rfc = dto.rfc.trim().toUpperCase();
    if (!validarRfcMx(rfc)) {
      throw new BadRequestException({
        code: 'RFC_RECEPTOR_INVALIDO',
        mensaje: 'El RFC del cliente no tiene formato válido.',
      });
    }
    await this.validarEnCatalogo('c_RegimenFiscal', dto.regimenFiscal, 'REGIMEN_FISCAL_INVALIDO');
    await this.validarEnCatalogo('c_UsoCFDI', dto.usoCfdi, 'USO_CFDI_INVALIDO');

    return this.prisma.withTenant(async (tx, tenantId) => {
      const existente = await tx.clienteFacturacion.findFirst({
        where: { tenantId, rfc },
      });
      const data = {
        rfc,
        razonSocial: dto.razonSocial.trim().toUpperCase(),
        regimenFiscal: dto.regimenFiscal.trim(),
        usoCfdi: dto.usoCfdi.trim(),
        codigoPostal: dto.codigoPostal.trim(),
        correo: dto.correo?.trim() ?? '',
      };
      if (existente) {
        return tx.clienteFacturacion.update({ where: { id: existente.id }, data });
      }
      return tx.clienteFacturacion.create({ data: { tenantId, ...data } });
    });
  }
}
