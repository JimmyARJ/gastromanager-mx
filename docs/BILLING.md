# Facturación, Suscripciones y Gating Operativo (`BillingModule`)

Documentación técnica del motor de monetización SaaS de GastroManager MX (`apps/api/src/modules/billing` y `packages/shared-types/src/plans.ts`).

## 1. Catálogo Oficial de Planes (MXN / IVA Incluido)
| Plan | Mensual | Anual | Máx. Usuarios Activos | Máx. Mesas Activas | Inventario y Recetas | Reportes de Costos |
| --- | --- | --- | --- | --- | --- | --- |
| `ESENCIAL` | \$599 MXN | \$5,990 MXN | 5 | 10 | No | No |
| `PRO` | \$1,299 MXN | \$12,990 MXN | 20 | 40 | Sí | Sí |
| `ENTERPRISE` | Contacto Ventas | Contacto Ventas | 999 | 999 | Sí | Sí |

- Todo restaurante registrado (`POST /auth/register`) inicia en estado `TRIALING` durante **14 días** con las funciones del plan `PRO` activas para maximizar la adopción del inventario y recetas durante la evaluación.

## 2. Máquina de Estados y `estadoEfectivo(subscription, ahora)`
La función pura `estadoEfectivo` determina el estado operativo en tiempo real sin depender de un cron job:
- **`TRIALING`:** Mientras `ahora <= trialEndsAt`. Si `ahora > trialEndsAt` y no existe método de pago activo, transiciona automáticamente a `SUSPENDED`.
- **`ACTIVE`:** Suscripción al corriente en Stripe (`status = 'active'`).
- **`PAST_DUE`:** Cobro fallido (`invoice.payment_failed`), dentro de los **7 días de gracia** (`ahora <= graceUntil`). Muestra alerta en UI pero permite operar sin interrupción.
- **`SUSPENDED`:** Periodo de prueba vencido sin pago o periodo de gracia agotado (`ahora > graceUntil`).
- **`CANCELED`:** Suscripción cancelada al final del periodo (`ahora > currentPeriodEnd`).

```mermaid
stateDiagram-v2
    [*] --> TRIALING: POST /auth/register (14 días PRO)
    TRIALING --> ACTIVE: checkout.session.completed / invoice.paid
    TRIALING --> SUSPENDED: ahora > trialEndsAt (sin pago)
    ACTIVE --> PAST_DUE: invoice.payment_failed (+7 días gracia)
    PAST_DUE --> ACTIVE: invoice.paid
    PAST_DUE --> SUSPENDED: ahora > graceUntil
    SUSPENDED --> ACTIVE: invoice.paid / checkout.session.completed
    ACTIVE --> CANCELED: customer.subscription.deleted
```

## 3. Política de Suspensión Segura (`TenantStatusGuard` + `@AllowWhenSuspended`)
Un restaurante con comensales en salón **nunca debe quedar atrapado con cuentas abiertas sin cobrar**:
- En `SUSPENDED` o `CANCELED`:
  - **Permitido:** Todas las lecturas (`GET`), autenticación (`/auth/*`), facturación (`/billing/*`), cobro de órdenes abiertas (`POST /operaciones/pagos`), cierre de cuentas abiertas (`POST /operaciones/ordenes/:id/cerrar`) y cierre de turno (`POST /configuracion/turnos/:id/cerrar`).
  - **Bloqueado (`402 SUSCRIPCION_VENCIDA`):** Abrir nuevas órdenes, agregar ítems, abrir nuevo turno o modificar catálogo/inventario.

## 4. Límites de Recursos y Funciones por Plan
- **`LimitsService`:** Valida `maxUsuarios` y `maxMesas` antes de crear registros. Si `actual >= maximo`, lanza `402 PaymentRequiredException` con `code: 'LIMITE_DEL_PLAN'`. Un downgrade conserva los recursos existentes pero impide crear nuevos hasta bajar del tope o subir de plan.
- **`@RequireFeature('inventario' | 'reportesCostos')`:** Evaluado por `TenantStatusGuard`. Si el plan activo no incluye la función, responde `402 PaymentRequiredException` con `code: 'FUNCION_NO_INCLUIDA'`.

## 5. Webhooks Idempotentes y Seguridad Multi-Tenant
- `POST /billing/webhook` exige firma HMAC (`Stripe-Signature`) verificada contra `req.rawBody`.
- La tabla `stripe_events` garantiza idempotencia (`P2002` en duplicados responde `200 OK`).
- El `tenantId` se resuelve mediante la función `SECURITY DEFINER` `app_find_tenant_by_stripe_customer(p_customer_id)` y se valida contra `metadata.tenantId` antes de ejecutar `prisma.runAsTenant(tenantId, ...)`.
