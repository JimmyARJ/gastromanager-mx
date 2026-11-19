import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CfdiService } from './cfdi.service';
import { EmisorFiscalService } from './emisor-fiscal.service';
import { FacturaGlobalService } from './factura-global.service';

describe('Factura Global por Periodo y Conciliación contra Corte Z (Paso 5)', () => {
  const tenantId = '00000000-0000-0000-0000-000000000055';

  it('concilia órdenes cobradas, excluye facturadas individuales y reporta cuadreExacto', async () => {
    const ordenesDb = [
      { id: 1n, total: new Prisma.Decimal('100.00'), cfdis: [{ id: 'c1' }], cfdiLinks: [] },
      { id: 2n, total: new Prisma.Decimal('250.00'), cfdis: [], cfdiLinks: [{ id: 10n }] },
      { id: 3n, total: new Prisma.Decimal('150.00'), cfdis: [], cfdiLinks: [] },
    ];

    const prismaMock = {
      runAsTenant: jest.fn(async (_t: string, cb: (tx: unknown) => Promise<unknown>) =>
        cb({ orden: { findMany: jest.fn().mockResolvedValue(ordenesDb) } }),
      ),
    } as unknown as PrismaService;

    const service = new FacturaGlobalService(
      prismaMock,
      { record: jest.fn() } as unknown as AuditService,
      { validarEnCatalogo: jest.fn() } as unknown as EmisorFiscalService,
      {} as unknown as CfdiService,
    );

    const res = await service.conciliarPeriodo(
      tenantId,
      '2026-11-01T00:00:00Z',
      '2026-11-30T23:59:59Z',
    );

    expect(res.ordenesCobradasCount).toBe(3);
    expect(res.ordenesIndividualesCount).toBe(1);
    expect(res.ordenesEnGlobalCount).toBe(1);
    expect(res.ordenesPendientesCount).toBe(1);
    expect(res.totalVentasCobradas).toBe('500.00');
    expect(res.totalFacturadoIndividual).toBe('100.00');
    expect(res.totalFacturadoGlobal).toBe('250.00');
    expect(res.totalPendienteGlobal).toBe('150.00');
    expect(res.cuadreExacto).toBe(true);
  });
});

describe('Factura Global — Rechazo en Periodo Sin Ventas Pendientes (Paso 5)', () => {
  const tenantId = '00000000-0000-0000-0000-000000000055';

  it('rechaza emisión de factura global si el periodo no tiene ventas pendientes de facturar', async () => {
    const prismaMock = {
      runAsTenant: jest.fn(async (_t: string, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          $queryRaw: jest.fn().mockResolvedValue([{ id: 1 }]),
          emisorFiscal: {
            findUniqueOrThrow: jest.fn().mockResolvedValue({
              csdModoCustodia: 'PAC_DELEGADO',
              siguienteFolioGlobal: 1,
            }),
          },
          tenant: {
            findUniqueOrThrow: jest.fn().mockResolvedValue({ ivaTasa: new Prisma.Decimal('0.16') }),
          },
          orden: {
            findMany: jest
              .fn()
              .mockResolvedValue([
                { id: 1n, cfdis: [{ id: 'ya-individual' }], cfdiLinks: [], pagos: [] },
              ]),
          },
        }),
      ),
    } as unknown as PrismaService;

    const service = new FacturaGlobalService(
      prismaMock,
      { record: jest.fn() } as unknown as AuditService,
      {
        validarEnCatalogo: jest.fn().mockResolvedValue(undefined),
      } as unknown as EmisorFiscalService,
      {} as unknown as CfdiService,
    );

    await expect(
      service.emitirFacturaGlobal(
        tenantId,
        {
          periodicidad: '04',
          mes: '11',
          anio: 2026,
          fechaInicio: '2026-11-01T00:00:00Z',
          fechaFin: '2026-11-30T23:59:59Z',
        },
        1,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
