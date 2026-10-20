# SPRINT 2 — Línea Base y Plan (Monetización e Inventario)

## 1. Estado Inicial (`main`)
- Sprints 0, 1 y remediación 1.5 integrados en `main`; `build`, `lint`, `tsc --noEmit`, unit tests y E2E en verde.
- PostgreSQL con `ENABLE` + `FORCE ROW LEVEL SECURITY` en todas las tablas con `tenant_id` usando `app_current_tenant()`.

## 2. Hallazgos en el Esquema y Código Actual
- **Suscripción (`Subscription` y `Tenant`):**
  - Existen `Tenant` y `Subscription` (`plan`, `status`, `periodStart`, `periodEnd`, `monthlyPrice`).
  - Faltan en `Subscription`: `stripeCustomerId`, `stripeSubscriptionId`, `estado`, `intervalo`, `trialEndsAt`, `currentPeriodEnd`, `cancelAtPeriodEnd`, `graceUntil`.
  - Faltan la tabla `stripe_events` (idempotencia de webhooks) y la función SQL `SECURITY DEFINER` `app_find_tenant_by_stripe_customer(customer_id)`.
  - El SDK `stripe` no está instalado aún en `apps/api`.
- **Inventario (`Insumo`, `Receta`, `MovimientoInventario`):**
  - Existen modelos base con precisión `Decimal(10, 3)` y `costoUnitario Decimal(10, 2)`.
  - Faltan: precisión de 4 decimales (`Decimal(12, 4)`), `costoPromedio`, `activo`, `@@unique([tenantId, nombre])` en `Insumo`.
  - Faltan modelos `Proveedor`, `Compra` y `CompraDetalle` con RLS forzado.
  - Falta en `Receta` columna `tenant_id` (con RLS) y `merma_esperada_pct`.
  - Falta en `MovimientoInventario` revocar `UPDATE`/`DELETE` a `app_user` (libro append-only) y campos `costo_unitario`, `motivo`, `orden_id`, `compra_id`.

## 3. Plan de Ejecución
1. **Paso 1:** Catálogo de planes y permisos en `@gastromanager/shared-types`, `estadoEfectivo()` puro, `GET /billing/status`.
2. **Paso 2:** Puerto `BillingProvider` + `StripeBillingProvider`, `POST /billing/checkout`, `POST /billing/portal`, `POST /billing/webhook` idempotente con `rawBody`.
3. **Paso 3:** `TenantStatusGuard` (402 `SUSCRIPCION_VENCIDA`), `@AllowWhenSuspended`, `LimitsService` (402 `LIMITE_DEL_PLAN`) y `@RequireFeature` (402 `FUNCION_NO_INCLUIDA`).
4. **Paso 4:** UI de planes, facturación, banner de estado y `/onboarding/status`.
5. **Paso 5:** Insumos, proveedores, libro append-only de movimientos, compras con costo promedio ponderado, mermas y conteo físico.
6. **Paso 6:** Recetas y consumo automático en transacción al enviar a cocina + alerta SSE `inventario.stock_bajo`.
7. **Paso 7:** Reportes SQL de inventario, mermas, food cost % y exportación CSV.
8. **Paso 8:** UI de inventario, recetas en vivo e importación CSV idempotente.
9. **Paso 9:** E2E, prueba de rendimiento (`autocannon`) y documentación completa (`BILLING.md`, `INVENTARIO.md`, `STRIPE-SETUP.md`, `SPRINT2-REPORT.md`).
