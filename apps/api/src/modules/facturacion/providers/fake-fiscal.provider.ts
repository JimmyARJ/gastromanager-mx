import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import {
  CancelacionRequest,
  CancelacionResult,
  CfdiPayload,
  CsdUploadRequest,
  CsdUploadResult,
  EstatusSatResult,
  FiscalProvider,
  TimbradoResult,
} from './fiscal-provider.interface';

export class FiscalProviderError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly retryable = false,
    public readonly uncertainOutcome = false,
  ) {
    super(message);
    this.name = 'FiscalProviderError';
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildMinimalPdfBase64(title: string, lines: string[]): string {
  const textContent = [title, ...lines].join(' | ').replace(/[()\\]/g, ' ');
  const stream = `BT /F1 10 Tf 36 750 Td (${textContent.slice(0, 300)}) Tj ET`;
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${stream.length} >> stream
${stream}
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000010 00000 n 
0000000060 00000 n 
0000000117 00000 n 
0000000244 00000 n 
0000000400 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
470
%%EOF`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

@Injectable()
export class FakeFiscalProvider implements FiscalProvider {
  readonly providerName = 'FAKE_PAC_SANDBOX';
  readonly supportsCsdCustody = true;

  private readonly stampedByRef = new Map<string, TimbradoResult>();
  private readonly stampedByUuid = new Map<
    string,
    { payload: CfdiPayload; result: TimbradoResult }
  >();
  private readonly cancelStatusByUuid = new Map<string, EstatusSatResult>();
  private nextTimeoutRef: string | null = null;
  private simulateStampedBeforeTimeout = false;

  configureNextUncertainTimeout(ref: string, stampBeforeFailing: boolean): void {
    this.nextTimeoutRef = ref;
    this.simulateStampedBeforeTimeout = stampBeforeFailing;
  }

  async cargarCsd(req: CsdUploadRequest): Promise<CsdUploadResult> {
    const hash = createHash('sha256')
      .update(`${req.tenantId}:${req.rfc}:${req.cerBase64.slice(0, 32)}`)
      .digest('hex');
    const noCertificado = req.noCertificado ?? `30001000000${hash.slice(0, 9)}`;
    const now = new Date();
    const vigenteHasta = new Date(now.getTime() + 4 * 365 * 24 * 60 * 60 * 1000);
    return {
      pacCsdRef: `fake_csd_${hash.slice(0, 16)}`,
      noCertificado,
      vigenteDesde: now,
      vigenteHasta,
    };
  }

  async timbrar(payload: CfdiPayload): Promise<TimbradoResult> {
    this.validateSatRules(payload);

    if (this.nextTimeoutRef && this.nextTimeoutRef === payload.referenciaIdempotencia) {
      this.nextTimeoutRef = null;
      if (this.simulateStampedBeforeTimeout) {
        const stamped = this.createAndStoreStamped(payload);
        this.stampedByRef.set(payload.referenciaIdempotencia, stamped);
      }
      throw new FiscalProviderError(
        'PAC_TIMEOUT',
        'Tiempo de espera agotado al comunicar con el PAC; resultado incierto.',
        true,
        true,
      );
    }

    const existing = this.stampedByRef.get(payload.referenciaIdempotencia);
    if (existing) {
      return existing;
    }

    return this.createAndStoreStamped(payload);
  }

  async consultarPorReferencia(referenciaIdempotencia: string): Promise<TimbradoResult | null> {
    return this.stampedByRef.get(referenciaIdempotencia) ?? null;
  }

  async cancelar(req: CancelacionRequest): Promise<CancelacionResult> {
    if (req.motivo === '01' && !req.folioSustitucion) {
      throw new FiscalProviderError(
        'SAT_CANCELACION_SUSTITUCION_REQUERIDA',
        'El motivo 01 requiere el UUID del comprobante sustituto.',
        false,
        false,
      );
    }

    const totalNum = Number(req.total);
    const esPublicoGeneral = req.rfcReceptor === 'XAXX010101000';
    const requiereAceptacion = !esPublicoGeneral && totalNum > 1000;
    const estatus = requiereAceptacion ? 'PENDIENTE_CANCELACION' : 'CANCELADO';

    const acuseXml =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<AcuseCancelacion UUID="${escapeXml(req.uuid)}" Motivo="${req.motivo}" ` +
      `Estatus="${estatus}" Fecha="${new Date().toISOString()}"/>`;

    this.cancelStatusByUuid.set(req.uuid, {
      codigoEstatus: 'S - Comprobante obtenido satisfactoriamente.',
      estado: requiereAceptacion ? 'Vigente' : 'Cancelado',
      estatusCancelacion: requiereAceptacion ? 'En proceso' : 'Cancelado sin aceptación',
      esCancelable: requiereAceptacion ? 'Cancelable con aceptación' : 'Cancelable sin aceptación',
    });

    return {
      estatus,
      acuseXml,
      requiereAceptacionReceptor: requiereAceptacion,
      mensaje: requiereAceptacion
        ? 'Solicitud enviada al Buzón Tributario del receptor (pendiente de aceptación).'
        : 'CFDI cancelado ante el SAT sin aceptación requerida.',
    };
  }

  async consultarEstatusSat(params: {
    uuid: string;
    rfcEmisor: string;
    rfcReceptor: string;
    total: string;
  }): Promise<EstatusSatResult> {
    const cancelado = this.cancelStatusByUuid.get(params.uuid);
    if (cancelado) return cancelado;

    if (!this.stampedByUuid.has(params.uuid)) {
      return {
        codigoEstatus: 'N - 602: Comprobante no encontrado.',
        estado: 'No Encontrado',
        estatusCancelacion: null,
        esCancelable: 'No cancelable',
      };
    }

    const esSinAceptacion = params.rfcReceptor === 'XAXX010101000' || Number(params.total) <= 1000;
    return {
      codigoEstatus: 'S - Comprobante obtenido satisfactoriamente.',
      estado: 'Vigente',
      estatusCancelacion: null,
      esCancelable: esSinAceptacion ? 'Cancelable sin aceptación' : 'Cancelable con aceptación',
    };
  }

  private validateSatRules(payload: CfdiPayload): void {
    const rfcRegex = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
    if (!rfcRegex.test(payload.receptor.rfc)) {
      throw new FiscalProviderError(
        'SAT_RFC_RECEPTOR_INVALIDO',
        'El RFC del receptor no tiene un formato válido ante el SAT.',
      );
    }
    if (!/^\d{5}$/.test(payload.receptor.domicilioFiscalReceptor)) {
      throw new FiscalProviderError(
        'SAT_CP_RECEPTOR_INVALIDO',
        'El código postal del receptor debe coincidir con su Constancia de Situación Fiscal (5 dígitos).',
      );
    }
    if (
      payload.receptor.rfc === 'XEXX010101000' &&
      payload.receptor.regimenFiscalReceptor !== '616'
    ) {
      throw new FiscalProviderError(
        'SAT_REGIMEN_RECEPTOR_INVALIDO',
        'El RFC extranjero requiere régimen fiscal 616.',
      );
    }
  }

  private createAndStoreStamped(payload: CfdiPayload): TimbradoResult {
    const uuid = randomUUID().toUpperCase();
    const fechaTimbrado = new Date();
    const conceptosXml = payload.conceptos
      .map(
        (c) =>
          `<cfdi:Concepto ClaveProdServ="${escapeXml(c.claveProdServ)}" ` +
          `Cantidad="${escapeXml(c.cantidad)}" ClaveUnidad="${escapeXml(c.claveUnidad)}" ` +
          `Descripcion="${escapeXml(c.descripcion)}" ValorUnitario="${escapeXml(c.valorUnitario)}" ` +
          `Importe="${escapeXml(c.importe)}"${c.descuento ? ` Descuento="${escapeXml(c.descuento)}"` : ''} ` +
          `ObjetoImp="${c.objetoImp}"/>`,
      )
      .join('');

    const globalXml = payload.informacionGlobal
      ? `<cfdi:InformacionGlobal Periodicidad="${payload.informacionGlobal.periodicidad}" Meses="${payload.informacionGlobal.meses}" Año="${payload.informacionGlobal.anio}"/>`
      : '';

    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<cfdi:Comprobante Version="4.0" Serie="${escapeXml(payload.serie)}" Folio="${escapeXml(payload.folio)}" ` +
      `Fecha="${escapeXml(payload.fecha)}" FormaPago="${payload.formaPago}" MetodoPago="${payload.metodoPago}" ` +
      `SubTotal="${payload.subTotal}"${payload.descuento ? ` Descuento="${payload.descuento}"` : ''} ` +
      `Moneda="MXN" Total="${payload.total}" TipoDeComprobante="I" Exportacion="01" ` +
      `LugarExpedicion="${payload.lugarExpedicion}">` +
      `${globalXml}` +
      `<cfdi:Emisor Rfc="${escapeXml(payload.emisor.rfc)}" Nombre="${escapeXml(payload.emisor.nombre)}" RegimenFiscal="${payload.emisor.regimenFiscal}"/>` +
      `<cfdi:Receptor Rfc="${escapeXml(payload.receptor.rfc)}" Nombre="${escapeXml(payload.receptor.nombre)}" DomicilioFiscalReceptor="${payload.receptor.domicilioFiscalReceptor}" RegimenFiscalReceptor="${payload.receptor.regimenFiscalReceptor}" UsoCFDI="${payload.receptor.usoCfdi}"/>` +
      `<cfdi:Conceptos>${conceptosXml}</cfdi:Conceptos>` +
      `<cfdi:Impuestos TotalImpuestosTrasladados="${payload.totalImpuestosTrasladados}"/>` +
      `<cfdi:Complemento><tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="${fechaTimbrado.toISOString()}"/></cfdi:Complemento>` +
      `</cfdi:Comprobante>`;

    const pdfBase64 = buildMinimalPdfBase64(`CFDI 4.0 ${payload.serie}-${payload.folio}`, [
      `UUID: ${uuid}`,
      `Emisor: ${payload.emisor.rfc}`,
      `Receptor: ${payload.receptor.rfc}`,
      `Total: $${payload.total} MXN`,
    ]);

    const result: TimbradoResult = {
      uuid,
      fechaTimbrado,
      xml,
      pdfBase64,
      pacReferencia: `FAKE-${uuid.slice(0, 8)}`,
    };

    this.stampedByRef.set(payload.referenciaIdempotencia, result);
    this.stampedByUuid.set(uuid, { payload, result });
    return result;
  }
}
