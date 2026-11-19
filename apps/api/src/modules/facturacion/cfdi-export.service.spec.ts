import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CfdiExportService } from './cfdi-export.service';

describe('CfdiExportService', () => {
  const findMany = jest.fn();
  const auditRecord = jest.fn().mockResolvedValue(undefined);
  let service: CfdiExportService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CfdiExportService,
        {
          provide: PrismaService,
          useValue: {
            runAsTenant: jest.fn((_tenantId: string, cb: (tx: unknown) => unknown) =>
              cb({ cfdi: { findMany } }),
            ),
          },
        },
        {
          provide: AuditService,
          useValue: { record: auditRecord },
        },
      ],
    }).compile();

    service = moduleRef.get(CfdiExportService);
  });

  it('rechaza año o mes inválido con PERIODO_EXPORTACION_INVALIDO', async () => {
    await expect(service.exportarMensualZip('t-1', 2026, '13', 1)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.exportarMensualZip('t-1', 1999, '05', 1)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('genera un ZIP PKZIP válido con resumen CSV (protegido contra inyección CSV), XML, PDF y acuse de cancelación', async () => {
    findMany.mockResolvedValue([
      {
        id: 'cfdi-1',
        serie: 'GM',
        folioFiscal: 1,
        tipo: 'INDIVIDUAL',
        estado: 'CANCELADO',
        uuidFiscal: '11111111-1111-1111-1111-111111111111',
        fechaTimbrado: new Date('2026-11-10T15:00:00Z'),
        receptorRfc: 'XAXX010101000',
        receptorNombre: '=MALICIOUS_FORMULA, S.A.',
        formaPago: '01',
        subtotal: new Prisma.Decimal('100.00'),
        descuento: new Prisma.Decimal('0.00'),
        impuestos: new Prisma.Decimal('16.00'),
        total: new Prisma.Decimal('116.00'),
        xmlSha256: 'abc123',
        motivoCancelacion: '02',
        xmlContent: '<cfdi:Comprobante Version="4.0"/>',
        pdfBase64: Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),
        acuseCancelacionXml: '<AcuseCancelacion/>',
      },
    ]);

    const res = await service.exportarMensualZip('tenant-1', 2026, '11', 7);
    expect(res.filename).toBe('CFDI-2026-11.zip');
    expect(res.totalCfdis).toBe(1);
    expect(res.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);

    const rawText = res.buffer.toString('utf8');
    expect(rawText).toContain('resumen-2026-11.csv');
    expect(rawText).toContain('"\'=MALICIOUS_FORMULA, S.A."');
    expect(rawText).toContain('xml/GM-1-11111111-1111-1111-1111-111111111111.xml');
    expect(rawText).toContain('pdf/GM-1-11111111-1111-1111-1111-111111111111.pdf');
    expect(rawText).toContain(
      'acuses/GM-1-11111111-1111-1111-1111-111111111111-acuse-cancelacion.xml',
    );
    expect(auditRecord).toHaveBeenCalledWith(
      7,
      'EXPORTAR_CFDI_ZIP',
      'cfdis',
      '2026-11',
      null,
      { totalCfdis: 1, archivos: 4 },
      'tenant-1',
    );
  });
});
