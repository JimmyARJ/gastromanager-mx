# Guía de Configuración de Stripe (`STRIPE-SETUP.md`)

Paso a paso para configurar productos, precios y webhooks de Stripe en desarrollo local y producción para GastroManager MX.

## 1. Crear Productos y Precios en Stripe Dashboard (Modo Test)
1. Ingresa a [Stripe Dashboard (Test Mode)](https://dashboard.stripe.com/test/products).
2. Crea el producto **GastroManager Esencial**:
   - Precio recurrente mensual: `599.00 MXN` → copia el `price_...` en `STRIPE_PRICE_ESENCIAL_MENSUAL`.
   - Precio recurrente anual: `5990.00 MXN` → copia el `price_...` en `STRIPE_PRICE_ESENCIAL_ANUAL`.
3. Crea el producto **GastroManager Pro**:
   - Precio recurrente mensual: `1299.00 MXN` → copia el `price_...` en `STRIPE_PRICE_PRO_MENSUAL`.
   - Precio recurrente anual: `12990.00 MXN` → copia el `price_...` en `STRIPE_PRICE_PRO_ANUAL`.
4. Activa el **Customer Portal** en *Settings → Billing → Customer portal* para permitir cambio de método de pago y descarga de facturas.

## 2. Variables de Entorno Requeridas (`.env`)
Configura en tu archivo `.env` local (nunca lo subas a git):
```env
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
STRIPE_PRICE_ESENCIAL_MENSUAL="price_..."
STRIPE_PRICE_ESENCIAL_ANUAL="price_..."
STRIPE_PRICE_PRO_MENSUAL="price_..."
STRIPE_PRICE_PRO_ANUAL="price_..."
FRONTEND_URL="http://localhost:3000"
```

## 3. Escuchar Webhooks en Desarrollo Local con Stripe CLI
1. Instala [Stripe CLI](https://docs.stripe.com/stripe-cli) e inicia sesión:
   ```powershell
   stripe login
   ```
2. Redirige los eventos hacia el endpoint de webhooks de la API (`localhost:3001`):
   ```powershell
   stripe listen --forward-to localhost:3001/api/v1/billing/webhook
   ```
3. Copia el secreto `whsec_...` que imprime el comando en `STRIPE_WEBHOOK_SECRET` dentro de tu `.env` y reinicia la API.

## 4. Eventos Soportados por el Webhook
El endpoint `POST /api/v1/billing/webhook` procesa de forma idempotente (tabla `stripe_events`):
- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`
- `customer.subscription.trial_will_end`
