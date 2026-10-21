import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const mxnFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const mxnCleanFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMXN(value: string | number | null | undefined): string {
  const num = typeof value === 'string' ? Number(value) : (value ?? 0);
  if (Number.isNaN(num)) {
    return mxnFormatter.format(0);
  }
  return mxnFormatter.format(num);
}

/**
 * Formatea una cantidad eliminando ceros decimales innecesarios (.0000).
 * Ej: "1.8000" -> "1.8", "4.0000" -> "4", "0.0450" -> "0.045"
 */
export function formatCantidad(value: string | number | null | undefined): string {
  const num = typeof value === 'string' ? Number(value) : (value ?? 0);
  if (Number.isNaN(num)) return '0';
  return Number(num.toFixed(4)).toString();
}

/**
 * Devuelve el nombre amigable en español de la unidad de medida.
 * Ej: ('kg', 1.8) -> 'kilos', ('kg', 1) -> 'kilo'
 */
export function formatUnidadHumana(
  unidad: string,
  cantidad?: string | number | null,
): string {
  const num = typeof cantidad === 'string' ? Number(cantidad) : (cantidad ?? 2);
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
 * Ej: "72.0000" -> "$72", "145.5000" -> "$145.50"
 */
export function formatCosto(value: string | number | null | undefined): string {
  const num = typeof value === 'string' ? Number(value) : (value ?? 0);
  if (Number.isNaN(num)) return '$0';
  const rounded2 = Number(num.toFixed(2));
  if (Number.isInteger(rounded2)) {
    return mxnCleanFormatter.format(rounded2);
  }
  return mxnFormatter.format(num);
}
