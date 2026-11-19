import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DocumentoAceptadoItemDto, PublicarVersionLegalDto } from './dto/legal.dto';

export interface DocumentoLegalView {
  id: number;
  tipo: string;
  version: string;
  titulo: string;
  resumen: string;
  vigente: boolean;
  fechaPublicacion: Date;
}

export interface AceptacionLegalView {
  id: string;
  tipo: string;
  version: string;
  personalId: number;
  fechaAceptacion: Date;
}

export interface EstadoLegalResponse {
  requiereAceptacion: boolean;
  vigentes: DocumentoLegalView[];
  aceptados: AceptacionLegalView[];
  pendientes: DocumentoLegalView[];
}

@Injectable()
export class LegalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async obtenerDocumentosVigentes(): Promise<DocumentoLegalView[]> {
    return this.prisma.documentoLegal.findMany({
      where: { vigente: true },
      orderBy: [{ tipo: 'asc' }, { id: 'desc' }],
    });
  }

  async obtenerEstado(tenantId: string): Promise<EstadoLegalResponse> {
    const vigentes = await this.obtenerDocumentosVigentes();
    const aceptaciones = await this.prisma.runAsTenant(tenantId, (tx) =>
      tx.aceptacionLegal.findMany({
        orderBy: { fechaAceptacion: 'desc' },
      }),
    );

    const aceptadosSet = new Set(aceptaciones.map((a) => `${a.tipo}:${a.version}`));
    const pendientes = vigentes.filter((doc) => !aceptadosSet.has(`${doc.tipo}:${doc.version}`));

    return {
      requiereAceptacion: pendientes.length > 0,
      vigentes,
      aceptados: aceptaciones.map((a) => ({
        id: a.id.toString(),
        tipo: a.tipo,
        version: a.version,
        personalId: a.personalId,
        fechaAceptacion: a.fechaAceptacion,
      })),
      pendientes,
    };
  }

  async aceptarDocumentos(
    tenantId: string,
    personalId: number,
    documentosSolicitados?: DocumentoAceptadoItemDto[],
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<EstadoLegalResponse> {
    const vigentes = await this.obtenerDocumentosVigentes();
    if (vigentes.length === 0) {
      return this.obtenerEstado(tenantId);
    }

    const docsAAceptar = this.resolverDocumentosAAceptar(vigentes, documentosSolicitados);
    const ipClean = meta?.ipAddress?.slice(0, 45) ?? null;
    const uaClean = meta?.userAgent?.slice(0, 255) ?? null;

    const registrados = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const existentes = await tx.aceptacionLegal.findMany();
      const yaAceptados = new Set(existentes.map((a) => `${a.tipo}:${a.version}`));
      const nuevos: string[] = [];

      for (const doc of docsAAceptar) {
        const key = `${doc.tipo}:${doc.version}`;
        if (yaAceptados.has(key)) continue;

        await tx.aceptacionLegal.create({
          data: {
            tenantId,
            personalId,
            documentoId: doc.id,
            tipo: doc.tipo,
            version: doc.version,
            ipAddress: ipClean,
            userAgent: uaClean,
          },
        });
        nuevos.push(key);
      }

      return nuevos;
    });

    if (registrados.length > 0) {
      await this.audit.record(
        personalId,
        'ACEPTAR_TERMINOS',
        'aceptaciones_legales',
        registrados.join(',').slice(0, 50),
        null,
        { versiones: registrados },
        tenantId,
      );
    }

    return this.obtenerEstado(tenantId);
  }

  private resolverDocumentosAAceptar(
    vigentes: DocumentoLegalView[],
    solicitados?: DocumentoAceptadoItemDto[],
  ): DocumentoLegalView[] {
    if (!solicitados || solicitados.length === 0) {
      return vigentes;
    }

    const seleccionados: DocumentoLegalView[] = [];
    for (const item of solicitados) {
      const match = vigentes.find((d) => d.tipo === item.tipo && d.version === item.version);
      if (!match) {
        throw new BadRequestException({
          code: 'VERSION_LEGAL_NO_VIGENTE',
          mensaje: `El documento ${item.tipo} versión ${item.version} no corresponde a la versión vigente.`,
        });
      }
      seleccionados.push(match);
    }
    return seleccionados;
  }

  async publicarNuevaVersion(
    actorId: number,
    tenantId: string,
    dto: PublicarVersionLegalDto,
  ): Promise<DocumentoLegalView> {
    const versionTrim = dto.version.trim();
    const existentes = await this.prisma.documentoLegal.findMany({
      where: { tipo: dto.tipo, version: versionTrim },
    });
    if (existentes.length > 0) {
      throw new ConflictException({
        code: 'VERSION_LEGAL_DUPLICADA',
        mensaje: `La versión ${versionTrim} de ${dto.tipo} ya existe.`,
      });
    }

    await this.prisma.documentoLegal.updateMany({
      where: { tipo: dto.tipo, vigente: true },
      data: { vigente: false },
    });

    const nuevo = await this.prisma.documentoLegal.create({
      data: {
        tipo: dto.tipo,
        version: versionTrim,
        titulo: dto.titulo.trim(),
        resumen: dto.resumen.trim(),
        vigente: true,
      },
    });

    await this.audit.record(
      actorId,
      'NUEVA_VERSION_LEGAL',
      'documentos_legales',
      `${nuevo.tipo}:${nuevo.version}`.slice(0, 50),
      null,
      { tipo: nuevo.tipo, version: nuevo.version, titulo: nuevo.titulo },
      tenantId,
    );

    return nuevo;
  }

  async obtenerHistorialTenant(tenantId: string): Promise<AceptacionLegalView[]> {
    const rows = await this.prisma.runAsTenant(tenantId, (tx) =>
      tx.aceptacionLegal.findMany({
        orderBy: { fechaAceptacion: 'desc' },
      }),
    );

    return rows.map((a) => ({
      id: a.id.toString(),
      tipo: a.tipo,
      version: a.version,
      personalId: a.personalId,
      fechaAceptacion: a.fechaAceptacion,
    }));
  }
}
