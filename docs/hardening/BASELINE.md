# Línea Base de Seguridad y Calidad — Sprint H (Reconocimiento)

> **Nota de alcance:** Este documento registra el diagnóstico técnico inicial. Ningún resultado implica certificación SOC 2 ni ISO/IEC 27001; documenta controles implementados con evidencia y brechas pendientes de cierre y auditoría externa.

## 1. Estado del Repositorio y Reportes Previos
- Reportes verificados en `docs/`: `SPRINT0-REPORT.md`, `SPRINT1-REPORT.md`, `SPRINT2-REPORT.md` y `SPRINT3-REPORT.md`.
- Migraciones Prisma (`16` aplicadas), compilación TypeScript estricta, tests unitarios (`62/62`) y E2E (`11/11`) en verde.

## 2. Controles Existentes con Evidencia Verificable
1. **Aislamiento Multi-Tenant RLS (`prisma/schema.prisma`, `apps/api/test/rls.e2e-spec.ts`):**
   - Todas las tablas con `tenant_id` tienen `ENABLE` y `FORCE ROW LEVEL SECURITY` con política `tenant_isolation_policy`.
   - `PrismaService.onModuleInit()` y `rls.e2e-spec.ts` verifican que `app_user` opere con `rolsuper = false` y `rolbypassrls = false`.
2. **Autenticación, Sesiones y Fuerza Bruta (`apps/api/src/modules/auth/*`):**
   - Cookies `access_token` (15 m) y `refresh_token` (12 h) con `httpOnly: true`, `sameSite: 'lax'` y `secure` en producción.
   - Rotación de `refresh_token` por familia (`hashToken` con `bcrypt`); el reuso de un token rotado revoca toda la familia y audita `BRECHA_DETECTADA`.
   - Revocación inmediata de sesiones mediante `Personal.tokenVersion` verificada en `AuthGuard`.
   - Bloqueo temporal (`bloqueadoHasta` por 15 min) al quinto intento fallido de PIN y comparación con hash señuelo constante.
3. **Autorización Default-Deny y Gating (`PermissionsGuard`, `TenantStatusGuard`, `docs/RBAC.md`):**
   - Todo endpoint no público sin `@RequirePermissions()` responde `403 ENDPOINT_SIN_PERMISOS`.
   - `TenantStatusGuard` restringe tenants `SUSPENDED` permitiendo solo cobros/cierres marcados con `@AllowWhenSuspended()`.
4. **Cabeceras HTTP, CORS, CSRF y Entorno (`apps/api/src/main.ts`, `env.validation.ts`):**
   - `ValidationPipe` global con `whitelist: true` y `forbidNonWhitelisted: true`.
   - Cabeceras `X-DNS-Prefetch-Control: off`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff` y `CsrfMiddleware` por `Origin`.
   - Validación en arranque de `JWT_SECRET` (>= 64 chars en prod) y bloqueo de llaves `sk_live_` en entornos no productivos.
5. **Inmutabilidad de Bitácoras (`AuditService`, `docs/SECURITY.md`):**
   - `audit_log` y `movimientos_inventario` tienen `REVOKE UPDATE, DELETE FROM app_user` en PostgreSQL.

## 3. Controles Ausentes y Hallazgos Abiertos (Brechas a Cerrar en Sprint H)
1. **Sesiones Concurrentes y Revisión de Accesos:**
   - No existe límite de sesiones concurrentes activas para roles administrativos (`admin`, `gerente`) ni script automatizado de revisión periódica de privilegios por tenant.
2. **Redacción Automática de PII y Secretos en Logs (`global-exception.filter.ts`):**
   - Los logs estructurados en `GlobalExceptionFilter` serializan `url` y `message` sin un filtro redactor que enmascare posibles tokens, PINs, tarjetas (PAN) o RFC completos antes de escribir en salida estándar.
3. **CI, Análisis Estático y Gobernanza de Calidad (`.github/workflows/ci.yml`):**
   - `ci.yml` tiene `pnpm typecheck || true`; carece de reglas ESLint de complejidad ciclomática (`complexity`, `max-depth`, `max-lines-per-function`, `max-params`), verificación de formato (`prettier --check`), compuerta ratchet de cobertura (>= 80% en dominios críticos), `gitleaks` y configuración de Dependabot.
4. **Auditoría de Dependencias (`pnpm audit`):**
   - `pnpm audit` reporta `43` vulnerabilidades en el árbol de `1,038` paquetes (`6` críticas, `16` altas, `16` moderadas, `5` bajas), concentradas en dependencias transitivas (`multer`, `deepmerge-ts`, `lodash` vía `@nestjs/cli`).
5. **Marco Legal y Aceptación Versionada:**
   - Ausencia de borradores legales mexicanos (`docs/legal/`) y de tablas/endpoints que obliguen a aceptar versiones vigentes de Términos y Condiciones y Aviso de Privacidad al registrar o iniciar sesión.
