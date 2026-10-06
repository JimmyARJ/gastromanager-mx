import { Prisma } from '@prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

export interface PricingModificador {
  nombre: string;
  precioExtra: Decimal | number;
}

export interface PricingItem {
  precioOriginal: Decimal | number;
  cantidad: number;
  modificadores?: PricingModificador[];
}

export interface PricingOrden {
  items: PricingItem[];
  ivaIncluido: boolean;
  ivaTasa: Decimal | number; // e.g. 0.16 (16%) o 0.08 (8%)
}

export interface PricingResult {
  subtotal: Decimal;
  impuestos: Decimal;
  total: Decimal;
}

/**
 * Función pura que calcula los montos totales, subtotales y de impuestos 
 * usando aritmética decimal exacta. Redondea al nivel final para evitar deriva de centavos.
 */
export function calcularOrden(orden: PricingOrden): PricingResult {
  let acumuladoSubtotal = new Decimal(0);
  let acumuladoImpuestos = new Decimal(0);
  let acumuladoTotal = new Decimal(0);
  const tasa = new Decimal(orden.ivaTasa);

  for (const item of orden.items) {
    let precioUnitario = new Decimal(item.precioOriginal);
    
    if (item.modificadores) {
      for (const mod of item.modificadores) {
        precioUnitario = precioUnitario.plus(new Decimal(mod.precioExtra));
      }
    }
    
    const lineaTotal = precioUnitario.times(item.cantidad);
    
    if (orden.ivaIncluido) {
      // Base = Total / (1 + Tasa)
      // IVA = Total - Base
      const lineaBase = lineaTotal.dividedBy(tasa.plus(1));
      const lineaIva = lineaTotal.minus(lineaBase);
      
      acumuladoSubtotal = acumuladoSubtotal.plus(lineaBase);
      acumuladoImpuestos = acumuladoImpuestos.plus(lineaIva);
      acumuladoTotal = acumuladoTotal.plus(lineaTotal);
    } else {
      // Base = Total
      // IVA = Base * Tasa
      const lineaIva = lineaTotal.times(tasa);
      
      acumuladoSubtotal = acumuladoSubtotal.plus(lineaTotal);
      acumuladoImpuestos = acumuladoImpuestos.plus(lineaIva);
      acumuladoTotal = acumuladoTotal.plus(lineaTotal).plus(lineaIva);
    }
  }

  // Redondeo ROUND_HALF_UP al final del ciclo
  return {
    subtotal: acumuladoSubtotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
    impuestos: acumuladoImpuestos.toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
    total: acumuladoTotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
  };
}
