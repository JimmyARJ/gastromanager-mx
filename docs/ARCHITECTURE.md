# Arquitectura de GastroManager MX

## Topología del Monorepo
El sistema utiliza Turborepo y pnpm para gestionar múltiples paquetes bajo un mismo repositorio:
- `apps/api`: Backend NestJS + Prisma + PostgreSQL 16 (Puerto 3001).
- `apps/web`: Frontend Next.js 14 App Router + Tailwind v4 + PWA Offline con Service Worker e IndexedDB (Puerto 3000).
- `apps/print-agent`: Servicio local de impresión térmica ESC/POS para Windows (TCP 9100 y USB Spooler) con cola persistente en disco y emparejamiento seguro.
- `packages/shared-types`: Contratos de dominio compartidos (`PERMISSIONS`, `ROLES_BASE`, `PLAN_CATALOG`, `estadoEfectivo`) y motor puro de precios decimal (`ExactDecimal`, `calcularOrdenCompartida`, `verificarPrecioOfflineReproducible`).
- `packages/print`: Renderer ESC/POS puro sin I/O (codificación CP858, plantillas de comanda por estación, ticket con reserva QR CFDI 4.0, corte Z, página de prueba y apertura de cajón).

## Aislamiento Multi-Tenant (Row-Level Security)
El corazón de la seguridad radica en delegar el aislamiento al motor de PostgreSQL mediante **RLS (Row-Level Security)** con `ENABLE` y `FORCE ROW LEVEL SECURITY` en cada tabla con `tenant_id`.
La aplicación se conecta exclusivamente con el rol `app_user` (`rolsuper = false`, `rolbypassrls = false`), verificado al arranque por `PrismaService.onModuleInit()`.

```mermaid
sequenceDiagram
    participant Cliente
    participant Guards as AuthGuard + TenantStatusGuard + PermissionsGuard
    participant Service as Servicio de Dominio
    participant Prisma as PrismaService (withTenant)
    participant PG as PostgreSQL (RLS Forzado)

    Cliente->>Guards: Petición HTTP + Cookie HttpOnly (access_token)
    Guards->>Guards: Verifica JWT, tokenVersion, Estado de Suscripción y Permiso RBAC
    Guards->>Service: Autoriza ejecución e inyecta tenantId en CLS
    Service->>Prisma: prisma.withTenant(tx => ...)
    Prisma->>PG: BEGIN + SELECT set_config('app.current_tenant_id', tenantId, true)
    Prisma->>PG: Ejecuta SQL (filtrado nativamente por política RLS)
    PG-->>Prisma: Retorna únicamente filas del tenantId activo
    Prisma->>PG: COMMIT
    Service-->>Cliente: Respuesta JSON (Dinero y Cantidades como String Decimal)
```

## Módulos Principales (`apps/api/src/modules`)
1. **`auth`:** Registro atómico de tenant (con trial de 14 días en plan `PRO`), login por contraseña y PIN (`pinAcceso`), rotación de refresh tokens en cookies `httpOnly` con detección de reuso por familia.
2. **`billing`:** Integración con Stripe mediante puerto `BillingProvider` (`StripeBillingProvider`), Checkout, Customer Portal, webhooks firmados e idempotentes (`stripe_events`), `LimitsService` y `TenantStatusGuard` (`@AllowWhenSuspended`, `@RequireFeature`).
3. **`catalogo` y `configuracion`:** Categorías, productos (con bitácora histórica de cambios de precio `producto_precio_historial` y `catalogoVersion`), modificadores, zonas, mesas, personal y turnos/cortes de caja ciegos.
4. **`operaciones` y `cocina`:** Comandero táctil, KDS en tiempo real (SSE post-commit), cobros idempotentes (`Idempotency-Key`), cuenta dividida, propinas, descuentos con PIN de supervisor y sincronización resiliente de mutaciones offline (`offline_mutaciones`, bandeja `REQUIERE_REVISION`).
5. **`inventario`:** Insumos, proveedores, compras con Costo Promedio Ponderado (`CPP`), recetas con merma esperada, descuento automático al enviar a cocina (`CONSUMO_VENTA`), reversas/mermas en cancelación, conteo físico y reportes de Food Cost.
6. **`impresion`:** Gestión de impresoras térmicas (cocina, barra, caja), ruteo por categoría de producto, cola transaccional idempotente (`print_jobs`), reimpresiones auditadas y protocolo de emparejamiento/polling para `apps/print-agent` (`print_agents`).
7. **`audit`:** Bitácora inmutable append-only (`audit_log`).
