export type DecimalInput = ExactDecimal | string | number | { toFixed(dp?: number): string; toString(): string };

const INTERNAL_DECIMALS = 8;
const SCALE = BigInt(10 ** INTERNAL_DECIMALS); // 100_000_000n

function parseToScaledBigInt(input: DecimalInput): bigint {
  if (input instanceof ExactDecimal) {
    return input.rawScaledValue();
  }
  const rawStr =
    typeof input === 'object' && input !== null
      ? input.toString()
      : String(input);

  const trimmed = rawStr.trim();
  if (!trimmed || trimmed === '0') return 0n;

  const negative = trimmed.startsWith('-');
  const unsigned = negative || trimmed.startsWith('+') ? trimmed.slice(1) : trimmed;

  const [intPartRaw, fracPartRaw = ''] = unsigned.split('.');
  const intClean = intPartRaw.replace(/[^0-9]/g, '') || '0';
  const fracClean = fracPartRaw.replace(/[^0-9]/g, '');

  const paddedFrac = (fracClean + '0'.repeat(INTERNAL_DECIMALS + 1)).slice(
    0,
    INTERNAL_DECIMALS + 1,
  );
  const mainFrac = paddedFrac.slice(0, INTERNAL_DECIMALS);
  const nextDigit = paddedFrac.charCodeAt(INTERNAL_DECIMALS) - 48;

  let scaled = BigInt(intClean) * SCALE + BigInt(mainFrac || '0');
  if (nextDigit >= 5) {
    scaled += 1n;
  }

  return negative ? -scaled : scaled;
}

/**
 * Implementación Decimal pura de precisión exacta basada en BigInt (escala 10^8)
 * sin dependencias externas y sin aritmética de punto flotante (IEEE 754).
 * Compatible en navegador (PWA Offline) y servidor (Node.js).
 */
export class ExactDecimal {
  static readonly ROUND_HALF_UP = 4;

  private readonly scaled: bigint;

  constructor(value: DecimalInput) {
    this.scaled = parseToScaledBigInt(value);
  }

  private static fromScaled(scaled: bigint): ExactDecimal {
    const instance = Object.create(ExactDecimal.prototype) as ExactDecimal;
    Object.defineProperty(instance, 'scaled', {
      value: scaled,
      writable: false,
      enumerable: false,
    });
    return instance;
  }

  rawScaledValue(): bigint {
    return this.scaled;
  }

  plus(other: DecimalInput): ExactDecimal {
    return ExactDecimal.fromScaled(this.scaled + parseToScaledBigInt(other));
  }

  minus(other: DecimalInput): ExactDecimal {
    return ExactDecimal.fromScaled(this.scaled - parseToScaledBigInt(other));
  }

  times(other: DecimalInput): ExactDecimal {
    const b = parseToScaledBigInt(other);
    const product = this.scaled * b;
    const negative = product < 0n;
    const absProduct = negative ? -product : product;
    const half = SCALE / 2n;
    const rounded = (absProduct + half) / SCALE;
    return ExactDecimal.fromScaled(negative ? -rounded : rounded);
  }

  dividedBy(other: DecimalInput): ExactDecimal {
    const divisor = parseToScaledBigInt(other);
    if (divisor === 0n) {
      throw new Error('DIVISION_POR_CERO');
    }
    const negative = (this.scaled < 0n) !== (divisor < 0n);
    const numAbs = this.scaled < 0n ? -this.scaled : this.scaled;
    const denAbs = divisor < 0n ? -divisor : divisor;

    const numeratorScaled = numAbs * SCALE;
    const quotient = (numeratorScaled + denAbs / 2n) / denAbs;
    return ExactDecimal.fromScaled(negative ? -quotient : quotient);
  }

  toDecimalPlaces(dp: number, _roundingMode: number = ExactDecimal.ROUND_HALF_UP): ExactDecimal {
    if (dp >= INTERNAL_DECIMALS) return this;
    const factor = BigInt(10 ** (INTERNAL_DECIMALS - dp));
    const negative = this.scaled < 0n;
    const absVal = negative ? -this.scaled : this.scaled;
    const remainder = absVal % factor;
    let truncated = absVal - remainder;
    if (remainder * 2n >= factor) {
      truncated += factor;
    }
    return ExactDecimal.fromScaled(negative ? -truncated : truncated);
  }

  equals(other: DecimalInput): boolean {
    return this.scaled === parseToScaledBigInt(other);
  }

  greaterThan(other: DecimalInput): boolean {
    return this.scaled > parseToScaledBigInt(other);
  }

  lessThan(other: DecimalInput): boolean {
    return this.scaled < parseToScaledBigInt(other);
  }

  toFixed(dp = 2): string {
    const rounded = this.toDecimalPlaces(dp);
    const negative = rounded.scaled < 0n;
    const absVal = negative ? -rounded.scaled : rounded.scaled;
    const intPart = absVal / SCALE;
    const fracPart = absVal % SCALE;
    if (dp <= 0) {
      return `${negative && intPart > 0n ? '-' : ''}${intPart.toString()}`;
    }
    const fracStr = fracPart
      .toString()
      .padStart(INTERNAL_DECIMALS, '0')
      .slice(0, dp);
    const sign = negative && (intPart > 0n || BigInt(fracStr) > 0n) ? '-' : '';
    return `${sign}${intPart.toString()}.${fracStr}`;
  }

  toString(): string {
    return this.toFixed(2);
  }

  toNumber(): number {
    return parseFloat(this.toFixed(INTERNAL_DECIMALS));
  }

  static min(a: DecimalInput, b: DecimalInput): ExactDecimal {
    const da = a instanceof ExactDecimal ? a : new ExactDecimal(a);
    const db = b instanceof ExactDecimal ? b : new ExactDecimal(b);
    return da.lessThan(db) ? da : db;
  }

  static max(a: DecimalInput, b: DecimalInput): ExactDecimal {
    const da = a instanceof ExactDecimal ? a : new ExactDecimal(a);
    const db = b instanceof ExactDecimal ? b : new ExactDecimal(b);
    return da.greaterThan(db) ? da : db;
  }
}

export interface SharedPricingModificador {
  id?: number;
  nombre: string;
  precioExtra: DecimalInput;
}

export interface SharedPricingDescuento {
  tipo: 'porcentaje' | 'monto' | 'monto_fijo' | 'cortesia' | string;
  valor: DecimalInput;
}

export interface SharedPricingItem {
  precioOriginal: DecimalInput;
  cantidad: number;
  ivaIncluido?: boolean;
  modificadores?: SharedPricingModificador[];
}

export interface SharedPricingOrden {
  items: SharedPricingItem[];
  ivaIncluido: boolean;
  ivaTasa: DecimalInput;
  descuentos?: SharedPricingDescuento[];
}

export interface SharedPricingResult {
  subtotal: ExactDecimal;
  descuento: ExactDecimal;
  impuestos: ExactDecimal;
  total: ExactDecimal;
}

/**
 * Motor de precios puro compartido entre Cliente (PWA Offline) y Servidor (API).
 * Garantiza identidad contable exacta al centavo: subtotal + impuestos === total (con IVA incluido).
 */
export function calcularOrdenCompartida(orden: SharedPricingOrden): SharedPricingResult {
  let brutoAcumulado = new ExactDecimal(0);
  const tasa = new ExactDecimal(orden.ivaTasa);

  for (const item of orden.items) {
    let precioUnitario = new ExactDecimal(item.precioOriginal);

    if (item.modificadores) {
      for (const mod of item.modificadores) {
        precioUnitario = precioUnitario.plus(new ExactDecimal(mod.precioExtra));
      }
    }

    const lineaTotal = precioUnitario.times(item.cantidad);
    brutoAcumulado = brutoAcumulado.plus(lineaTotal);
  }

  let descuentoBruto = new ExactDecimal(0);
  if (orden.descuentos && orden.descuentos.length > 0) {
    for (const d of orden.descuentos) {
      const val = new ExactDecimal(d.valor);
      if (d.tipo === 'porcentaje') {
        descuentoBruto = descuentoBruto.plus(brutoAcumulado.times(val).dividedBy(100));
      } else if (d.tipo === 'cortesia') {
        descuentoBruto = brutoAcumulado;
      } else {
        descuentoBruto = descuentoBruto.plus(val);
      }
    }
  }

  const brutoRedondeado = brutoAcumulado.toDecimalPlaces(2, ExactDecimal.ROUND_HALF_UP);
  const descuentoTopado = ExactDecimal.min(
    ExactDecimal.max(
      new ExactDecimal(0),
      descuentoBruto.toDecimalPlaces(2, ExactDecimal.ROUND_HALF_UP),
    ),
    brutoRedondeado,
  );
  const neto = ExactDecimal.max(
    new ExactDecimal(0),
    brutoRedondeado.minus(descuentoTopado),
  );

  if (orden.ivaIncluido) {
    const total = neto;
    const subtotal = total
      .dividedBy(tasa.plus(1))
      .toDecimalPlaces(2, ExactDecimal.ROUND_HALF_UP);
    const impuestos = total.minus(subtotal);
    return {
      subtotal,
      descuento: descuentoTopado,
      impuestos,
      total,
    };
  } else {
    const subtotal = neto;
    const impuestos = subtotal
      .times(tasa)
      .toDecimalPlaces(2, ExactDecimal.ROUND_HALF_UP);
    const total = subtotal.plus(impuestos);
    return {
      subtotal,
      descuento: descuentoTopado,
      impuestos,
      total,
    };
  }
}

export interface PrecioHistorialEntry {
  precio: DecimalInput;
  catalogoVersion: number;
  vigenteDesde: Date | string;
  vigenteHasta?: Date | string | null;
}

export interface VerificacionPrecioOfflineResult {
  reproducible: boolean;
  precioReproducido: ExactDecimal;
  fuente: 'CATALOGO_ACTUAL' | 'HISTORIAL_VERSION' | 'HISTORIAL_FECHA' | 'NO_REPRODUCIBLE';
}

/**
 * Verifica si el precio unitario con el que se cobró offline puede ser reproducido
 * por el catálogo actual o el historial de versiones de precios del servidor.
 */
export function verificarPrecioOfflineReproducible(params: {
  precioCobrado: DecimalInput;
  precioActualCatalogo: DecimalInput;
  historial: PrecioHistorialEntry[];
  catalogoVersionOrden?: number;
  fechaOrdenOffline?: Date | string;
}): VerificacionPrecioOfflineResult {
  const cobrado = new ExactDecimal(params.precioCobrado).toDecimalPlaces(2);
  const actual = new ExactDecimal(params.precioActualCatalogo).toDecimalPlaces(2);

  if (cobrado.equals(actual)) {
    return {
      reproducible: true,
      precioReproducido: actual,
      fuente: 'CATALOGO_ACTUAL',
    };
  }

  if (params.catalogoVersionOrden !== undefined) {
    const matchVersion = params.historial.find(
      (h) =>
        h.catalogoVersion === params.catalogoVersionOrden &&
        new ExactDecimal(h.precio).toDecimalPlaces(2).equals(cobrado),
    );
    if (matchVersion) {
      return {
        reproducible: true,
        precioReproducido: cobrado,
        fuente: 'HISTORIAL_VERSION',
      };
    }
  }

  if (params.fechaOrdenOffline) {
    const ts = new Date(params.fechaOrdenOffline).getTime();
    if (!Number.isNaN(ts)) {
      const matchFecha = params.historial.find((h) => {
        const desde = new Date(h.vigenteDesde).getTime();
        const hasta = h.vigenteHasta ? new Date(h.vigenteHasta).getTime() : Infinity;
        return (
          ts >= desde &&
          ts <= hasta &&
          new ExactDecimal(h.precio).toDecimalPlaces(2).equals(cobrado)
        );
      });
      if (matchFecha) {
        return {
          reproducible: true,
          precioReproducido: cobrado,
          fuente: 'HISTORIAL_FECHA',
        };
      }
    }
  }

  // Fallback: si el precio figura en el historial reciente del producto
  const matchAnyHistorial = params.historial.find((h) =>
    new ExactDecimal(h.precio).toDecimalPlaces(2).equals(cobrado),
  );
  if (matchAnyHistorial) {
    return {
      reproducible: true,
      precioReproducido: cobrado,
      fuente: 'HISTORIAL_VERSION',
    };
  }

  return {
    reproducible: false,
    precioReproducido: actual,
    fuente: 'NO_REPRODUCIBLE',
  };
}
