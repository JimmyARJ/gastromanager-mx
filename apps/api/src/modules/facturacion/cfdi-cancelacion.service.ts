import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CancelarCfdiDto } from './dto/cfdi.dto';
import { EmisorFiscalService } from './emisor-fiscal.service';
import { FISCAL_PROVIDER, FiscalProvider } from './providers/fiscal-provider.interface';

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

@Injectable()
export class CfdiCancelacionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly emisorService: EmisorFiscalService,
    @Inject(FISCAL_PROVIDER) private readonly fiscalProvider: FiscalProvider,
  ) {}

  private validarReglasMotivo(
    motivo: '01' | '02' | '03' | '04',
    folioSustitucion: string | undefined,
    tipoCfdi: string,
  ): void {
    if (motivo === '01') {
      if (!folioSustitucion || !UUID_REGEX.test(folioSustitucion.trim())) {
        throw new BadRequestException({
          code: 'SAT_FOLIO_SUSTITUCION_REQUERIDO',
          mensaje: 'El motivo 01 exige el UUID válido del CFDI sustituto.',
        });
      }
    }
    if (motivo === '04' && tipoCfdi !== 'GLOBAL') {
      throw new BadRequestException({
        code: 'SAT_MOTIVO_04_SOLO_GLOBAL',
        mensaje: 'El motivo 04 aplica exclusivamente para cancelar una factura global.',
      });
    }
  }

  private async cargarYValidarCancelable(tenantId: string, cfdiId: string, dto: CancelarCfdiDto) {
    const { cfdi, emisor } = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const rec = await tx.cfdi.findUnique({ where: { id: cfdiId } });
      if (!rec) {
        throw new NotFoundException({ code: 'CFDI_NO_ENCONTRADO', mensaje: 'CFDI no encontrado.' });
      }
      const em = await tx.emisorFiscal.findUnique({ where: { tenantId } });
      if (!em) {
        throw new BadRequestException({
          code: 'EMISOR_NO_CONFIGURADO',
          mensaje: 'No existe emisor fiscal configurado.',
        });
      }
      return { cfdi: rec, emisor: em };
    });

    if (cfdi.estado === 'CANCELADO') {
      throw new ConflictException({
        code: 'CFDI_YA_CANCELADO',
        mensaje: 'El comprobante ya se encuentra cancelado.',
      });
    }
    if (cfdi.estado !== 'TIMBRADO' || !cfdi.uuidFiscal) {
      throw new BadRequestException({
        code: 'CFDI_NO_TIMBRADO',
        mensaje: 'Solo se pueden cancelar comprobantes que ya fueron timbrados ante el SAT.',
      });
    }
    this.validarReglasMotivo(dto.motivo, dto.folioSustitucion, cfdi.tipo);
    return { cfdi, emisor };
  }

  async cancelarCfdi(tenantId: string, cfdiId: string, dto: CancelarCfdiDto, actorId: number) {
    await this.emisorService.validarEnCatalogo(
      'c_MotivoCancelacion',
      dto.motivo,
      'MOTIVO_CANCELACION_INVALIDO',
    );
    const { cfdi, emisor } = await this.cargarYValidarCancelable(tenantId, cfdiId, dto);
    const pacRes = await this.fiscalProvider.cancelar({
      uuid: cfdi.uuidFiscal as string,
      rfcEmisor: emisor.rfc,
      rfcReceptor: cfdi.receptorRfc,
      total: cfdi.total.toFixed(2),
      motivo: dto.motivo,
      folioSustitucion: dto.folioSustitucion?.trim().toUpperCase(),
    });

    const nuevoEstado =
      pacRes.estatus === 'CANCELADO'
        ? 'CANCELADO'
        : pacRes.estatus === 'PENDIENTE_CANCELACION'
          ? 'PENDIENTE_CANCELACION'
          : cfdi.estado;

    const updated = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const rec = await tx.cfdi.update({
        where: { id: cfdiId },
        data: {
          estado: nuevoEstado,
          motivoCancelacion: dto.motivo,
          folioSustitucion: dto.folioSustitucion?.trim().toUpperCase() ?? null,
          acuseCancelacionXml: pacRes.acuseXml,
          fechaCancelacion: nuevoEstado === 'CANCELADO' ? new Date() : null,
        },
      });
      if (nuevoEstado === 'CANCELADO' && cfdi.tipo === 'GLOBAL') {
        await tx.cfdiOrden.updateMany({ where: { cfdiId, activa: true }, data: { activa: false } });
      }
      return rec;
    });

    await this.audit.record(
      actorId,
      'CANCELAR_CFDI',
      'cfdis',
      cfdi.uuidFiscal as string,
      { estado: cfdi.estado },
      {
        estado: updated.estado,
        motivo: dto.motivo,
        requiereAceptacion: pacRes.requiereAceptacionReceptor,
      },
      tenantId,
    );

    return {
      cfdi: updated,
      requiereAceptacionReceptor: pacRes.requiereAceptacionReceptor,
      mensaje: pacRes.mensaje,
    };
  }

  async consultarEstatusSat(tenantId: string, cfdiId: string) {
    const { cfdi, emisor } = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const rec = await tx.cfdi.findUnique({ where: { id: cfdiId } });
      if (!rec || !rec.uuidFiscal) {
        throw new NotFoundException({
          code: 'CFDI_NO_TIMBRADO',
          mensaje: 'No existe un UUID timbrado para consultar ante el SAT.',
        });
      }
      const em = await tx.emisorFiscal.findUniqueOrThrow({ where: { tenantId } });
      return { cfdi: rec, emisor: em };
    });

    const sat = await this.fiscalProvider.consultarEstatusSat({
      uuid: cfdi.uuidFiscal as string,
      rfcEmisor: emisor.rfc,
      rfcReceptor: cfdi.receptorRfc,
      total: cfdi.total.toFixed(2),
    });

    if (sat.estado === 'Cancelado' && cfdi.estado !== 'CANCELADO') {
      await this.prisma.runAsTenant(tenantId, async (tx) => {
        await tx.cfdi.update({
          where: { id: cfdiId },
          data: { estado: 'CANCELADO', fechaCancelacion: new Date() },
        });
        if (cfdi.tipo === 'GLOBAL') {
          await tx.cfdiOrden.updateMany({
            where: { cfdiId, activa: true },
            data: { activa: false },
          });
        }
      });
    }

    return { uuidFiscal: cfdi.uuidFiscal, estadoLocal: cfdi.estado, sat };
  }
}
