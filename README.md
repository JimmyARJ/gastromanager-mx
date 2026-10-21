# GastroManager MX

SaaS Multi-Tenant para operación de restaurantes en México: Comandero táctil (POS), Pantalla de Cocina (KDS en tiempo real), Turnos y Corte de Caja Ciego, Inventario con Costo Promedio Ponderado (CPP), Recetas con Food Cost y Facturación de Suscripciones con Stripe.

## Requisitos
- Node.js 20+
- pnpm 9+
- PostgreSQL 16 (Docker en puerto `5433`)
- Stripe CLI (opcional, para webhooks locales)

## Inicio Rápido (Desarrollo)
1. Configura tu archivo `.env` a partir de la plantilla:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Levanta PostgreSQL y aplica migraciones:
   ```powershell
   docker-compose up -d
   npx prisma migrate deploy
   npx prisma generate
   ```
3. Instala dependencias y levanta el monorepo (`apps/api` en `:3001` y `apps/web` en `:3000`):
   ```powershell
   pnpm install
   pnpm run dev
   ```

## Webhooks de Stripe en Local
Para reenviar eventos de Stripe hacia tu entorno local:
```powershell
stripe listen --forward-to localhost:3001/api/v1/billing/webhook
```
Consulta [`docs/STRIPE-SETUP.md`](docs/STRIPE-SETUP.md) para el detalle de variables `STRIPE_PRICE_*`.

## Pruebas, Linter y Verificación de Codificación
- **Typecheck y Linter:** `pnpm run lint`
- **Build de producción:** `pnpm run build`
- **Pruebas unitarias (dominio):** `pnpm --filter ./apps/api test`
- **Pruebas E2E (RLS, Operación, Monetización e Inventario):** `pnpm --filter ./apps/api run test:e2e -- --runInBand`
- **Verificación UTF-8 sin BOM:** `node scripts/check-bom.js`

## Documentación Técnica (`/docs`)
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Arquitectura multi-tenant y flujo RLS
- [`docs/SECURITY.md`](docs/SECURITY.md) — Modelo de amenazas, sesiones seguras e inmutabilidad SQL
- [`docs/RBAC.md`](docs/RBAC.md) — Matriz completa de roles y permisos
- [`docs/BILLING.md`](docs/BILLING.md) — Planes, máquina de estados, límites y suspensión segura
- [`docs/INVENTARIO.md`](docs/INVENTARIO.md) — Costo Promedio Ponderado (CPP), recetas, mermas y conteo físico
- [`docs/REPORTES.md`](docs/REPORTES.md) — Fórmulas de ventas, valuación de inventario y Food Cost
- [`docs/STRIPE-SETUP.md`](docs/STRIPE-SETUP.md) — Configuración paso a paso de Stripe
