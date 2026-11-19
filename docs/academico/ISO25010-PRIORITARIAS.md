# Características Prioritarias de Calidad — ISO/IEC 25010

> **Referencia completa:** Este documento sintetiza las **4 características prioritarias** seleccionadas de la evaluación integral de las 8 características documentada en `docs/hardening/ISO25010.md` (evaluadas bajo la estructura de ISO/IEC 25010:2011 usada en la asignatura UNE IL370, anotando su equivalencia con ISO/IEC 25010:2023).

---

## 1. Justificación de Negocio y Evidencia por Característica Prioritaria

| Prioridad | Característica ISO/IEC 25010 | Justificación para el Negocio de Restaurantes | Evidencia Verificable en el Repositorio |
| :---: | :--- | :--- | :--- |
| **1** | **Seguridad** (*Security*) | Un restaurante maneja efectivo diario, recetas con costo confidencial, datos fiscales (`RFC`) y turnos rotativos en terminales compartidas. Una fuga entre restaurantes (tenants) o un descuento no autorizado compromete la viabilidad financiera y legal del cliente. | - `apps/api/test/rls.e2e-spec.ts`: verifica `ENABLE` + `FORCE ROW LEVEL SECURITY` en 100% de tablas con `tenant_id` y `rolbypassrls = false` para `app_user`.<br>- `apps/api/src/modules/auth/auth-and-rls.spec.ts`: bloqueo tras 5 PIN fallidos, revocación por `tokenVersion`, detección de reuso de `refresh_token` y límite de 3 sesiones concurrentes admin.<br>- `apps/api/src/common/utils/log-redactor.spec.ts`: 0 fugas de PII, JWT, RFC o tarjetas en logs.<br>- `apps/api/test/legal-and-hardening.e2e-spec.ts`: inmutabilidad (`REVOKE UPDATE, DELETE`) en `aceptaciones_legales` y `audit_log`. |
| **2** | **Fiabilidad** (*Reliability*) | En horas pico de servicio, una caída de internet o reinicio de la PC de caja no debe detener la toma de órdenes ni el cobro en efectivo, ni duplicar comandas en cocina (merma directa de alimentos). | - `apps/api/test/sprint3-impresion-offline.e2e-spec.ts`: sincronización transaccional de **200 mutaciones offline** sin pérdidas ni duplicados.<br>- `apps/print-agent/src/print-agent.spec.ts`: recuperación automática desde disco ante caída de red TCP o reinicio a mitad de trabajo (`IN_PROGRESS`).<br>- Llaves de idempotencia únicas en `pagos`, `print_jobs` y `offline_mutaciones`. |
| **3** | **Adecuación Funcional** (*Functional Suitability*) | Los tickets en México incluyen IVA 16%, cuentas divididas, propinas, descuentos y recetas en gramos/mililitros con Costo Promedio Ponderado (`CPP`). Los errores de punto flotante (`Number`) descuadran el Corte Z y afectan la contabilidad fiscal. | - `packages/shared-types/src/pricing.ts` y `apps/api/src/modules/operaciones/domain/pricing.spec.ts` (`100%` cobertura de líneas).<br>- `apps/api/src/modules/inventario/domain/inventario-costos.spec.ts` (`97.67%` líneas).<br>- `packages/print/src/renderer.spec.ts` (10/10 tests + 6 snapshots ESC/POS deterministas en 58 mm y 80 mm). |
| **4** | **Mantenibilidad** (*Maintainability*) | Como SaaS multi-tenant en evolución continua (CFDI 4.0, nuevos módulos), el código debe permitir cambios seguros sin degradar la arquitectura ni introducir regresiones silenciosas. | - Monorepo modular con paquetes puros sin I/O (`@gastromanager/shared-types`, `@gastromanager/print`).<br>- `scripts/quality-gate.js` + `.github/workflows/ci.yml`: verifica Prettier (`0` archivos sin formato), ESLint (`0` errores, `0` `any`), Ratchet de complejidad ciclomática y cobertura crítica `>= 80%`. |

---

## 2. Cuadro de KPIs Medibles y Estado Actual

| Característica Prioritaria | KPI Medible | Comando / Evidencia de Verificación | Resultado Medido (2026-11-19) | Meta |
| :--- | :--- | :--- | :---: | :---: |
| **Seguridad** | `%` de tablas con `tenant_id` protegidas con `ENABLE` + `FORCE RLS` + fugas de PII en logs | `docs/hardening/evidencia.ps1` (`rls.e2e-spec.ts` + `log-redactor.spec.ts`) | **100%** RLS forzado y **0** fugas PII | **100%** / **0** |
| **Fiabilidad** | `%` de mutaciones sincronizadas exactamente una vez en prueba de ráfaga offline (200 ops) y recuperación del agente de impresión | `sprint3-impresion-offline.e2e-spec.ts` + `print-agent.spec.ts` | **100%** (200/200, 0 duplicadas) | **100%** |
| **Adecuación Funcional** | Cobertura de líneas en los **14 módulos críticos** (precios, auth, RLS, auditoría, billing, inventario, ruteo, redactor, legal) | `pnpm quality:gate` -> `docs/hardening/artifacts/quality-metrics-after.json` | **86.79% – 100%** en los 14 módulos (global `66.93%`) | **>= 80%** por módulo |
| **Mantenibilidad** | Errores de compilación estricta (`tsc`), errores de ESLint (`no-explicit-any`) y cumplimiento del Ratchet de complejidad | `pnpm lint` + `pnpm quality:gate` | **0** errores TS, **0** errores ESLint, **0** archivos sin formato | **0** errores |
