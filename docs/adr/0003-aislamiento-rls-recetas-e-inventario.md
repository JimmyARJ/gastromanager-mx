# ADR 0003: Aislamiento RLS en Recetas, Libro Inmutable de Movimientos y Precisión Decimal de Inventario

- **Estado**: Aceptado
- **Fecha**: 2026-10-20
- **Contexto**: Sprint 2 — Parte B (Inventario, Recetas y Costos)

## Contexto y Problema
1. La tabla `recetas` en el esquema original (`20260928135022_init`) era una tabla pivote `(producto_id, insumo_id)` sin columna `tenant_id` ni política RLS propia.
2. El libro de movimientos de inventario (`movimientos_inventario`) es el respaldo contable del stock y costo de insumos; permitir `UPDATE` o `DELETE` desde el rol de aplicación abriría la puerta a alteraciones silenciosas de kardex.
3. Las cantidades de insumos (`kg`, `lt`, `g`, `ml`, `pza`) y costos unitarios requieren precisión de 4 decimales (`Decimal(12,4)`) para evitar errores de redondeo acumulados al convertir recetas o calcular el costo promedio ponderado (CPP).

## Decisiones
1. **`tenant_id` explícito + RLS Forzado en `recetas`, `proveedores`, `compras` y `compras_detalle`**:
   - Se añade `tenant_id UUID NOT NULL` a `recetas` (rellenando desde `productos.tenant_id` para cualquier fila previa) y se habilita `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` con política `tenant_isolation_recetas` basada en `current_setting('app.current_tenant_id', true)::uuid`.
   - De igual forma, las nuevas tablas `proveedores`, `compras` y `compras_detalle` nacen con `tenant_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY` y sus políticas de aislamiento, cumpliendo el meta-test de RLS.
2. **Kardex Append-Only (`movimientos_inventario`)**:
   - Se ejecuta `REVOKE UPDATE, DELETE ON "movimientos_inventario" FROM app_user;`.
   - Cualquier corrección de inventario se registra como un nuevo movimiento (`AJUSTE` o `REVERSA`) actualizando atómicamente `stock_actual = stock_actual + delta` en SQL dentro de la misma transacción.
3. **Precisión Decimal y No Bloqueo de Ventas**:
   - Cantidades y costos unitarios/promedio en `insumos`, `recetas`, `compras_detalle` y `movimientos_inventario` usan `DECIMAL(12,4)`. Totales monetarios de compras usan `DECIMAL(12,2)`.
   - El descuento automático al enviar a cocina (`CONSUMO_VENTA`) permite que `stock_actual` baje de cero sin bloquear la operación del restaurante, emitiendo evento SSE `inventario.stock_bajo` post-commit cuando `stock_actual <= stock_minimo`.
