import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const mxnFormatterWithCents = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const mxnFormatterNoCents = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Convierte cualquier texto numérico con o sin comas ("1800", "1,800", "$1,800.50")
 * en un número válido para enviar al servidor.
 */
export function parseMontoMX(value: string | number | null | undefined): number {
  if (typeof value === 'number') return Number.isNaN(value) ? 0 : value;
  if (!value) return 0;
  const cleaned = String(value).replace(/[^0-9.-]/g, '');
  const num = Number(cleaned);
  return Number.isNaN(num) ? 0 : num;
}

/**
 * Formatea en vivo mientras el usuario escribe:
 * - Si escribe "1800" -> muestra "1,800"
 * - Si escribe "5222" -> muestra "5,222"
 * - El punto decimal es totalmente opcional (ej. "1,800.5" o "1,800.50")
 */
export function formatMontoInputMX(raw: string): string {
  const sinSimbolos = raw.replace(/[^0-9.]/g, '');
  if (!sinSimbolos) return '';

  const partes = sinSimbolos.split('.');
  const enteroRaw = partes[0].replace(/^0+(?=\d)/, '');
  const enteroFormateado = enteroRaw
    ? Number(enteroRaw).toLocaleString('es-MX')
    : partes.length > 1
      ? '0'
      : '';

  if (partes.length > 1) {
    const decimales = partes.slice(1).join('').slice(0, 2);
    return `${enteroFormateado}.${decimales}`;
  }
  return enteroFormateado;
}

/**
 * Limpia una cantidad con o sin comas a string decimal puro para la API ("1,800.5" -> "1800.5")
 */
export function cleanNumericString(raw: string): string {
  const cleaned = String(raw).replace(/,/g, '').trim();
  return cleaned || '0';
}

export function formatMXN(value: string | number | null | undefined): string {
  const num = parseMontoMX(value);
  const rounded2 = Math.round(num * 100) / 100;
  if (Number.isInteger(rounded2)) {
    return mxnFormatterNoCents.format(rounded2);
  }
  return mxnFormatterWithCents.format(rounded2);
}

/**
 * Formatea una cantidad eliminando ceros decimales innecesarios (.0000) y agregando comas de miles.
 * Ej: "1800.0000" -> "1,800", "1.8000" -> "1.8", "4.0000" -> "4"
 */
export function formatCantidad(value: string | number | null | undefined): string {
  const num = parseMontoMX(value);
  const clean = Number(num.toFixed(4));
  return clean.toLocaleString('es-MX', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

/**
 * Devuelve el nombre amigable en español de la unidad de medida.
 * Ej: ('kg', 1.8) -> 'kilos', ('kg', 1) -> 'kilo'
 */
export function formatUnidadHumana(
  unidad: string,
  cantidad?: string | number | null,
): string {
  const num = parseMontoMX(cantidad ?? 2);
  const esSingular = Math.abs(num) === 1;
  const u = unidad.toLowerCase();
  if (u === 'kg') return esSingular ? 'kilo' : 'kilos';
  if (u === 'g') return esSingular ? 'gramo' : 'gramos';
  if (u === 'lt') return esSingular ? 'litro' : 'litros';
  if (u === 'ml') return 'ml';
  if (u === 'pza') return esSingular ? 'pieza' : 'piezas';
  return unidad;
}

/**
 * Combina cantidad sin .0000 y unidad legible:
 * Ej: ("1.8000", "kg") -> "1.8 kilos"
 */
export function formatCantidadConUnidad(
  value: string | number | null | undefined,
  unidad: string,
): string {
  return `${formatCantidad(value)} ${formatUnidadHumana(unidad, value)}`;
}

/**
 * Formatea costos o montos de inventario sin ceros innecesarios (.0000).
 * Ej: "72.0000" -> "$72", "1800.0000" -> "$1,800", "145.5000" -> "$145.50"
 */
export function formatCosto(value: string | number | null | undefined): string {
  return formatMXN(value);
}
