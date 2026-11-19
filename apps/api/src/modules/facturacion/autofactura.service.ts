import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { CfdiService } from './cfdi.service';
import {
  SlidingWindowRateLimiter,
  isWithinAutofacturaDeadline,
  signAutofacturaToken,
  signDownloadToken,
  verifyAutofacturaToken,
  verifyDownloadToken,
} from './domain/autofactura-token';
import { ReceptorCfdiDto } from './dto/cfdi.dto';

interface ResolvedTicketRow {
  tenant_id: string;
  tenant_activo: boolean;
  orden_id: bigint;
  estatus: string;
}

@Injectable()
export class AutofacturaService {
  private readonly rateLimiter = new SlidingWindowRateLimiter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly cfdiService: CfdiService,
  ) {}

  private getHmacSecret(): string {
    return (
      this.config.get<string>('FISCAL_QR_HMAC_SECRET') ??
      this.config.getOrThrow<string>('JWT_SECRET')
    );
  }

  private getRateLimitConfig(): { ipMax: number; tokenMax: number; windowMs: number } {
    return {
      ipMax: Number(this.config.get<string>('AUTOFACTURA_RATE_LIMIT_IP') ?? '20'),
      tokenMax: Number(this.config.get<string>('AUTOFACTURA_RATE_LIMIT_TOKEN') ?? '10'),
      windowMs: 60_000,
    };
  }

  enforceRateLimit(ip: string, tokenKey: string): void {
    const cfg = this.getRateLimitConfig();
    const okIp = this.rateLimiter.consume(`ip:${ip}`, cfg.ipMax, cfg.windowMs);
    const okTok = this.rateLimiter.consume(
      `tok:${tokenKey.slice(0, 40)}`,
      cfg.tokenMax,
      cfg.windowMs,
    );
    if (!okIp || !okTok) {
      throw new HttpException(
        {
          code: 'LIMITE_SOLICITUDES_AUTOFACTURA',
          mensaje: 'Demasiadas solicitudes de autofacturación. Intenta de nuevo en un minuto.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  generarQrParaOrden(tenantId: string, ordenId: bigint): { token: string; url: string } {
    const token = signAutofacturaToken({ tenantId, ordenId }, this.getHmacSecret());
    const baseUrl = (this.config.get<string>('APP_WEB_URL') ?? 'http://localhost:3000').replace(
      /\/$/,
      '',
    );
    return { token, url: `${baseUrl}/autofactura/${token}` };
  }

  private async resolverTicketSeguro(token: string): Promise<ResolvedTicketRow> {
    const parsed = verifyAutofacturaToken(token, this.getHmacSecret());
    if (!parsed) {
      throw new NotFoundException({
        code: 'TICKET_NO_DISPONIBLE',
        mensaje: 'El enlace de autofacturación no es válido o ha expirado.',
      });
    }

    const rows = await this.prisma.$queryRaw<ResolvedTicketRow[]>`
      SELECT tenant_id, tenant_activo, orden_id, estatus
      FROM app_resolve_ticket_for_autofactura(${parsed.tenantId}::uuid, ${parsed.ordenId}::bigint)
    `;
    if (rows.length === 0 || !rows[0].tenant_activo) {
      throw new NotFoundException({
        code: 'TICKET_NO_DISPONIBLE',
        mensaje: 'El enlace de autofacturación no es válido o ha expirado.',
      });
    }
    return rows[0];
  }

  private buildDownloadLinks(tenantId: string, cfdiId: string) {
    const dlToken = signDownloadToken({ tenantId, cfdiId, ttlSeconds: 900 }, this.getHmacSecret());
    return {
      downloadToken: dlToken,
      xmlPath: `/facturacion/publico/descarga/${dlToken}/xml`,
      pdfPath: `/facturacion/publico/descarga/${dlToken}/pdf`,
    };
  }

  async consultarTicketPublico(token: string, ip: string) {
    this.enforceRateLimit(ip, token);
    const resolved = await this.resolverTicketSeguro(token);

    return this.prisma.runAsTenant(resolved.tenant_id, async (tx) => {
      const orden = await tx.orden.findUnique({
        where: { id: resolved.orden_id },
        include: { tenant: { select: { nombre: true } } },
      });
      const emisor = await tx.emisorFiscal.findUnique({ where: { tenantId: resolved.tenant_id } });
      if (!orden || !emisor || emisor.csdModoCustodia === 'NO_CARGADO') {
        throw new NotFoundException({
          code: 'TICKET_NO_DISPONIBLE',
          mensaje:
            'El enlace de autofacturación no es válido o el restaurante aún no habilita CFDI.',
        });
      }

      const cfdiExistente = await tx.cfdi.findFirst({
        where: {
          tenantId: resolved.tenant_id,
          ordenId: orden.id,
          tipo: 'INDIVIDUAL',
          estado: { in: ['TIMBRADO', 'PENDIENTE'] },
        },
      });
      if (cfdiExistente) {
        return {
          estadoTicket: 'YA_FACTURADO',
          restaurante: orden.tenant.nombre,
          folio: orden.folio,
          fecha: orden.fechaCierre ?? orden.fechaApertura,
          total: orden.total.toFixed(2),
          cfdi: {
            id: cfdiExistente.id,
            uuidFiscal: cfdiExistente.uuidFiscal,
            estado: cfdiExistente.estado,
            ...this.buildDownloadLinks(resolved.tenant_id, cfdiExistente.id),
          },
        };
      }

      const enGlobal = await tx.cfdiOrden.findFirst({
        where: { tenantId: resolved.tenant_id, ordenId: orden.id, activa: true },
      });
      const fechaBase = orden.fechaCierre ?? orden.fechaApertura;
      const dentroPlazo = isWithinAutofacturaDeadline(
        fechaBase,
        emisor.plazoAutofacturaModo,
        emisor.plazoAutofacturaDias,
      );

      let estadoTicket: 'DISPONIBLE' | 'EN_FACTURA_GLOBAL' | 'FUERA_DE_PLAZO' | 'NO_PAGADA' =
        'DISPONIBLE';
      if (!['cerrada', 'pagada'].includes(orden.estatus)) estadoTicket = 'NO_PAGADA';
      else if (enGlobal) estadoTicket = 'EN_FACTURA_GLOBAL';
      else if (!dentroPlazo) estadoTicket = 'FUERA_DE_PLAZO';

      return {
        estadoTicket,
        restaurante: orden.tenant.nombre,
        folio: orden.folio,
        fecha: fechaBase,
        total: orden.total.toFixed(2),
      };
    });
  }

  async emitirDesdeAutofactura(token: string, dto: ReceptorCfdiDto, ip: string) {
    this.enforceRateLimit(ip, token);
    const resolved = await this.resolverTicketSeguro(token);

    const estadoPrevio = await this.prisma.runAsTenant(resolved.tenant_id, async (tx) => {
      const orden = await tx.orden.findUnique({ where: { id: resolved.orden_id } });
      const emisor = await tx.emisorFiscal.findUnique({ where: { tenantId: resolved.tenant_id } });
      if (!orden || !emisor) return { status: 'INVALIDO' as const };

      const existente = await tx.cfdi.findFirst({
        where: {
          tenantId: resolved.tenant_id,
          ordenId: orden.id,
          tipo: 'INDIVIDUAL',
          estado: { in: ['TIMBRADO', 'PENDIENTE'] },
        },
      });
      if (existente) return { status: 'YA_EXISTE' as const, cfdi: existente };

      const fechaBase = orden.fechaCierre ?? orden.fechaApertura;
      if (
        !isWithinAutofacturaDeadline(
          fechaBase,
          emisor.plazoAutofacturaModo,
          emisor.plazoAutofacturaDias,
        )
      ) {
        return { status: 'FUERA_DE_PLAZO' as const };
      }

      return { status: 'LISTO' as const };
    });

    if (estadoPrevio.status === 'INVALIDO') {
      throw new NotFoundException({
        code: 'TICKET_NO_DISPONIBLE',
        mensaje: 'El enlace de autofacturación no es válido o ha expirado.',
      });
    }
    if (estadoPrevio.status === 'FUERA_DE_PLAZO') {
      throw new BadRequestException({
        code: 'AUTOFACTURA_FUERA_DE_PLAZO',
        mensaje: 'El plazo para autofacturar este ticket ya venció.',
      });
    }
    if (estadoPrevio.status === 'YA_EXISTE') {
      const sameRfc = estadoPrevio.cfdi.receptorRfc === dto.rfc.trim().toUpperCase();
      if (!sameRfc) {
        throw new ConflictException({
          code: 'ORDEN_YA_FACTURADA',
          mensaje: 'Este ticket ya fue facturado anteriormente.',
        });
      }
      return {
        id: estadoPrevio.cfdi.id,
        estado: estadoPrevio.cfdi.estado,
        uuidFiscal: estadoPrevio.cfdi.uuidFiscal,
        serie: estadoPrevio.cfdi.serie,
        folioFiscal: estadoPrevio.cfdi.folioFiscal,
        total: estadoPrevio.cfdi.total.toFixed(2),
        idempotente: true,
        ...this.buildDownloadLinks(resolved.tenant_id, estadoPrevio.cfdi.id),
      };
    }

    const cfdi = await this.cfdiService.emitirParaOrden(
      resolved.tenant_id,
      resolved.orden_id,
      { ...dto, guardarCliente: false },
      null,
    );

    return {
      id: cfdi.id,
      estado: cfdi.estado,
      uuidFiscal: cfdi.uuidFiscal,
      serie: cfdi.serie,
      folioFiscal: cfdi.folioFiscal,
      total: cfdi.total.toFixed(2),
      idempotente: false,
      ...this.buildDownloadLinks(resolved.tenant_id, cfdi.id),
    };
  }

  async obtenerArchivoPublico(downloadToken: string, formato: 'xml' | 'pdf') {
    const verified = verifyDownloadToken(downloadToken, this.getHmacSecret());
    if (!verified) {
      throw new NotFoundException({
        code: 'ENLACE_DESCARGA_INVALIDO',
        mensaje: 'El enlace temporal de descarga ha expirado o no es válido.',
      });
    }

    const cfdi = await this.prisma.runAsTenant(verified.tenantId, (tx) =>
      tx.cfdi.findUnique({ where: { id: verified.cfdiId } }),
    );
    if (
      !cfdi ||
      (formato === 'xml' && !cfdi.xmlContent) ||
      (formato === 'pdf' && !cfdi.pdfBase64)
    ) {
      throw new NotFoundException({
        code: 'ARCHIVO_CFDI_NO_DISPONIBLE',
        mensaje: 'El archivo solicitado aún no está disponible.',
      });
    }

    return {
      filename: `CFDI-${cfdi.serie}-${cfdi.folioFiscal}-${cfdi.uuidFiscal ?? cfdi.id}.${formato}`,
      content:
        formato === 'xml'
          ? (cfdi.xmlContent as string)
          : Buffer.from(cfdi.pdfBase64 as string, 'base64'),
    };
  }
}
