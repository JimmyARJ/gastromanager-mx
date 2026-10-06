# Arquitectura de GastroManager MX

## Topología del Monorepo
El sistema utiliza Turborepo y pnpm para gestionar múltiples paquetes bajo un mismo repositorio:
- pps/api: Backend NestJS (Puerto 3001).
- pps/web: Frontend Next.js 14 App Router (Puerto 3000).

## Aislamiento Multi-Tenant (Row-Level Security)
El corazón de la seguridad radica en delegar el aislamiento al motor de PostgreSQL mediante **RLS (Row Level Security)**.
El backend **NUNCA** incluye WHERE tenant_id = ? en sus consultas.

### Flujo de un Request Seguro:
`mermaid
sequenceDiagram
    participant Cliente
    participant NestJS (AuthGuard)
    participant NestJS (CLS Middleware)
    participant Prisma
    participant PostgreSQL

    Cliente->>NestJS (AuthGuard): Petición HTTP + JWT
    NestJS (AuthGuard)->>NestJS (AuthGuard): Verifica Firma y Expiración
    NestJS (AuthGuard)->>NestJS (CLS Middleware): Inyecta tenantId en memoria (Request-Scoped)
    NestJS (CLS Middleware)->>Prisma: Prisma.runAsTenant(tenantId)
    Prisma->>PostgreSQL: BEGIN
    Prisma->>PostgreSQL: SELECT set_config('app.current_tenant_id', tenantId, true)
    Prisma->>PostgreSQL: Ejecuta Query (Ej. SELECT * FROM ordenes)
    PostgreSQL-->>Prisma: Solo retorna datos del tenantId
    Prisma->>PostgreSQL: COMMIT
    Prisma-->>Cliente: Respuesta Aislada
`

## Motor Monetario
- Se eliminó el uso de tipo flotante nativo. Todos los precios, impuestos (IVA/IEPS) y totales se calculan con el motor puro Prisma.Decimal (basado en decimal.js).
- Los Folios son atómicos por tenant a través de la tabla olio_counters con bloqueo pesimista.

## Idempotencia de Pagos
La API exige una cabecera Idempotency-Key generada por el frontend para todas las peticiones POST /pagos. Esto bloquea los cobros dobles originados por latencia o clics repetitivos.
