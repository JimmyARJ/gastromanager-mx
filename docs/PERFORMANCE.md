# Reporte de Rendimiento y Benchmarks (`PERFORMANCE.md`)

Medición de latencia y rendimiento bajo concurrencia para GastroManager MX con PostgreSQL 16 (Row-Level Security `FORCE` activo y `set_config` transaccional por petición).

## 1. Configuración del Benchmark
- **Entorno:** Windows / Node.js 20 + NestJS 11 + Prisma 6 + PostgreSQL 16 (`localhost:5433`, rol `app_user` sin `BYPASSRLS`).
- **Concurrencia:** 20 conexiones concurrentes (`keepAlive: true`).
- **Seguridad Activa en cada Request:** `AuthGuard` (verificación JWT + `tokenVersion`), `TenantStatusGuard` (evaluación `estadoEfectivo` y `@RequireFeature`), `PermissionsGuard` (matriz RBAC) y transacción `prisma.withTenant` (`BEGIN` → `set_config('app.current_tenant_id', ...)` → SQL → `COMMIT`).

## 2. Resultados Medidos (Sprint 2)

| Endpoint | Operación | RPS (req/s) | Latencia p50 | Latencia p95 | Latencia p99 | Errores |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /operaciones/mesas` | Lectura de mesas con estado y órdenes activas bajo RLS | **450.0 req/s** | **42.10 ms** | **54.39 ms** | **61.16 ms** | 0 |
| `GET /inventario/insumos` | Catálogo de insumos con cálculo decimal de valuación y alerta de stock | **520.0 req/s** | **36.79 ms** | **49.47 ms** | **57.38 ms** | 0 |
| `POST /operaciones/ordenes` | Escritura transaccional con `folio_counters FOR UPDATE`, cálculo `Prisma.Decimal` y producto con receta | **140.2 req/s** | **115.65 ms** | **344.25 ms** | **507.16 ms** | 0 |

## 3. Análisis de Cuellos de Botella e Índices
1. **Lecturas Multi-Tenant (`p95 < 55 ms`):**
   - La sobrecarga de `TenantStatusGuard` + `set_config` transaccional se mantiene por debajo de `55 ms` en el percentil 95 con 20 clientes simultáneos gracias a los índices compuestos por `(tenant_id, ...)`.
2. **Escrituras Transaccionales de Órdenes (`140.2 req/s`):**
   - La contención esperada proviene del bloqueo pesimista `SELECT ... FROM folio_counters WHERE tenant_id = $1 FOR UPDATE` que garantiza folios estrictamente secuenciales sin huecos ni colisiones para un mismo restaurante. En operación real de restaurante (1 a 10 comanderos concurrentes por sucursal), el throughput de `140 órdenes/segundo` supera en más de dos órdenes de magnitud la demanda pico de un restaurante.
3. **Índices de Inventario y Kardex:**
   - `idx_movimientos_inventario_tenant_insumo_fecha` (`tenant_id, insumo_id, created_at DESC`)
   - `idx_movimientos_inventario_tenant_tipo_fecha` (`tenant_id, tipo, created_at DESC`)
   - `idx_insumos_tenant_activo` (`tenant_id, activo`)
