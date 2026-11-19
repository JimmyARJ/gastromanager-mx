import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CfdiCancelacionService } from './cfdi-cancelacion.service';
import { EmisorFiscalService } from './emisor-fiscal.service';
import { FakeFiscalProvider } from './providers/fake-fiscal.provider';

function buildCancelHarness(cfdiInit: Record<string, unknown>) {
  let cfdi = { ...cfdiInit };
  const cfdiOrdenUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
  const ordenUpdateSpy = jest.fn();

  const prismaMock = {
    runAsTenant: jest.fn(async (_t: string, cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        cfdi: {
          findUnique: jest.fn(async () => cfdi),
          update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
            cfdi = { ...cfdi, ...data };
            return cfdi;
          }),
        },
        emisorFiscal: {
          findUnique: jest.fn().mockResolvedValue({ rfc: 'EKU9003173C9' }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ rfc: 'EKU9003173C9' }),
        },
        cfdiOrden: { updateMany: cfdiOrdenUpdateMany },
        orden: { update: ordenUpdateSpy },
      }),
    ),
  } as unknown as PrismaService;

  const auditMock = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  const emisorMock = {
    validarEnCatalogo: jest.fn().mockResolvedValue(undefined),
  } as unknown as EmisorFiscalService;
  const provider = new FakeFiscalProvider();
  const service = new CfdiCancelacionService(prismaMock, auditMock, emisorMock, provider);
  return { service, auditMock, cfdiOrdenUpdateMany, ordenUpdateSpy };
}

describe('Cancelación de CFDI 4.0 — Motivos 01, 02, 03 y Consistencia (Paso 6)', () => {
  const tenantId = '00000000-0000-0000-0000-000000000066';
  const uuidOk = '11111111-2222-3333-4444-555555555555';

  it('exige UUID sustituto en motivo 01 y pasa a PENDIENTE_CANCELACION si excede $1,000 nominativo', async () => {
    const { service, auditMock, ordenUpdateSpy } = buildCancelHarness({
      id: 'c-1',
      tipo: 'INDIVIDUAL',
      estado: 'TIMBRADO',
      uuidFiscal: uuidOk,
      receptorRfc: 'GOMJ850101AB1',
      total: new Prisma.Decimal('1500.00'),
    });

    await expect(service.cancelarCfdi(tenantId, 'c-1', { motivo: '01' }, 1)).rejects.toThrow(
      BadRequestException,
    );

    const res = await service.cancelarCfdi(
      tenantId,
      'c-1',
      { motivo: '01', folioSustitucion: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
      1,
    );
    expect(res.cfdi.estado).toBe('PENDIENTE_CANCELACION');
    expect(res.requiereAceptacionReceptor).toBe(true);
    expect(ordenUpdateSpy).not.toHaveBeenCalled();
    expect(auditMock.record).toHaveBeenCalledWith(
      1,
      'CANCELAR_CFDI',
      'cfdis',
      uuidOk,
      { estado: 'TIMBRADO' },
      expect.objectContaining({ motivo: '01', requiereAceptacion: true }),
      tenantId,
    );
  });

  it('cancela inmediatamente motivo 02 (<= $1,000) y motivo 03 sin alterar la orden ni pagos', async () => {
    const h2 = buildCancelHarness({
      id: 'c-2',
      tipo: 'INDIVIDUAL',
      estado: 'TIMBRADO',
      uuidFiscal: uuidOk,
      receptorRfc: 'GOMJ850101AB1',
      total: new Prisma.Decimal('450.00'),
    });
    const r2 = await h2.service.cancelarCfdi(tenantId, 'c-2', { motivo: '02' }, 1);
    expect(r2.cfdi.estado).toBe('CANCELADO');
    expect(r2.requiereAceptacionReceptor).toBe(false);

    const h3 = buildCancelHarness({
      id: 'c-3',
      tipo: 'INDIVIDUAL',
      estado: 'TIMBRADO',
      uuidFiscal: uuidOk,
      receptorRfc: 'GOMJ850101AB1',
      total: new Prisma.Decimal('300.00'),
    });
    const r3 = await h3.service.cancelarCfdi(tenantId, 'c-3', { motivo: '03' }, 1);
    expect(r3.cfdi.estado).toBe('CANCELADO');
    expect(h3.ordenUpdateSpy).not.toHaveBeenCalled();
  });
});

describe('Cancelación de CFDI 4.0 — Motivo 04 (Global) y Consulta SAT (Paso 6)', () => {
  const tenantId = '00000000-0000-0000-0000-000000000066';
  const uuidGlob = '99999999-2222-3333-4444-555555555555';

  it('rechaza motivo 04 en individual, cancela GLOBAL liberando cfdi_ordenes y consulta estatus SAT', async () => {
    const hInd = buildCancelHarness({
      id: 'c-ind',
      tipo: 'INDIVIDUAL',
      estado: 'TIMBRADO',
      uuidFiscal: uuidGlob,
      receptorRfc: 'GOMJ850101AB1',
      total: new Prisma.Decimal('100.00'),
    });
    await expect(hInd.service.cancelarCfdi(tenantId, 'c-ind', { motivo: '04' }, 1)).rejects.toThrow(
      BadRequestException,
    );

    const hGlob = buildCancelHarness({
      id: 'c-glob',
      tipo: 'GLOBAL',
      estado: 'TIMBRADO',
      uuidFiscal: uuidGlob,
      receptorRfc: 'XAXX010101000',
      total: new Prisma.Decimal('4500.00'),
    });
    const resGlob = await hGlob.service.cancelarCfdi(tenantId, 'c-glob', { motivo: '04' }, 1);
    expect(resGlob.cfdi.estado).toBe('CANCELADO');
    expect(resGlob.requiereAceptacionReceptor).toBe(false);
    expect(hGlob.cfdiOrdenUpdateMany).toHaveBeenCalledWith({
      where: { cfdiId: 'c-glob', activa: true },
      data: { activa: false },
    });

    const satStatus = await hGlob.service.consultarEstatusSat(tenantId, 'c-glob');
    expect(satStatus.sat.estado).toBe('Cancelado');
  });
});
