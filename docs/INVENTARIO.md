# Inventario, Recetas y Costo Promedio Ponderado (`InventarioModule`)

Documentación técnica del motor de inventario, escandallo de recetas y valuación por Costo Promedio Ponderado (`apps/api/src/modules/inventario`).

## 1. Modelo de Datos y Precisión Decimal
Todas las cantidades de inventario y costos unitarios emplean `Decimal(12, 4)` y los importes monetarios `Decimal(12, 2)`, viajando en la API como strings decimales exactos:
- **`insumos`:** `unidadMedida` (`KG`, `G`, `L`, `ML`, `PZA`, `PORCION`), `stockActual`, `stockMinimo`, `costoPromedio` (CPP).
- **`proveedores`, `compras` y `compra_detalles`:** Registro de facturas/remisiones de entrada de mercancía.
- **`movimientos_inventario` (Kardex Inmutable):** Libro mayor append-only (`COMPRA`, `CONSUMO_VENTA`, `MERMA`, `AJUSTE`, `REVERSA`). Los permisos `UPDATE` y `DELETE` están revocados para `app_user` a nivel PostgreSQL.
- **`recetas`:** Relación `1:N` entre `productos` e `insumos` con `cantidad` base y `mermaEsperadaPct` (`0` a `99.99%`).

## 2. Costo Promedio Ponderado (CPP)
Calculado por la función pura `calcularCostoPromedioPonderado` al registrar una compra:
- **Con stock previo positivo ($\text{stockActual} > 0$):**
  $$\text{CPP}_{\text{nuevo}} = \frac{(\text{stockActual} \times \text{CPP}_{\text{anterior}}) + (\text{cantidadCompra} \times \text{costoUnitarioCompra})}{\text{stockActual} + \text{cantidadCompra}}$$
- **Con stock previo cero o negativo ($\text{stockActual} \le 0$):**
  $$\text{CPP}_{\text{nuevo}} = \text{costoUnitarioCompra}$$
  Esto evita que un saldo negativo temporal distorsione el costo unitario de la nueva mercancía recibida.

## 3. Explosión de Recetas y Merma Esperada
Cada ingrediente de una receta consume:
$$\text{Cantidad Efectiva} = \text{cantidadBase} \times \left(1 + \frac{\text{mermaEsperadaPct}}{100}\right)$$
$$\text{Costo Ingrediente} = \text{Cantidad Efectiva} \times \text{CPP}_{\text{insumo}}$$

## 4. Descuento Automático en Cocina y Política de No Bloqueo
1. **Envío a Cocina (`OperacionesService.enviarCocina`):**
   - Dentro de la misma transacción `withTenant`, descuenta los insumos de los detalles nuevos no descontados (`insumosDescontados = false -> true`) y crea movimientos `CONSUMO_VENTA` con `referencia = 'ORDEN:<id>'`.
   - **Nunca bloquea una venta por falta de stock:** permite que `stockActual` baje de `stockMinimo` (o sea negativo si falta capturar una factura de compra) y emite el evento SSE `inventario.stock_bajo` post-commit.
2. **Cancelación de Orden (`OperacionesService.cancelarOrden`):**
   - Si el platillo estaba en `PENDIENTE` (aún no preparado): genera `REVERSA` positiva y restaura `stockActual`.
   - Si el platillo ya estaba en `PREPARANDO`, `LISTO` o `ENTREGADO`: genera `REVERSA` contable seguida de `MERMA` negativa con motivo `CANCELACION_COCINA`, reflejando el desperdicio real sin devolver el insumo al stock disponible.

## 5. Conteo Físico y Ajustes Auditados
- `POST /inventario/conteo-fisico` recibe `[{ insumoId, existenciaContada }]`.
- Calcula $\text{diferencia} = \text{existenciaContada} - \text{stockActual}$. Si $\text{diferencia} \ne 0$, inserta un movimiento `AJUSTE` con `referencia = 'CONTEO:<uuid>'`, actualiza `stockActual` y registra la acción en `audit_log`.
