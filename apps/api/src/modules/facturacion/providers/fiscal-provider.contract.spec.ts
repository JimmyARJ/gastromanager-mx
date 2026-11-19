import { FakeFiscalProvider, FiscalProviderError } from './fake-fiscal.provider';
import { CfdiPayload, FiscalProvider } from './fiscal-provider.interface';

function buildSamplePayload(ref: string, overrides: Partial<CfdiPayload> = {}): CfdiPayload {
  return {
    referenciaIdempotencia: ref,
    tipoDeComprobante: 'I',
    serie: 'GM',
    folio: '101',
    fecha: '2026-11-19T12:00:00',
    formaPago: '04',
    metodoPago: 'PUE',
    moneda: 'MXN',
    exportacion: '01',
    lugarExpedicion: '06600',
    subTotal: '100.00',
    totalImpuestosTrasladados: '16.00',
    total: '116.00',
    emisor: {
      rfc: 'EKU9003173C9',
      nombre: 'ESCUELA KEMPER URGATE',
      regimenFiscal: '601',
    },
    receptor: {
      rfc: 'URE180429TM6',
      nombre: 'UNIVERSIDAD ROBOTICA ESPAÑOLA',
      domicilioFiscalReceptor: '86991',
      regimenFiscalReceptor: '601',
      usoCfdi: 'G03',
    },
    conceptos: [
      {
        claveProdServ: '90101501',
        cantidad: '1.000',
        claveUnidad: 'E48',
        descripcion: 'Consumo de alimentos',
        valorUnitario: '100.00',
        importe: '100.00',
        objetoImp: '02',
        traslados: [
          {
            base: '100.00',
            impuesto: '002',
            tipoFactor: 'Tasa',
            tasaOCuota: '0.160000',
            importe: '16.00',
          },
        ],
      },
    ],
    ...overrides,
  };
}

function registerTimbradoContract(label: string, createProvider: () => FiscalProvider): void {
  describe(`Contrato FiscalProvider (Timbrado y CSD) — ${label}`, () => {
    let provider: FiscalProvider;
    beforeEach(() => {
      provider = createProvider();
    });

    it('soporta carga de CSD cuando supportsCsdCustody es true', async () => {
      if (!provider.supportsCsdCustody || !provider.cargarCsd) return;
      const res = await provider.cargarCsd({
        tenantId: 'tenant-contract-1',
        rfc: 'EKU9003173C9',
        cerBase64: Buffer.from('FAKE-CER-PAYLOAD-FOR-CONTRACT-TEST').toString('base64'),
        keyBase64: Buffer.from('FAKE-KEY-PAYLOAD-FOR-CONTRACT-TEST').toString('base64'),
        csdPassword: 'csd-secret-password',
      });
      expect(res.pacCsdRef).toBeTruthy();
      expect(res.noCertificado.length).toBeGreaterThanOrEqual(10);
      expect(res.vigenteHasta.getTime()).toBeGreaterThan(res.vigenteDesde.getTime());
    });

    it('timbra CFDI 4.0 válido, devuelve XML/PDF y mantiene idempotencia por referencia', async () => {
      const ref = `contract-ref-${Date.now()}`;
      const payload = buildSamplePayload(ref);

      const first = await provider.timbrar(payload);
      expect(first.uuid).toMatch(/^[0-9A-F-]{36}$/i);
      expect(first.xml).toContain('<cfdi:Comprobante Version="4.0"');
      expect(first.xml).toContain(`UUID="${first.uuid}"`);
      expect(Buffer.from(first.pdfBase64, 'base64').toString('utf8')).toContain('%PDF-');

      const second = await provider.timbrar(payload);
      expect(second.uuid).toBe(first.uuid);

      const queried = await provider.consultarPorReferencia(ref);
      expect(queried?.uuid).toBe(first.uuid);
    });

    it('rechaza RFC de receptor inválido con error estable', async () => {
      const bad = buildSamplePayload('contract-bad-rfc', {
        receptor: {
          rfc: 'INVALIDO',
          nombre: 'RECEPTOR MALO',
          domicilioFiscalReceptor: '06600',
          regimenFiscalReceptor: '601',
          usoCfdi: 'G03',
        },
      });
      await expect(provider.timbrar(bad)).rejects.toMatchObject({
        code: 'SAT_RFC_RECEPTOR_INVALIDO',
      });
    });
  });
}

function registerCancelacionContract(label: string, createProvider: () => FiscalProvider): void {
  describe(`Contrato FiscalProvider (Cancelación y SAT) — ${label}`, () => {
    let provider: FiscalProvider;
    beforeEach(() => {
      provider = createProvider();
    });

    it('cancela motivo 02 (<= $1,000) sin aceptación y exige folioSustitucion en motivo 01', async () => {
      const stamped = await provider.timbrar(buildSamplePayload('contract-cancel-02'));
      await expect(
        provider.cancelar({
          uuid: stamped.uuid,
          rfcEmisor: 'EKU9003173C9',
          rfcReceptor: 'URE180429TM6',
          total: '116.00',
          motivo: '01',
        }),
      ).rejects.toBeInstanceOf(FiscalProviderError);

      const cancelRes = await provider.cancelar({
        uuid: stamped.uuid,
        rfcEmisor: 'EKU9003173C9',
        rfcReceptor: 'URE180429TM6',
        total: '116.00',
        motivo: '02',
      });
      expect(cancelRes.estatus).toBe('CANCELADO');
      expect(cancelRes.acuseXml).toContain('<AcuseCancelacion');

      const status = await provider.consultarEstatusSat({
        uuid: stamped.uuid,
        rfcEmisor: 'EKU9003173C9',
        rfcReceptor: 'URE180429TM6',
        total: '116.00',
      });
      expect(status.estado).toBe('Cancelado');
    });

    it('solicita aceptación del receptor en cancelación nominativa > $1,000 MXN', async () => {
      const stamped = await provider.timbrar(
        buildSamplePayload('contract-cancel-gt1000', {
          subTotal: '1000.00',
          totalImpuestosTrasladados: '160.00',
          total: '1160.00',
        }),
      );
      const cancelRes = await provider.cancelar({
        uuid: stamped.uuid,
        rfcEmisor: 'EKU9003173C9',
        rfcReceptor: 'URE180429TM6',
        total: '1160.00',
        motivo: '02',
      });
      expect(cancelRes.estatus).toBe('PENDIENTE_CANCELACION');
      expect(cancelRes.requiereAceptacionReceptor).toBe(true);
    });
  });
}

registerTimbradoContract('FakeFiscalProvider', () => new FakeFiscalProvider());
registerCancelacionContract('FakeFiscalProvider', () => new FakeFiscalProvider());

const hasRealPacSandbox = Boolean(
  process.env.PAC_PROVIDER && process.env.PAC_SANDBOX_API_KEY && process.env.PAC_SANDBOX_BASE_URL,
);

(hasRealPacSandbox ? describe : describe.skip)(
  'Contrato PAC Sandbox Real (habilitar configurando PAC_PROVIDER, PAC_SANDBOX_API_KEY y PAC_SANDBOX_BASE_URL)',
  () => {
    it('requiere adaptador concreto del PAC elegido', () => {
      expect(process.env.PAC_PROVIDER).toBeTruthy();
    });
  },
);
