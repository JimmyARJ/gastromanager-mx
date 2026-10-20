import { Prisma } from '@prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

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
 * Función pura que calcula los montos totales, descuentos, subtotales e impuestos
 * usando aritmética decimal exacta y garantizando subtotal + impuestos === total.
 */
export function calcularOrden(orden: PricingOrden): PricingResult {
  let brutoAcumulado = new Decimal(0);
  const tasa = new Decimal(orden.ivaTasa);

  for (const item of orden.items) {
    let precioUnitario = new Decimal(item.precioOriginal);

    if (item.modificadores) {
      for (const mod of item.modificadores) {
        precioUnitario = precioUnitario.plus(new Decimal(mod.precioExtra));
      }
    }

    const lineaTotal = precioUnitario.times(item.cantidad);
    brutoAcumulado = brutoAcumulado.plus(lineaTotal);
  }

  let descuentoBruto = new Decimal(0);
  if (orden.descuentos && orden.descuentos.length > 0) {
    for (const d of orden.descuentos) {
      const val = new Decimal(d.valor);
      if (d.tipo === 'porcentaje') {
        descuentoBruto = descuentoBruto.plus(brutoAcumulado.times(val).dividedBy(100));
      } else if (d.tipo === 'cortesia') {
        descuentoBruto = brutoAcumulado;
      } else {
        descuentoBruto = descuentoBruto.plus(val);
      }
    }
  }

  const brutoRedondeado = brutoAcumulado.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const descuentoTopado = Decimal.min(
    Decimal.max(new Decimal(0), descuentoBruto.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)),
    brutoRedondeado,
  );
  const neto = Decimal.max(new Decimal(0), brutoRedondeado.minus(descuentoTopado));

  if (orden.ivaIncluido) {
    const total = neto;
    const subtotal = total.dividedBy(tasa.plus(1)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const impuestos = total.minus(subtotal);
    return {
      subtotal,
      descuento: descuentoTopado,
      impuestos,
      total,
    };
  } else {
    const subtotal = neto;
    const impuestos = subtotal.times(tasa).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const total = subtotal.plus(impuestos);
    return {
      subtotal,
      descuento: descuentoTopado,
      impuestos,
      total,
    };
  }
}
