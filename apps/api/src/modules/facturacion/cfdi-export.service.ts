import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ZipEntryInput, buildZipBuffer } from './domain/zip-builder';

interface CfdiExportRow {
  id: string;
  serie: string;
  folioFiscal: number;
  tipo: string;
  estado: string;
  uuidFiscal: string | null;
  fechaTimbrado: Date | null;
  receptorRfc: string;
  receptorNombre: string;
  formaPago: string;
  subtotal: { toFixed(digits?: number): string };
  descuento: { toFixed(digits?: number): string };
  impuestos: { toFixed(digits?: number): string };
  total: { toFixed(digits?: number): string };
  xmlSha256: string | null;
  motivoCancelacion: string | null;
  xmlContent: string | null;
  pdfBase64: string | null;
  acuseCancelacionXml: string | null;
}

const CSV_HEADER =
  'serie,folio_fiscal,tipo,estado,uuid_fiscal,fecha_timbrado,receptor_rfc,receptor_nombre,forma_pago,subtotal,descuento,impuestos,total,xml_sha256,motivo_cancelacion';

function escapeCsvCell(value: string): string {
  const trimmed = value ?? '';
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatCfdiCsvRow(c: CfdiExportRow): string {
  return [
    c.serie,
    String(c.folioFiscal),
    c.tipo,
    c.estado,
    c.uuidFiscal ?? '',
    c.fechaTimbrado?.toISOString() ?? '',
    c.receptorRfc,
    c.receptorNombre,
    c.formaPago,
    c.subtotal.toFixed(2),
    c.descuento.toFixed(2),
    c.impuestos.toFixed(2),
    c.total.toFixed(2),
    c.xmlSha256 ?? '',
    c.motivoCancelacion ?? '',
  ]
    .map(escapeCsvCell)
    .join(',');
}

function buildCfdiFiles(c: CfdiExportRow): ZipEntryInput[] {
  const baseName = `${c.serie}-${c.folioFiscal}-${c.uuidFiscal ?? c.id}`;
  const files: ZipEntryInput[] = [];
  if (c.xmlContent) {
    files.push({ name: `xml/${baseName}.xml`, content: c.xmlContent });
  }
  if (c.pdfBase64) {
    files.push({
      name: `pdf/${baseName}.pdf`,
      content: Buffer.from(c.pdfBase64, 'base64'),
    });
  }
  if (c.acuseCancelacionXml) {
    files.push({
      name: `acuses/${baseName}-acuse-cancelacion.xml`,
      content: c.acuseCancelacionXml,
    });
  }
  return files;
}

function validatePeriodo(anio: number, mes: string): { inicio: Date; fin: Date } {
  if (!Number.isInteger(anio) || anio < 2020 || anio > 2100 || !/^(0[1-9]|1[0-2])$/.test(mes)) {
    throw new BadRequestException({
      code: 'PERIODO_EXPORTACION_INVALIDO',
      mensaje: 'Indica un año (YYYY) y mes (01-12) válidos para la exportación mensual.',
    });
  }
  return {
    inicio: new Date(Date.UTC(anio, Number(mes) - 1, 1, 0, 0, 0)),
    fin: new Date(Date.UTC(anio, Number(mes), 0, 23, 59, 59, 999)),
  };
}

@Injectable()
export class CfdiExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async exportarMensualZip(
    tenantId: string,
    anio: number,
    mes: string,
    actorId: number,
  ): Promise<{ filename: string; buffer: Buffer; totalCfdis: number }> {
    const { inicio, fin } = validatePeriodo(anio, mes);

    const cfdis = await this.prisma.runAsTenant(tenantId, (tx) =>
      tx.cfdi.findMany({
        where: { createdAt: { gte: inicio, lte: fin } },
        orderBy: { createdAt: 'asc' },
      }),
    );

    const csvLines = [CSV_HEADER, ...cfdis.map(formatCfdiCsvRow)];
    const entries: ZipEntryInput[] = [
      { name: `resumen-${anio}-${mes}.csv`, content: `${csvLines.join('\n')}\n` },
      ...cfdis.flatMap(buildCfdiFiles),
    ];

    const buffer = buildZipBuffer(entries);
    await this.audit.record(
      actorId,
      'EXPORTAR_CFDI_ZIP',
      'cfdis',
      `${anio}-${mes}`,
      null,
      { totalCfdis: cfdis.length, archivos: entries.length },
      tenantId,
    );

    return {
      filename: `CFDI-${anio}-${mes}.zip`,
      buffer,
      totalCfdis: cfdis.length,
    };
  }
}
