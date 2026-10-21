import { Prisma } from '@prisma/client';

const Decimal = Prisma.Decimal;
const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const HUNDRED = new Decimal(100);

/**
 * Calcula el nuevo Costo Promedio Ponderado (CPP) en una entrada por compra.
 * Regla:
 * - Si stockActual <= 0: nuevoCostoPromedio = costoCompra
 * - Si stockActual > 0: ((stockActual * costoPromedio) + (cantidad * costoCompra)) / (stockActual + cantidad)
 * Redondeado a 4 decimales (ROUND_HALF_EVEN).
 */
export function calcularCostoPromedioPonderado(
  stockActual: Prisma.Decimal,
  costoPromedioActual: Prisma.Decimal,
  cantidadCompra: Prisma.Decimal,
  costoCompra: Prisma.Decimal,
): Prisma.Decimal {
  if (stockActual.lte(ZERO)) {
    return new Decimal(costoCompra.toFixed(4));
  }

  const nuevoStock = stockActual.add(cantidadCompra);
  if (nuevoStock.lte(ZERO)) {
    return new Decimal(costoCompra.toFixed(4));
  }

  const valorExistente = stockActual.mul(costoPromedioActual);
  const valorCompra = cantidadCompra.mul(costoCompra);
  const promedio = valorExistente.add(valorCompra).div(nuevoStock);

  return new Decimal(promedio.toDecimalPlaces(4, Decimal.ROUND_HALF_EVEN).toFixed(4));
}

export interface InsumoConteoSnapshot {
  insumoId: number;
  stockActual: Prisma.Decimal;
  costoPromedio: Prisma.Decimal;
}

export interface ConteoFisicoInputItem {
  insumoId: number;
  stockContado: Prisma.Decimal;
}

export interface AjusteConteoPlan {
  insumoId: number;
  delta: Prisma.Decimal;
  stockResultante: Prisma.Decimal;
  costoUnitario: Prisma.Decimal;
}

/**
 * Planifica los ajustes necesarios a partir de un conteo físico por lotes.
 */
export function planificarConteoFisico(
  actuales: InsumoConteoSnapshot[],
  conteo: ConteoFisicoInputItem[],
): AjusteConteoPlan[] {
  const mapActual = new Map<number, InsumoConteoSnapshot>();
  for (const item of actuales) {
    mapActual.set(item.insumoId, item);
  }

  const planes: AjusteConteoPlan[] = [];
  for (const c of conteo) {
    const snap = mapActual.get(c.insumoId);
    if (!snap) continue;
    const delta = new Decimal(c.stockContado.sub(snap.stockActual).toFixed(4));
    if (delta.eq(ZERO)) continue;
    planes.push({
      insumoId: c.insumoId,
      delta,
      stockResultante: new Decimal(c.stockContado.toFixed(4)),
      costoUnitario: snap.costoPromedio,
    });
  }
  return planes;
}

/**
 * Cantidad efectiva consumida = cantidadRequerida * (1 + mermaEsperadaPct / 100) * unidadesVendidas
 */
export function calcularConsumoEfectivoReceta(
  cantidadRequerida: Prisma.Decimal,
  mermaEsperadaPct: Prisma.Decimal,
  unidadesVendidas: number = 1,
): Prisma.Decimal {
  const factorMerma = ONE.add(mermaEsperadaPct.div(HUNDRED));
  const porUnidad = cantidadRequerida.mul(factorMerma);
  const total = porUnidad.mul(new Decimal(unidadesVendidas));
  return new Decimal(total.toDecimalPlaces(4, Decimal.ROUND_HALF_EVEN).toFixed(4));
}

export interface IngredienteCostInput {
  cantidadRequerida: Prisma.Decimal;
  mermaEsperadaPct: Prisma.Decimal;
  costoPromedio: Prisma.Decimal;
}

export interface ProductoFoodCostInput {
  precioVenta: Prisma.Decimal;
  ivaIncluido: boolean;
  ivaTasa: Prisma.Decimal;
  ingredientes: IngredienteCostInput[];
}

export interface ProductoFoodCostResult {
  costoReceta: Prisma.Decimal;
  precioSinIva: Prisma.Decimal;
  margenBruto: Prisma.Decimal;
  foodCostPct: Prisma.Decimal;
}

/**
 * Calcula costo teórico de la receta, precio sin IVA, margen bruto y % de food cost.
 */
export function calcularFoodCostProducto(input: ProductoFoodCostInput): ProductoFoodCostResult {
  let costoTotal = ZERO;
  for (const ing of input.ingredientes) {
    const cantEfectiva = calcularConsumoEfectivoReceta(
      ing.cantidadRequerida,
      ing.mermaEsperadaPct,
      1,
    );
    costoTotal = costoTotal.add(cantEfectiva.mul(ing.costoPromedio));
  }

  const costoReceta = new Decimal(
    costoTotal.toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN).toFixed(2),
  );

  const precioSinIvaRaw = input.ivaIncluido
    ? input.precioVenta.div(ONE.add(input.ivaTasa))
    : input.precioVenta;
  const precioSinIva = new Decimal(
    precioSinIvaRaw.toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN).toFixed(2),
  );

  const margenBruto = precioSinIva.sub(costoReceta);
  const foodCostPct = precioSinIva.gt(ZERO)
    ? new Decimal(
        costoTotal
          .div(precioSinIvaRaw)
          .mul(HUNDRED)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN)
          .toFixed(2),
      )
    : ZERO;

  return {
    costoReceta,
    precioSinIva,
    margenBruto,
    foodCostPct,
  };
}
