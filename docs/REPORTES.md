# Reportes Operativos, Inventario y Food Cost

Documentación de las fórmulas financieras y de inventario en GastroManager MX (`apps/api/src/modules/reportes` y `apps/api/src/modules/inventario`). Todos los cálculos utilizan `Prisma.Decimal` con redondeo bancario (`ROUND_HALF_UP`).

## 1. Reportes Operativos de Ventas (`/reportes/resumen`)
- **Ventas Netas (Sin IVA):** Suma de subtotales base de órdenes pagadas (`estado = 'pagada'`) en el rango `[desde, hasta]`.
- **IVA Trasladado:** Suma de `impuestos` de las órdenes pagadas en el rango.
- **Ventas Brutas:** `Ventas Netas + IVA Trasladado - Descuentos`.
- **Ticket Promedio:** $\text{Ticket Promedio} = \frac{\text{Ventas Brutas}}{\text{Número de Órdenes Pagadas}}$.
- **Propinas por Mesero y Método de Pago:** Agregación de pagos confirmados y propinas registradas en el periodo.

## 2. Reportes de Inventario y Costos (`GET /inventario/reportes`)
Protegido por `@RequireFeature('reportesCostos')` (Planes `PRO` y `ENTERPRISE`) y `@RequirePermissions('reportes:read')`.

### 2.1 Valor del Inventario Actual
$$\text{Valor Total} = \sum_{i \in \text{Insumos Activos}} \max(0, \text{stockActual}_i) \times \text{costoPromedio}_i$$
- Si un insumo tiene stock negativo por ventas sin compra previa registrada, su aportación al valor patrimonial activo se acota a `0.00` para no distorsionar el activo circulante, reportándose por separado en alertas de stock bajo.

### 2.2 Insumos Bajo Stock Mínimo
- Filtra todo insumo activo donde $\text{stockActual} < \text{stockMinimo}$.
- Calcula el déficit exacto a reponer: $\text{Déficit} = \text{stockMinimo} - \text{stockActual}$.

### 2.3 Consumo Teórico en el Periodo (`CONSUMO_VENTA` + `REVERSA`)
- Agrega los movimientos del libro `movimientos_inventario` con `tipo IN ('CONSUMO_VENTA', 'REVERSA')` en `[desde, hasta]`:
  $$\text{Cantidad Consumida Neta} = \sum (-\text{cantidad}) \quad \text{y} \quad \text{Costo Consumo Teórico} = \sum (-\text{cantidad} \times \text{costoUnitario})$$
- Las reversas (`cantidad > 0`) restan automáticamente del consumo bruto.

### 2.4 Mermas por Motivo (`MERMA`)
- Agrupa movimientos con `tipo = 'MERMA'` por su motivo normalizado (`CADUCIDAD`, `PREPARACION`, `CANCELACION_COCINA`, etc.):
  $$\text{Costo Merma} = \sum |\text{cantidad}| \times \text{costoUnitario}$$

### 2.5 Food Cost Teórico y Real por Producto y Categoría
Para cada producto vendido en órdenes con `estado = 'pagada'` dentro de `[desde, hasta]`:
- **Ventas sin IVA del Producto:**
  - Si `ivaIncluido = true`: $\text{Venta Neta Línea} = \frac{\text{subtotal línea}}{1 + \text{tasaIva}}$.
  - Si `ivaIncluido = false`: $\text{Venta Neta Línea} = \text{subtotal línea}$.
- **Costo Teórico de Receta Unitario:**
  $$\text{Costo Receta} = \sum_{r \in \text{Receta}} \text{cantidadBase}_r \times \left(1 + \frac{\text{mermaEsperadaPct}_r}{100}\right) \times \text{costoPromedio}_r$$
- **Food Cost Teórico (%):**
  $$\text{Food Cost Teórico \%} = \frac{\text{Costo Teórico Total Vendido}}{\text{Ventas Netas sin IVA}} \times 100$$
- **Food Cost Real Global (%):**
  $$\text{Food Cost Real \%} = \frac{\text{Costo Consumo Teórico} + \text{Costo Mermas} + \text{Costo Faltantes Conteo}}{\text{Ventas Netas sin IVA}} \times 100$$

### 2.6 Varianza de Conteo Físico (`AJUSTE`)
- Agrega movimientos `tipo = 'AJUSTE'` originados por conteo físico (`referencia LIKE 'CONTEO:%'`):
  $$\text{Diferencia Neta Unidades} = \sum \text{cantidad}, \quad \text{Costo Varianza} = \sum (\text{cantidad} \times \text{costoUnitario})$$

## 3. Índices y Plan de Ejecución (`EXPLAIN`)
Las consultas de reportes de inventario y kardex utilizan índices compuestos creados en la migración `20261020140000_inventario_sprint2_paso5`:
- `idx_movimientos_tenant_insumo_created` en `movimientos_inventario (tenant_id, insumo_id, created_at DESC)`
- `idx_movimientos_tenant_tipo_created` en `movimientos_inventario (tenant_id, tipo, created_at DESC)`
- `idx_insumos_tenant_activo` en `insumos (tenant_id, activo)`
