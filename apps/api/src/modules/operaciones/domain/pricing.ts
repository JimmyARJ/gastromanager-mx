import { Prisma } from '@prisma/client';
import {
  calcularOrdenCompartida,
  verificarPrecioOfflineReproducible,
  ExactDecimal,
} from '@gastromanager/shared-types';

type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

export { ExactDecimal, calcularOrdenCompartida, verificarPrecioOfflineReproducible };

export interface PricingModificador {
  id?: number;
  nombre: string;
  precioExtra: Decimal | number | string;
}

export interface PricingDescuento {
  tipo: 'porcentaje' | 'monto' | 'monto_fijo' | 'cortesia' | string;
  valor: Decimal | number | string;
}

export interface PricingItem {
  precioOriginal: Decimal | number | string;
  cantidad: number;
  ivaIncluido?: boolean;
  modificadores?: PricingModificador[];
}

export interface PricingOrden {
  items: PricingItem[];
  ivaIncluido: boolean;
  ivaTasa: Decimal | number | string; // e.g. 0.16 (16%) o 0.08 (8%)
  descuentos?: PricingDescuento[];
}

export interface PricingResult {
  subtotal: Decimal;
  descuento: Decimal;
  impuestos: Decimal;
  total: Decimal;
}

/**
 * Función pura que delega al motor compartido (@gastromanager/shared-types)
 * garantizando que cliente (PWA Offline) y servidor calculen exactamente los mismos
 * montos con redondeo ROUND_HALF_UP e identidad subtotal + impuestos === total.
 */
export function calcularOrden(orden: PricingOrden): PricingResult {
  const shared = calcularOrdenCompartida(orden);
  return {
    subtotal: new Decimal(shared.subtotal.toFixed(2)),
    descuento: new Decimal(shared.descuento.toFixed(2)),
    impuestos: new Decimal(shared.impuestos.toFixed(2)),
    total: new Decimal(shared.total.toFixed(2)),
  };
}
