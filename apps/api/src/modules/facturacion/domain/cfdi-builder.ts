import { DecimalInput, ExactDecimal } from '@gastromanager/shared-types';
import { CfdiConceptoPayload, CfdiPayload } from '../providers/fiscal-provider.interface';

export interface PagoInputFiscal {
  metodoPago: string;
  monto: DecimalInput;
}

export interface ConceptoOrdenFiscalInput {
  nombre: string;
  cantidad: number;
  precioUnitario: DecimalInput;
  modificadoresExtra?: DecimalInput;
  claveProdServ?: string | null;
  claveUnidad?: string | null;
  objetoImp?: string | null;
  iepsTasa?: DecimalInput;
}

export interface BuildCfdiIndividualInput {
  referenciaIdempotencia: string;
  emisor: {
    rfc: string;
    razonSocial: string;
    regimenFiscal: string;
    codigoPostal: string;
    serie: string;
  };
  receptor: {
    rfc: string;
    nombre: string;
    domicilioFiscalReceptor: string;
    regimenFiscalReceptor: string;
    usoCfdi: string;
  };
  folioFiscal: number;
  fecha: string;
  ivaIncluido: boolean;
  ivaTasa: DecimalInput;
  ordenTotalTicket: DecimalInput;
  ordenDescuentoTicket?: DecimalInput;
  propinaExcluida?: DecimalInput;
  pagos: PagoInputFiscal[];
  conceptos: ConceptoOrdenFiscalInput[];
}

export interface OrdenGlobalFiscalInput {
  folio: string;
  subtotal: DecimalInput;
  descuento: DecimalInput;
  impuestos: DecimalInput;
  total: DecimalInput;
  pagos: PagoInputFiscal[];
}

export interface BuildCfdiGlobalInput {
  referenciaIdempotencia: string;
  emisor: {
    rfc: string;
    razonSocial: string;
    regimenFiscal: string;
    codigoPostal: string;
    serieGlobal: string;
  };
  folioFiscal: number;
  fecha: string;
  periodicidad: '01' | '02' | '03' | '04' | '05';
  meses: string;
  anio: number;
  ivaTasa: DecimalInput;
  ordenes: OrdenGlobalFiscalInput[];
}

const FORMA_PAGO_MAP: Record<string, string> = {
  efectivo: '01',
  cheque: '02',
  transferencia: '03',
  tarjeta_credito: '04',
  vales: '08',
  tarjeta_debito: '28',
};

const FORMA_PAGO_TIEBREAK_PRIORITY = ['04', '28', '03', '08', '02', '01'];

function compareFormaPagoEntries(a: [string, ExactDecimal], b: [string, ExactDecimal]): number {
  if (b[1].greaterThan(a[1])) return 1;
  if (a[1].greaterThan(b[1])) return -1;
  const idxA = FORMA_PAGO_TIEBREAK_PRIORITY.indexOf(a[0]);
  const idxB = FORMA_PAGO_TIEBREAK_PRIORITY.indexOf(b[0]);
  return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
}

export function resolverFormaPagoMixta(pagos: PagoInputFiscal[]): string {
  if (pagos.length === 0) return '01';
  const totales = new Map<string, ExactDecimal>();

  for (const p of pagos) {
    const clave = FORMA_PAGO_MAP[p.metodoPago.toLowerCase()] ?? '01';
    const prev = totales.get(clave) ?? new ExactDecimal(0);
    totales.set(clave, prev.plus(p.monto));
  }

  const ordered = Array.from(totales.entries()).sort(compareFormaPagoEntries);
  return ordered[0]?.[0] ?? '01';
}

function toCents(val: ExactDecimal): bigint {
  const fixed = val.toFixed(2);
  const negative = fixed.startsWith('-');
  const unsigned = negative ? fixed.slice(1) : fixed;
  const [ints, decs = '00'] = unsigned.split('.');
  const cents = BigInt(ints) * 100n + BigInt(decs.padEnd(2, '0').slice(0, 2));
  return negative ? -cents : cents;
}

function fromCents(cents: bigint): ExactDecimal {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const ints = abs / 100n;
  const decs = (abs % 100n).toString().padStart(2, '0');
  return new ExactDecimal(`${negative ? '-' : ''}${ints.toString()}.${decs}`);
}

export function distribuirCentavosResiduoMayor(
  targetCents: bigint,
  pesos: ExactDecimal[],
): bigint[] {
  if (pesos.length === 0) return [];
  const sumaPesos = pesos.reduce((acc, p) => acc.plus(p), new ExactDecimal(0));
  if (sumaPesos.equals(0) || targetCents === 0n) {
    return pesos.map(() => 0n);
  }

  const cuotas = pesos.map((peso, index) => {
    const exact = new ExactDecimal(targetCents.toString()).times(peso).dividedBy(sumaPesos);
    const rawScaled = exact.rawScaledValue();
    const scale = 100_000_000n;
    const floorVal = rawScaled / scale;
    const remainder = rawScaled - floorVal * scale;
    return { index, floorVal, remainder };
  });

  let asignado = cuotas.reduce((acc, c) => acc + c.floorVal, 0n);
  const faltante = targetCents - asignado;
  const sorted = [...cuotas].sort((a, b) =>
    b.remainder > a.remainder ? 1 : b.remainder < a.remainder ? -1 : a.index - b.index,
  );

  const step = faltante >= 0n ? 1n : -1n;
  const count = faltante >= 0n ? faltante : -faltante;
  for (let i = 0n; i < count && i < BigInt(sorted.length); i++) {
    sorted[Number(i)].floorVal += step;
    asignado += step;
  }

  const result = new Array<bigint>(pesos.length).fill(0n);
  for (const c of cuotas) {
    result[c.index] = c.floorVal;
  }
  return result;
}

function validarDatosFiscalesConceptos(conceptos: ConceptoOrdenFiscalInput[]): void {
  const faltantes = conceptos.filter(
    (c) =>
      !c.claveProdServ ||
      !/^\d{8}$/.test(c.claveProdServ) ||
      !c.claveUnidad ||
      !c.objetoImp ||
      !['01', '02', '03'].includes(c.objetoImp),
  );
  if (faltantes.length > 0) {
    const nombres = faltantes.map((f) => f.nombre).join(', ');
    throw new Error(`PRODUCTO_SIN_DATOS_FISCALES: ${nombres}`);
  }
}

function construirConceptosIndividuales(params: {
  conceptos: ConceptoOrdenFiscalInput[];
  basesCents: bigint[];
  descuentosSinIvaCents: bigint[];
  ivasCents: bigint[];
  gravadosMask: boolean[];
  tasaStr: string;
}) {
  let subTotalSum = new ExactDecimal(0);
  let descuentoSum = new ExactDecimal(0);
  let trasladosSum = new ExactDecimal(0);

  const conceptosPayload: CfdiConceptoPayload[] = params.conceptos.map((c, i) => {
    const baseDec = fromCents(params.basesCents[i]);
    const descDec = fromCents(params.descuentosSinIvaCents[i]);
    const importeDec = baseDec.plus(descDec);
    const ivaDec = fromCents(params.ivasCents[i]);
    const valorUnitarioDec = importeDec.dividedBy(c.cantidad);

    subTotalSum = subTotalSum.plus(importeDec);
    descuentoSum = descuentoSum.plus(descDec);
    trasladosSum = trasladosSum.plus(ivaDec);

    const traslados = params.gravadosMask[i]
      ? [
          {
            base: baseDec.toFixed(2),
            impuesto: '002' as const,
            tipoFactor: 'Tasa' as const,
            tasaOCuota: params.tasaStr,
            importe: ivaDec.toFixed(2),
          },
        ]
      : [];

    return {
      claveProdServ: c.claveProdServ as string,
      cantidad: String(c.cantidad),
      claveUnidad: c.claveUnidad as string,
      descripcion: c.nombre.trim().slice(0, 200),
      valorUnitario: valorUnitarioDec.toFixed(6),
      importe: importeDec.toFixed(2),
      ...(descDec.greaterThan(0) ? { descuento: descDec.toFixed(2) } : {}),
      objetoImp: c.objetoImp as '01' | '02' | '03',
      traslados,
    };
  });

  return { conceptosPayload, subTotalSum, descuentoSum, trasladosSum };
}

export function buildCfdiIndividualPayload(input: BuildCfdiIndividualInput): CfdiPayload {
  if (input.conceptos.length === 0) {
    throw new Error('ORDEN_SIN_CONCEPTOS_FACTURABLES');
  }
  validarDatosFiscalesConceptos(input.conceptos);

  const tasa = new ExactDecimal(input.ivaTasa);
  const tasaStr = tasa.toFixed(6);
  const factorIva = tasa.plus(1);

  const brutos = input.conceptos.map((c) =>
    new ExactDecimal(c.precioUnitario).plus(c.modificadoresExtra ?? 0).times(c.cantidad),
  );
  const descuentosBrutoCents = distribuirCentavosResiduoMayor(
    toCents(new ExactDecimal(input.ordenDescuentoTicket ?? 0)),
    brutos,
  );
  const netosBruto = brutos.map((b, i) =>
    ExactDecimal.max(new ExactDecimal(0), b.minus(fromCents(descuentosBrutoCents[i]))),
  );

  const targetTotalCents = toCents(new ExactDecimal(input.ordenTotalTicket));
  const gravadosMask = input.conceptos.map((c) => c.objetoImp === '02' && tasa.greaterThan(0));
  const targetSubtotalNetoCents =
    gravadosMask.every(Boolean) && input.ivaIncluido
      ? toCents(fromCents(targetTotalCents).dividedBy(factorIva))
      : toCents(
          netosBruto.reduce(
            (acc, nb, i) =>
              acc.plus(gravadosMask[i] && input.ivaIncluido ? nb.dividedBy(factorIva) : nb),
            new ExactDecimal(0),
          ),
        );
  const targetIvaTotalCents = targetTotalCents - targetSubtotalNetoCents;

  const basesCents = distribuirCentavosResiduoMayor(targetSubtotalNetoCents, netosBruto);
  const pesosGravados = netosBruto.map((nb, i) => (gravadosMask[i] ? nb : new ExactDecimal(0)));
  const ivasCents = distribuirCentavosResiduoMayor(targetIvaTotalCents, pesosGravados);
  const descuentosSinIvaCents = descuentosBrutoCents.map((dc, i) =>
    gravadosMask[i] && input.ivaIncluido ? toCents(fromCents(dc).dividedBy(factorIva)) : dc,
  );

  const { conceptosPayload, subTotalSum, descuentoSum, trasladosSum } =
    construirConceptosIndividuales({
      conceptos: input.conceptos,
      basesCents,
      descuentosSinIvaCents,
      ivasCents,
      gravadosMask,
      tasaStr,
    });

  return {
    referenciaIdempotencia: input.referenciaIdempotencia,
    tipoDeComprobante: 'I',
    serie: input.emisor.serie,
    folio: String(input.folioFiscal),
    fecha: input.fecha,
    formaPago: resolverFormaPagoMixta(input.pagos),
    metodoPago: 'PUE',
    moneda: 'MXN',
    exportacion: '01',
    lugarExpedicion: input.emisor.codigoPostal,
    subTotal: subTotalSum.toFixed(2),
    ...(descuentoSum.greaterThan(0) ? { descuento: descuentoSum.toFixed(2) } : {}),
    totalImpuestosTrasladados: trasladosSum.toFixed(2),
    total: subTotalSum.minus(descuentoSum).plus(trasladosSum).toFixed(2),
    emisor: {
      rfc: input.emisor.rfc,
      nombre: input.emisor.razonSocial,
      regimenFiscal: input.emisor.regimenFiscal,
    },
    receptor: input.receptor,
    conceptos: conceptosPayload,
  };
}

export function buildCfdiGlobalPayload(input: BuildCfdiGlobalInput): CfdiPayload {
  if (input.ordenes.length === 0) {
    throw new Error('PERIODO_SIN_VENTAS_FACTURABLES');
  }

  const tasa = new ExactDecimal(input.ivaTasa);
  const tasaStr = tasa.toFixed(6);
  const todosPagos = input.ordenes.flatMap((o) => o.pagos);

  let subTotalSum = new ExactDecimal(0);
  let impuestosSum = new ExactDecimal(0);

  const conceptos: CfdiConceptoPayload[] = input.ordenes.map((o) => {
    const totalDec = new ExactDecimal(o.total);
    const subDec = totalDec.dividedBy(tasa.plus(1)).toDecimalPlaces(2);
    const ivaDec = totalDec.minus(subDec);
    subTotalSum = subTotalSum.plus(subDec);
    impuestosSum = impuestosSum.plus(ivaDec);

    return {
      claveProdServ: '01010101',
      noIdentificacion: o.folio,
      cantidad: '1',
      claveUnidad: 'ACT',
      descripcion: 'Venta',
      valorUnitario: subDec.toFixed(2),
      importe: subDec.toFixed(2),
      objetoImp: '02',
      traslados: [
        {
          base: subDec.toFixed(2),
          impuesto: '002',
          tipoFactor: 'Tasa',
          tasaOCuota: tasaStr,
          importe: ivaDec.toFixed(2),
        },
      ],
    };
  });

  return {
    referenciaIdempotencia: input.referenciaIdempotencia,
    tipoDeComprobante: 'I',
    serie: input.emisor.serieGlobal,
    folio: String(input.folioFiscal),
    fecha: input.fecha,
    formaPago: resolverFormaPagoMixta(todosPagos),
    metodoPago: 'PUE',
    moneda: 'MXN',
    exportacion: '01',
    lugarExpedicion: input.emisor.codigoPostal,
    subTotal: subTotalSum.toFixed(2),
    totalImpuestosTrasladados: impuestosSum.toFixed(2),
    total: subTotalSum.plus(impuestosSum).toFixed(2),
    emisor: {
      rfc: input.emisor.rfc,
      nombre: input.emisor.razonSocial,
      regimenFiscal: input.emisor.regimenFiscal,
    },
    receptor: {
      rfc: 'XAXX010101000',
      nombre: 'PUBLICO EN GENERAL',
      domicilioFiscalReceptor: input.emisor.codigoPostal,
      regimenFiscalReceptor: '616',
      usoCfdi: 'S01',
    },
    informacionGlobal: {
      periodicidad: input.periodicidad,
      meses: input.meses,
      anio: input.anio,
    },
    conceptos,
  };
}
