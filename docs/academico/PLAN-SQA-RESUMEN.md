# Resumen Ejecutivo del Plan de Aseguramiento de Calidad (SQA) — IEEE 730

> **Fuente completa:** `docs/hardening/PLAN-SQA.md` (estructurado conforme a **IEEE Std 730-2014**) y evaluación de capacidad de procesos en `docs/hardening/CAPACIDAD.md` (**ISO/IEC 33000 / 33020**).

---

## 1. Actividades de Prevención (QA — Orientadas al Proceso)

| ID | Actividad de Prevención (QA) | Responsable | Frecuencia | Criterio de Aceptación | Evidencia en Repositorio |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **QA-01** | **Diseño previo mediante ADRs** antes de implementar épicas o decisiones arquitectónicas. | Arquitecto / Líder Técnico | Antes de cada épica o cambio estructural | 100% de decisiones arquitectónicas documentadas con alternativas y consecuencias. | `docs/adr/0001-*.md` a `docs/adr/0005-*.md` |
| **QA-02** | **Estándares de codificación segura y aritmética decimal** (`strict: true`, cero `any`, dinero solo `Decimal`/`ExactDecimal`, UTF-8 sin BOM). | Todos los Ingenieros | Continua (cada archivo editado) | `0` `any`, `0` archivos con BOM, `0` cálculos monetarios con `Number`. | `docs/AGENT-CONTEXT.md`, `packages/shared-types/src/pricing.ts`, `scripts/check-bom.js` |
| **QA-03** | **Revisión obligatoria de Pull Requests con checklist de seguridad** (RLS, permisos, auditoría, logs sin PII). | Revisor de Código | En cada Pull Request hacia `main` | 100% de PRs con checklist completo y `>= 1` aprobación. | `.github/pull_request_template.md`, `docs/hardening/CONTROLES.md` |
| **QA-04** | **Definición de Terminado (DoD) con TDD y matriz RBAC** (`@RequirePermissions` obligatorio). | Ingeniero Autor + SQA | Por cada historia de usuario / endpoint | 100% de endpoints autenticados con permiso declarado en `docs/RBAC.md`. | `docs/RBAC.md`, `packages/shared-types/src/permissions.ts` |
| **QA-05** | **Gobernanza preventiva de cadena de suministro** (`--frozen-lockfile` y actualización automatizada Dependabot). | DevSecOps / SQA | Semanal y en cada instalación | SLA de atención de vulnerabilidades: Críticas `<= 7 días`, Altas `<= 30 días`. | `pnpm-lock.yaml`, `.github/dependabot.yml` |

---

## 2. Actividades de Detección (QC — Orientadas al Producto)

| ID | Actividad de Detección (QC) | Responsable | Frecuencia | Criterio de Aceptación | Evidencia en Repositorio |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **QC-01** | **Análisis estático, Prettier y Ratchet de complejidad ciclomática** (`complexity <= 10`, `max-depth <= 4`, `max-lines-per-function <= 80`, `max-params <= 5`). | CI (`GitHub Actions`) / SQA | Cada commit y PR | `0` errores TS/ESLint, `0` archivos desformateados y sin rebasar techos del Ratchet. | `.github/workflows/ci.yml`, `scripts/quality-gate.js` |
| **QC-02** | **Pruebas unitarias, snapshots ESC/POS y Ratchet de cobertura crítica.** | CI (`GitHub Actions`) | Cada commit y PR | 100% tests en verde y `>= 80%` líneas en los 14 módulos críticos. | `docs/hardening/artifacts/quality-metrics-after.json` |
| **QC-03** | **Pruebas adversariales de seguridad, redactor de logs, escaneo de secretos y Meta-Test RLS.** | CI / Oficial de Seguridad | Cada commit y PR | 100% tablas con `tenant_id` con RLS forzado, `0` secretos en repo y `0` PII en logs. | `apps/api/test/rls.e2e-spec.ts`, `scripts/scan-secrets.js`, `log-redactor.spec.ts` |
| **QC-04** | **Revisión periódica de accesos y auditoría interna simulada con script reproducible.** | Líder SQA / Seguridad | Cierre de sprint y trimestral | `0` anomalías de privilegios en cuentas inactivas y muestreo de 8 controles verificado. | `scripts/access-review.ts`, `docs/hardening/evidencia.ps1`, `docs/hardening/AUDITORIA-INTERNA.md` |

---

## 3. Resumen de Capacidad de Procesos (ISO/IEC 33000 / 33020)
Conforme a la evaluación detallada en `docs/hardening/CAPACIDAD.md`, los 7 procesos clave del proyecto (Gestión de Requisitos/ADRs, Control de Cambios/CI, Pruebas Automatizadas, Gestión de Seguridad/RLS, Gestión de Dependencias, Despliegue/Continuidad y Auditoría/Evidencia) se encuentran hoy entre **Nivel 2 (Gestionado)** y **Nivel 3 (Establecido)**, con meta institucional de consolidar **Nivel 3** en los 7 procesos antes del lanzamiento comercial en producción y **Nivel 4 (Predecible)** en pruebas y seguridad durante el primer año de operación.
