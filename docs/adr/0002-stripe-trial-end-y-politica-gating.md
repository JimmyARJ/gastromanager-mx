# ADR 0002: Integración con Stripe (`trial_end`), Webhook Idempotente y Política de Gating

- **Estado:** Aceptado e Implementado
- **Fecha:** 2026-10-20
- **Contexto:** Sprint 2 (Pasos 2 y 3) — Monetización del SaaS sin interrumpir la operación de un restaurante en servicio.

## Decisiones

### 1. Regla de `trial_end` en Stripe Checkout Session
La API de Stripe (`checkout.sessions.create` con `mode: 'subscription'`) exige que `subscription_data.trial_end` esté al menos **48 horas en el futuro** respecto al momento de creación de la sesión.
- Si el restaurante está en `TRIALING` y a su `trialEndsAt` le restan **más de 48 horas**, se envía `subscription_data.trial_end = Math.floor(trialEndsAt.getTime() / 1000)` para que el primer cargo ocurra exactamente al finalizar su prueba gratuita.
- Si a `trialEndsAt` le restan **48 horas o menos** (o ya venció), se omite `trial_end` para que Stripe no rechace la sesión y la suscripción inicie de inmediato.

### 2. Idempotencia de Webhooks y Resolución de Tenant sin Sesión
Los webhooks de Stripe (`POST /billing/webhook`) llegan sin JWT ni contexto de restaurante:
- **Tabla `stripe_events`:** Almacena `id` (ID único del evento de Stripe `evt_...`), `tipo` y `procesado_en`. No lleva RLS por restaurante porque debe deduplicar eventos globales (incluyendo eventos cuyo cliente aún no se resuelve o es inválido); el rol `app_user` solo tiene `GRANT SELECT, INSERT ON TABLE stripe_events` (sin `UPDATE` ni `DELETE`).
- **Función `SECURITY DEFINER`:** `app_find_tenant_by_stripe_customer(p_customer_id text)` con `SET search_path = public` resuelve el `tenant_id` a partir de `subscriptions.stripe_customer_id` y se valida contra `metadata.tenantId` antes de ejecutar la actualización dentro de `prisma.runAsTenant(tenantId, ...)`.
- **Sincronización Fuera de Orden:** Ante cualquier evento de suscripción o factura, se consulta el estado actual de la suscripción en el proveedor (`BillingProvider.retrieveSubscription`) y se sincroniza desde esa fuente de verdad, evitando regresiones por eventos desordenados.

### 3. Política de `TenantStatusGuard` (Modo Restringido Seguro)
Un restaurante en pleno servicio nunca debe quedar atrapado con cuentas abiertas sin poder cobrarlas ni cerrar caja:
- **`TRIALING`, `ACTIVE` y `PAST_DUE` (dentro de los 7 días de gracia):** Acceso completo a todas las funciones incluidas en su plan.
- **`SUSPENDED` y `CANCELED`:** Modo restringido:
  - **Permitido (`@AllowWhenSuspended` o `GET`):** Iniciar/refrescar sesión, consultar cualquier pantalla (`GET`), exportar CSV de ventas e inventario, cobrar órdenes que ya estaban abiertas (`POST /operaciones/pagos`, `POST /operaciones/ordenes/:id/cerrar`), cerrar el turno activo (`POST /configuracion/turnos/:id/cerrar`), mantener el stream SSE (`GET /realtime/stream`) y administrar facturación (`/billing/*`).
  - **Bloqueado (`402 SUSCRIPCION_VENCIDA`):** Crear órdenes nuevas, agregar/enviar platillos a cocina, abrir nuevos turnos y crear/editar catálogo, personal o inventario.
