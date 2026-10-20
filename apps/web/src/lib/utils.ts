import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const mxnFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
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
