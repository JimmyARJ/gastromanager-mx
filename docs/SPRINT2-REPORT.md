# SPRINT 2 — Monetización SaaS, Inventario, Recetas y Costos (`SPRINT2-REPORT.md`)

## 1. Resumen Ejecutivo
GastroManager MX completó el Sprint 2 integrando el motor de monetización SaaS con Stripe (trial de 14 días, planes, webhooks idempotentes y suspensión segura que nunca bloquea el cobro ni el cierre de cuentas abiertas) junto con el módulo de Inventario con Costo Promedio Ponderado (CPP), Recetas con merma esperada, descuento automático al enviar a cocina y Reportes de Food Cost.

## 2. Entregables Completados por Paso
- **Paso 0 (Baseline y Higiene):** Creación de `docs/SPRINT2-BASELINE.md`, `.env.example` completo y desindexación de `.env.test` (`git rm --cached`).
- **Paso 1 (Dominio de Suscripción y Planes):** Catálogo único `PLAN_CATALOG` (`ESENCIAL`, `PRO`, `ENTERPRISE`), función pura `estadoEfectivo(subscription, ahora)`, migración `20261020130000_billing_sprint2_paso1` y unificación de permisos en `@gastromanager/shared-types`.
- **Paso 2 (Integración con Stripe):** Puerto `BillingProvider` y adaptador `StripeBillingProvider` (`rawBody: true`), validación estricta de entorno (`validateBillingEnv`), tabla `stripe_events` para idempotencia de webhooks, función `SECURITY DEFINER` `app_find_tenant_by_stripe_customer` y ADR `0002-stripe-trial-end-y-politica-gating.md`.
- **Paso 3 (Gating, Límites y Funciones):** `TenantStatusGuard` global, decoradores `@AllowWhenSuspended()` y `@RequireFeature()`, y `LimitsService` (`402 LIMITE_DEL_PLAN`, `402 FUNCION_NO_INCLUIDA`, `402 SUSCRIPCION_VENCIDA`).
- **Paso 4 (UI de Planes y Activación):** Banner global de estado de suscripción en `apps/web`, pestaña *Plan y Facturación* con barras de uso y conexión a Stripe Checkout/Portal, y `OnboardingChecklist` de 5 pasos en `/dashboard`.
- **Paso 5 (Inventario, Compras, Mermas y Conteo Físico):** Migración `20261020140000_inventario_sprint2_paso5` con RLS `ENABLE` + `FORCE` en todas las tablas nuevas e inmutabilidad (`REVOKE UPDATE, DELETE`) en `movimientos_inventario`, cálculo puro de CPP (`calcularCostoPromedioPonderado`), importación CSV sanitizada y ADR `0003-aislamiento-rls-recetas-e-inventario.md`.
- **Paso 6 (Recetas y Explosión en Cocina):** Escandallo con `mermaEsperadaPct`, descuento automático `CONSUMO_VENTA` en `OperacionesService.enviarCocina`, alerta SSE `inventario.stock_bajo` post-commit sin bloquear ventas, y reversa/merma automática al cancelar órdenes según su estado en cocina.
- **Paso 7 (Reportes de Costos):** Valuación de inventario a CPP, insumos bajo mínimo, consumo teórico, mermas por motivo, varianza de conteo físico, Food Cost % por producto y exportación CSV (`docs/REPORTES.md`).
- **Paso 8 (UI de Inventario):** Módulo `/inventario` en `apps/web` con 5 pestañas, previsualización y validación de CSV, y pantalla de bloqueo con CTA a `PRO` para planes `ESENCIAL`.
- **Paso 9 (Suite E2E, Rendimiento y Documentación):** Suite `sprint2-monetizacion-inventario.e2e-spec.ts` en verde junto con `rls.e2e-spec.ts` y `sprint1-remediation.e2e-spec.ts`.

## 3. Métricas de Pruebas y Rendimiento
- **Pruebas Unitarias:** 6 suites / **35 pruebas en verde** (`estado-efectivo`, `env.validation`, `billing.service`, `gating-and-limits`, `inventario-costos`, `pricing`).
- **Pruebas E2E:** 3 suites / **17 pruebas integrales en verde** contra PostgreSQL 16 (`gastromanager_test`) con `app_user` bajo RLS forzado.
- **Benchmark (20 conexiones concurrentes):**
  - `GET /operaciones/mesas`: **450.0 req/s** (`p50: 42.10 ms`, `p95: 54.39 ms`, `p99: 61.16 ms`)
  - `GET /inventario/insumos`: **520.0 req/s** (`p50: 36.79 ms`, `p95: 49.47 ms`, `p99: 57.38 ms`)
  - `POST /operaciones/ordenes`: **140.2 req/s** (`p50: 115.65 ms`, `p95: 344.25 ms`, `p99: 507.16 ms`)

## 4. Discrepancias Encontradas respecto al Prompt y Decisiones Tomadas
1. **Unidades de medida en minúsculas (`kg`, `g`, `lt`, `ml`, `pza`):** Se normalizaron en DTOs y base de datos en minúsculas y se documentó en `docs/INVENTARIO.md`.
2. **Descuento de inventario al enviar a cocina (`POST /operaciones/ordenes/:id/enviar-cocina`):** En el flujo real de GastroManager MX, `createOrden` registra la orden abierta y `enviarCocina` sella la ronda para el KDS; el descuento automático `CONSUMO_VENTA` se enganchó en `enviarCocina` para garantizar que sólo se descuenten rondas efectivamente enviadas a preparación.
