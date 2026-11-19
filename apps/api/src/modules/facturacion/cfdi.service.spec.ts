import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CfdiService, computeNextBackoffDate } from './cfdi.service';
import { EmisorFiscalService } from './emisor-fiscal.service';
import { FakeFiscalProvider } from './providers/fake-fiscal.provider';

function buildSampleCfdiRecord(tenantId: string, cfdiId: string, ref: string) {
  return {
    id: cfdiId,
    tenantId,
    tipo: 'INDIVIDUAL',
    estado: 'PENDIENTE',
    referenciaIdempotencia: ref,
    serie: 'A',
    folioFiscal: 1,
    uuidFiscal: null,
    intentos: 0,
    resultadoIncierto: false,
    emitidoPor: 1,
    payloadSnapshot: {
      referenciaIdempotencia: ref,
      tipoDeComprobante: 'I',
      serie: 'A',
      folio: '1',
      fecha: '2026-11-19T10:00:00',
      formaPago: '01',
      metodoPago: 'PUE',
      moneda: 'MXN',
      exportacion: '01',
      lugarExpedicion: '42501',
      subTotal: '86.21',
      totalImpuestosTrasladados: '13.79',
      total: '100.00',
      emisor: { rfc: 'EKU9003173C9', nombre: 'EMISOR', regimenFiscal: '601' },
      receptor: {
        rfc: 'GOMJ850101AB1',
        nombre: 'RECEPTOR',
        domicilioFiscalReceptor: '06600',
        regimenFiscalReceptor: '612',
        usoCfdi: 'G03',
      },
      conceptos: [
        {
          claveProdServ: '90101501',
          cantidad: '1',
          claveUnidad: 'E48',
          descripcion: 'Consumo',
          valorUnitario: '86.210000',
          importe: '86.21',
          objetoImp: '02',
          traslados: [
            {
              base: '86.21',
              impuesto: '002',
              tipoFactor: 'Tasa',
              tasaOCuota: '0.160000',
              importe: '13.79',
            },
          ],
        },
      ],
    },
  };
}

describe('Cola Idempotente y Protocolo Anti-Doble Timbrado (Paso 3)', () => {
  it('ante timeout incierto consulta al PAC por referencia antes de reintentar y recupera el mismo UUID sin timbrar dos veces', async () => {
    const provider = new FakeFiscalProvider();
    const ref = 'cfdi:tenant-1:job-1';
    const tenantId = '00000000-0000-0000-0000-000000000011';
    const cfdiId = '11111111-1111-1111-1111-111111111111';
    let cfdiRecord: Record<string, unknown> = buildSampleCfdiRecord(tenantId, cfdiId, ref);

    const prismaMock = {
      runAsTenant: jest.fn(async (_tid: string, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          cfdi: {
            findUnique: jest.fn(async () => cfdiRecord),
            update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              cfdiRecord = { ...cfdiRecord, ...data };
              return cfdiRecord;
            }),
          },
          cfdiJob: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        }),
      ),
    } as unknown as PrismaService;

    const auditMock = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const service = new CfdiService(
      prismaMock,
      auditMock,
      {} as unknown as EmisorFiscalService,
      provider,
    );

    const timbrarSpy = jest.spyOn(provider, 'timbrar');
    const consultarSpy = jest.spyOn(provider, 'consultarPorReferencia');

    provider.configureNextUncertainTimeout(ref, true);
    const trasTimeout = await service.ejecutarTimbradoDeCfdi(tenantId, cfdiId, 1);
    expect(trasTimeout.estado).toBe('PENDIENTE');
    expect(trasTimeout.resultadoIncierto).toBe(true);
    expect(timbrarSpy).toHaveBeenCalledTimes(1);

    const trasReintento = await service.ejecutarTimbradoDeCfdi(tenantId, cfdiId, 1);
    expect(trasReintento.estado).toBe('TIMBRADO');
    expect(trasReintento.uuidFiscal).toBeTruthy();
    expect(trasReintento.xmlSha256).toHaveLength(64);
    expect(consultarSpy).toHaveBeenCalledWith(ref);
    expect(timbrarSpy).toHaveBeenCalledTimes(1);

    const b1 = computeNextBackoffDate(1, new Date('2026-11-19T00:00:00Z'));
    const b3 = computeNextBackoffDate(3, new Date('2026-11-19T00:00:00Z'));
    expect(b3.getTime()).toBeGreaterThan(b1.getTime());
  });
});
