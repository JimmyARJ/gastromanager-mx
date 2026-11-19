export const FISCAL_PROVIDER = Symbol('FISCAL_PROVIDER');

export interface CfdiConceptoTrasladoPayload {
  base: string;
  impuesto: '002' | '003';
  tipoFactor: 'Tasa';
  tasaOCuota: string;
  importe: string;
}

export interface CfdiConceptoPayload {
  claveProdServ: string;
  noIdentificacion?: string;
  cantidad: string;
  claveUnidad: string;
  unidad?: string;
  descripcion: string;
  valorUnitario: string;
  importe: string;
  descuento?: string;
  objetoImp: '01' | '02' | '03';
  traslados: CfdiConceptoTrasladoPayload[];
}

export interface CfdiInformacionGlobalPayload {
  periodicidad: '01' | '02' | '03' | '04' | '05';
  meses: string;
  anio: number;
}

export interface CfdiPayload {
  referenciaIdempotencia: string;
  tipoDeComprobante: 'I';
  serie: string;
  folio: string;
  fecha: string;
  formaPago: string;
  metodoPago: 'PUE';
  moneda: 'MXN';
  exportacion: '01';
  lugarExpedicion: string;
  subTotal: string;
  descuento?: string;
  totalImpuestosTrasladados: string;
  total: string;
  emisor: {
    rfc: string;
    nombre: string;
    regimenFiscal: string;
  };
  receptor: {
    rfc: string;
    nombre: string;
    domicilioFiscalReceptor: string;
    regimenFiscalReceptor: string;
    usoCfdi: string;
  };
  informacionGlobal?: CfdiInformacionGlobalPayload;
  conceptos: CfdiConceptoPayload[];
}

export interface CsdUploadRequest {
  tenantId: string;
  rfc: string;
  cerBase64: string;
  keyBase64: string;
  csdPassword: string;
  noCertificado?: string;
}

export interface CsdUploadResult {
  pacCsdRef: string;
  noCertificado: string;
  vigenteDesde: Date;
  vigenteHasta: Date;
}

export interface TimbradoResult {
  uuid: string;
  fechaTimbrado: Date;
  xml: string;
  pdfBase64: string;
  pacReferencia: string;
}

export interface CancelacionRequest {
  uuid: string;
  rfcEmisor: string;
  rfcReceptor: string;
  total: string;
  motivo: '01' | '02' | '03' | '04';
  folioSustitucion?: string;
}

export interface CancelacionResult {
  estatus: 'CANCELADO' | 'PENDIENTE_CANCELACION' | 'RECHAZADO';
  acuseXml: string;
  requiereAceptacionReceptor: boolean;
  mensaje: string;
}

export interface EstatusSatResult {
  codigoEstatus: string;
  estado: 'Vigente' | 'Cancelado' | 'No Encontrado';
  estatusCancelacion:
    | 'En proceso'
    | 'Cancelado sin aceptación'
    | 'Cancelado con aceptación'
    | 'Plazo vencido'
    | 'Solicitud rechazada'
    | null;
  esCancelable: 'Cancelable sin aceptación' | 'Cancelable con aceptación' | 'No cancelable';
}

export interface FiscalProvider {
  readonly providerName: string;
  readonly supportsCsdCustody: boolean;

  cargarCsd?(req: CsdUploadRequest): Promise<CsdUploadResult>;
  timbrar(payload: CfdiPayload): Promise<TimbradoResult>;
  consultarPorReferencia(referenciaIdempotencia: string): Promise<TimbradoResult | null>;
  cancelar(req: CancelacionRequest): Promise<CancelacionResult>;
  consultarEstatusSat(params: {
    uuid: string;
    rfcEmisor: string;
    rfcReceptor: string;
    total: string;
  }): Promise<EstatusSatResult>;
}
