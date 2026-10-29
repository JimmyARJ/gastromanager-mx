# GastroManager MX — Agent Context & Reglas de Trabajo

## 1. Descripción del Proyecto
GastroManager MX es una plataforma SaaS multi-tenant para restaurantes en México (taquerías, cafeterías, restaurantes casuales). Construido como monorepo Turbo (`apps/api` con NestJS + Prisma + PostgreSQL 16, `apps/web` con Next.js 14 App Router + Tailwind CSS v4, `packages/shared-types`).

## 2. Estado de Sprints Previos
- **Sprint 0 (Fundación Production-Ready):** Aislamiento multi-tenant por Row-Level Security (RLS) en PostgreSQL (`app.current_tenant_id`), contadores atómicos de folios (`folio_counters`), idempotencia en pagos y mitigación de fuerza bruta en PIN.
- **Sprint 1 (Operación Completa):** Autenticación con cookies HTTP-Only y rotación de Refresh Tokens, RBAC con PIN de supervisor para cancelaciones y descuentos, Turnos y Caja Ciega (Corte X/Z), Comandero Touch-First, KDS con rondas y bus SSE por tenant, y vista de ticket imprimible (`ticket.tsx`).
- **Sprint 2 (Monetización SaaS, Inventario y Recetas):** Suscripciones con Stripe (`ESENCIAL`, `PRO`, `ENTERPRISE`), `TenantStatusGuard` y `LimitsService`, Inventario con Costo Promedio Ponderado (CPP), Recetas con merma esperada y explosión automática al enviar a cocina, y Reportes de Food Cost.

## 3. Entorno y Hardware Objetivo (Sprint 3)
- **Sistema Operativo de Desarrollo y PC de Caja:** Windows (PowerShell).
- **Equipo de Caja en Restaurante:** PC con Windows encendida durante la operación del turno.
- **Impresoras de Prueba:** Simulador TCP ESC/POS (puerto 9100) y pruebas automatizadas de socket/spooler.

## 4. Arquitectura de Seguridad y Base de Datos
- **PostgreSQL RLS:** Toda tabla con `tenant_id` DEBE tener `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY` con política `tenant_isolation_policy`.
- **Funciones de Autenticación/Lookup Pre-Tenant:** Cuando el tenant aún no se conoce (ej. login, webhooks Stripe, autenticación de agente de impresión), se emplean funciones `SECURITY DEFINER` con `SET search_path = public` y permisos restringidos a `app_user`.
- **RBAC:** Permisos granulares centralizados en `@gastromanager/shared-types`, validados con `@RequirePermissions(...)` y documentados en `docs/RBAC.md`. Acciones sensibles quedan registradas en `AuditService`.

## 5. Exactitud Financiera
- Prohibido usar `Number` o aritmética de punto flotante para cálculos monetarios o de existencias críticas. Todo cálculo financiero usa `Decimal` (`decimal.js` / `Prisma.Decimal`) con redondeo `ROUND_HALF_UP` a 2 decimales.

## 6. Reglas de Trabajo Obligatorias
1. **Leer antes de escribir:** Abrir cada archivo completo y buscar sus usos antes de modificarlo. Si el código existente difiere del prompt, el código manda y la discrepancia se anota en el reporte del sprint.
2. **Test primero y TypeScript estricto:** Pruebas unitarias primero en lógica de negocio pura. Prohibido `any`, `@ts-ignore` o `as unknown as`. Dinero exclusivamente con `Decimal`.
3. **Migraciones e integridad RLS:** Solo migraciones nuevas; nunca editar migraciones ya aplicadas. Toda tabla con `tenant_id` lleva `ENABLE` + `FORCE RLS` y el meta-test `rls.e2e-spec.ts` debe permanecer en verde.
4. **Seguridad de Endpoints:** Todo endpoint nuevo debe llevar `@RequirePermissions`, reflejarse en `docs/RBAC.md` y registrar acciones críticas en `AuditService`.
5. **Disciplina Git:** Trabajar en la rama `feat/sprint-3-impresion-offline`, mensajes Conventional Commits, `typecheck + lint + tests` en verde antes de cada commit, sin `--no-verify` ni `force push`, sin merge a `main`.
6. **Codificación y Secretos:** Secretos fuera del repositorio. Archivos siempre en **UTF-8 SIN BOM** (no usar `>`, `>>`, `Out-File`, `Set-Content` ni `Add-Content` de PowerShell 5.1; usar herramientas nativas de archivo o `[System.IO.File]::WriteAllText` con `UTF8Encoding($false)` y verificar con `node scripts/check-bom.js`).
7. **Dependencias y Terceros:** Verificar versión instalada y documentación antes de integrar librerías; registrar versiones en el reporte final.
8. **Decisiones de Diseño:** Cualquier decisión abierta o de arquitectura se documenta en `docs/adr/NNNN-titulo.md`.
