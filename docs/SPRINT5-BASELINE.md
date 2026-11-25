# Línea Base — Sprint 5: Producción y Lanzamiento (`SPRINT5-BASELINE.md`)

**Rama:** `chore/sprint-5-produccion` (desde `feat/sprint-4-cfdi` `7135274`, cadena acumulada Sprints 0–4 + H; `main` intacta en `2d181f2`).
**Reportes previos verificados:** `SPRINT0-REPORT.md` a `SPRINT4-REPORT.md` y `docs/hardening/REPORTE.md` presentes; 23/23 suites unitarias y 6/6 E2E en verde.

## 1. Hallazgos de Reconocimiento
- **Contenedores (`Dockerfile`, `docker-compose.yml`, `next.config.ts`):** `Dockerfile` omite `packages/*/package.json`, corre como `root` y asume `.next/standalone` sin `output: 'standalone'` en `next.config.ts`. `docker-compose.yml` fija secretos en texto plano y omite `APP_DATABASE_URL` y variables Stripe.
- **CI (`.github/workflows/ci.yml`):** Usa `pnpm@9` frente a `12.3.4` en `package.json`, omite `APP_DB_PASSWORD` (>=24 chars) en `db-setup-app-role.ts`, y carece de CD staging/prod, Trivy, SAST/CodeQL, Gitleaks, `pnpm audit`, SBOM y chequeo de deriva Prisma.
- **Entorno (`env.validation.ts` y `main.ts`):** Zod solo valida Stripe; el resto (`DATABASE_URL`, `APP_DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, fiscal, observabilidad) carece de esquema Zod unificado por entorno (`development` | `staging` | `production`).
- **RLS y transacciones (`prisma.service.ts`):** `assertRlsEnforced()` bloquea arranque si `rolsuper || rolbypassrls`. `runAsTenant` usa `set_config('app.current_tenant_id', tenantId, true)` (`is_local = true`, seguro con PgBouncer en modo transacción).
- **SSE, Rate Limit y Cachés:** `RealtimeService` usa `Subject` en memoria; rate limit solo existe en autofactura (`SlidingWindowRateLimiter` en memoria) y bloqueo por intentos en Auth/PIN; `AuthGuard` (`tokenVersion`/`activo`) y `PermissionsGuard` (`rolesCache`) usan `Map` local con TTL de 30 s.
- **Host local:** Windows sin Docker CLI instalado; PostgreSQL 16 local activo en `:5433` con `pg_dump`/`pg_restore`/`psql` en `C:\Program Files\PostgreSQL\16\bin`.

## 2. Modelo de Amenazas Actualizado (STRIDE Resumido)

| Categoría | Amenaza principal en producción | Mitigación actual / Brecha a cerrar en Sprint 5 |
| :--- | :--- | :--- |
| **S — Spoofing** | Robo/reuso de sesión, suplantación de webhook Stripe o Print-Agent | Cookies `HttpOnly` + rotación refresh, firma Stripe, token SHA-256 de agente; endurecer cookies/TLS/secretos en prod (Pasos 1, 6). |
| **T — Tampering** | Alteración de `audit_log`, `cfdis`, aceptaciones legales o imágenes CI | `REVOKE UPDATE/DELETE` en tablas críticas; agregar firma/escaneo Trivy, Gitleaks y SBOM en cadena de suministro (Paso 2). |
| **R — Repudiation** | Negación de cobros, cortes, cancelaciones o cambios fiscales | `AuditService` append-only + `requestId` en CLS; centralizar logs estructurados, métricas y trazas Sentry sin PII (Paso 5). |
| **I — Info Disclosure** | Fuga cruzada entre tenants (pool PgBouncer / IDOR / SSE) o CSD en logs | `ENABLE + FORCE RLS` + `set_config(..., true)` + `log-redactor.ts`; probar no-fuga en pool reutilizado y respaldos cifrados (Pasos 3, 6). |
| **D — Denial of Service** | Abuso de endpoints públicos/auth, saturación de pool DB o caída de PAC | Límites de pool, backoff en `cfdi_jobs`, alertas p95/errores/`/health/ready` (Pasos 3, 5) y rate limit distribuido en Redis (Paso 4). |
| **E — Elevation of Priv.** | API conectada como superusuario o endpoint sin `@RequirePermissions` | Guardia `assertRlsEnforced()` falla cerrado y `PermissionsGuard` niega por defecto; automatizar deriva y meta-test RLS en cada PR (Paso 2). |
