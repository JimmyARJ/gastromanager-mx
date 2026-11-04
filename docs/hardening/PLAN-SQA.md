# Plan de Aseguramiento de la Calidad del Software (SQA) — Estándar IEEE 730

> **Marco de referencia:** Este Plan SQA sigue la estructura del estándar **IEEE Std 730-2014 (*IEEE Standard for Software Quality Assurance Processes*)** y los requisitos del curso *"Bloque I — Introducción al desarrollo de proyectos con calidad"* (UNE, IL370), diferenciando explícitamente entre actividades de **Prevención (QA — Quality Assurance, orientadas al proceso)** y actividades de **Detección (QC — Quality Control, orientadas al producto)**.

---

## 1. Propósito, Alcance y Organización

- **Propósito:** Asegurar de manera sistemática y verificable que el código, esquema de base de datos y artefactos documentales de **GastroManager MX** cumplan con los atributos prioritarios definidos en `docs/hardening/ISO25010.md` (*Seguridad, Fiabilidad, Adecuación Funcional y Mantenibilidad*).
- **Alcance:** Aplica a los 5 paquetes del monorepo (`apps/api`, `apps/web`, `apps/print-agent`, `packages/shared-types`, `packages/print`), a las migraciones SQL (`prisma/migrations`) y al pipeline de integración continua (`.github/workflows/ci.yml`).
- **Roles y Responsabilidades:**
  - **Líder de Aseguramiento de Calidad y Seguridad (SQA / SecLead):** Supervisa las compuertas del CI, ejecuta auditorías internas (`AUDITORIA-INTERNA.md`) y mantiene los techos del *Ratchet* (`scripts/quality-gate.js`).
  - **Arquitecto / Líder Técnico:** Aprueba ADRs, cambios en `prisma/schema.prisma` y políticas RLS.
  - **Ingenieros de Software:** Ejecutan TDD en lógica de dominio y completan el checklist de Pull Request antes de solicitar revisión.
  - **Dueño del Producto / Representante Legal:** Aprueba y firma riesgos aceptados (`RIESGOS.md`) y versiones de documentos legales (`docs/legal/*`).

---

## 2. Matriz de Actividades de Prevención (QA — Mínimo 5 Actividades)

Las actividades de **QA (Prevención)** actúan **antes y durante** la construcción del software para evitar que se introduzcan defectos arquitectónicos, financieros o de seguridad.

| ID | Actividad de Prevención (QA) | Responsable | Frecuencia | Criterio de Aceptación (Umbral) | Evidencia Verificable en el Repositorio |
|---|---|---|---|---|---|
| **QA-01** | **Diseño Previo mediante Architecture Decision Records (ADRs):** Documentar contexto, alternativas evaluadas, decisión y consecuencias antes de implementar cambios arquitectónicos (pagos, RLS, impresión, offline). | Arquitecto / Líder Técnico | Antes de iniciar cada épica o decisión no trivial de diseño | 100% de las decisiones estructurales cuentan con su ADR numerado y versionado antes de fusionar el código. | `docs/adr/0001-remediacion-sprint-1-5.md` a `docs/adr/0005-alcance-y-sincronizacion-offline.md` |
| **QA-02** | **Estándares de Codificación Segura y Exactitud Financiera:** Reglas obligatorias de cero `any`, uso exclusivo de `Decimal` / `ExactDecimal` para dinero/inventario, migraciones inmutables y codificación UTF-8 sin BOM. | Todos los Ingenieros | Continua (en cada archivo creado o editado) | `0` usos de `Number` en cálculos monetarios nuevos, `0` usos de `any` explícito, `0` archivos con BOM. | `docs/AGENT-CONTEXT.md` (Sección 6), `packages/shared-types/src/pricing.ts`, `scripts/check-bom.js` |
| **QA-03** | **Revisión Obligatoria de Pull Requests con Checklist de Seguridad:** Ningún cambio entra a `main` por push directo; todo PR debe completar la plantilla verificando RLS, `@RequirePermissions`, auditoría y exactitud decimal. | Revisor de Código (Par / Líder Técnico) | En cada Pull Request hacia `main` | 100% de los PRs tienen checklist completo, al menos 1 aprobación y todas las verificaciones de CI en verde. | `.github/pull_request_template.md`, guía de protección de rama en `docs/hardening/CONTROLES.md` |
| **QA-04** | **Definición de Terminado (DoD) con Matriz RBAC y Diseño Touch/Offline:** Todo endpoint nuevo debe registrarse en `docs/RBAC.md` con principio de mínimo privilegio antes de darse por terminado, y toda lógica pura debe escribir primero sus pruebas unitarias (TDD). | Ingeniero Autor + SQA | Por cada historia de usuario / paso de sprint | 100% de los controladores tienen `@RequirePermissions(...)` (o `@Public()` justificado) y están listados en `docs/RBAC.md`. | `docs/RBAC.md`, `packages/shared-types/src/permissions.ts` |
| **QA-05** | **Gobernanza Preventiva de Dependencias y Cadena de Suministro:** Bloqueo de versiones exactas mediante `pnpm-lock.yaml` (`--frozen-lockfile`), políticas supply-chain de `pnpm` y actualización automatizada vía Dependabot con SLA por severidad. | DevSecOps / SQA | Semanal (Dependabot) y en cada instalación de paquetes | `pnpm install --frozen-lockfile` obligatorio en CI; SLA de atención: Crítica <= 7 días, Alta <= 30 días. | `pnpm-lock.yaml`, `.github/dependabot.yml`, `docs/hardening/CONTROLES.md` |

---

## 3. Matriz de Actividades de Detección (QC — Mínimo 3 Actividades)

Las actividades de **QC (Detección)** inspeccionan y prueban el producto construido para **detectar defectos, regresiones o incumplimientos** antes de que lleguen a producción.

| ID | Actividad de Detección (QC) | Responsable | Frecuencia | Criterio de Aceptación (Umbral) | Evidencia Verificable en el Repositorio |
|---|---|---|---|---|---|
| **QC-01** | **Análisis Estático, Verificación de Formato y Ratchet de Complejidad Ciclomática:** Ejecución automatizada de `tsc --noEmit`, `prettier --check` y `eslint` con reglas `complexity` (máx. 10), `max-depth` (4), `max-lines-per-function` (80) y `max-params` (5). | Pipeline CI (`GitHub Actions`) / SQA | En cada commit y Pull Request | `0` errores de compilación TS, `0` errores de ESLint, `0` archivos sin formato Prettier y ningún incremento sobre el techo del *Ratchet*. | `.github/workflows/ci.yml`, `scripts/quality-gate.js`, `docs/hardening/METRICAS.md` |
| **QC-02** | **Ejecución de Pruebas Unitarias, Snapshots ESC/POS y Ratchet de Cobertura:** Corrida automatizada de suites Jest en `@gastromanager/print`, `@gastromanager/print-agent` y `@gastromanager/api` con verificación de umbral de cobertura. | Pipeline CI (`GitHub Actions`) | En cada commit y Pull Request | 100% de los tests pasando y **cobertura de líneas >= 80%** en los 12 módulos críticos (precios, pagos/gating, auth, RLS, auditoría, inventario, ruteo). | `scripts/quality-gate.js`, `docs/hardening/artifacts/quality-metrics-after.json` |
| **QC-03** | **Pruebas Adversariales de Seguridad, Redacción de Logs, Escaneo de Secretos y Meta-Test RLS:** Verificación en base de datos real PostgreSQL 16 de aislamiento entre tenants (`ENABLE` + `FORCE RLS`), bloqueo de PIN, reuso de `refresh_token`, ausencia de PII en logs y escaneo `gitleaks`. | Pipeline CI (`GitHub Actions`) / SecLead | En cada commit y Pull Request | `100%` de tablas con `tenant_id` con RLS forzado (`rls.e2e-spec.ts`), `0` secretos detectados por `gitleaks` y `0` fugas de PII/tokens en `log-redactor.spec.ts`. | `apps/api/test/rls.e2e-spec.ts`, `apps/api/src/common/utils/log-redactor.spec.ts`, `.github/workflows/ci.yml` |
| **QC-04** | **Auditoría Interna de Controles, Revisión de Accesos y Recolección de Evidencia:** Ejecución del script de revisión de cuentas y privilegios por tenant y del recolector automatizado de evidencias de calidad/seguridad. | Líder SQA / Oficial de Seguridad | Al cierre de cada sprint y trimestralmente en operación | Reporte de revisión de accesos generado sin cuentas huérfanas con privilegios indebidos y muestreo de 8 controles verificado sin hallazgos críticos abiertos. | `scripts/access-review.ts`, `docs/hardening/evidencia.ps1`, `docs/hardening/AUDITORIA-INTERNA.md` |

---

## 4. Gestión de No Conformidades y Defectos Detectados

1. **Bloqueo Automático en CI:** Si cualquiera de las actividades `QC-01`, `QC-02` o `QC-03` falla en GitHub Actions, el Pull Request queda bloqueado y no puede fusionarse a `main`.
2. **Prueba de Regresión Obligatoria:** Todo defecto funcional o de seguridad detectado en pruebas E2E o auditoría interna (`QC-04`) exige escribir primero una prueba automatizada que reproduzca el fallo antes de aplicar la corrección.
3. **Actualización del Ratchet:** Cuando se refactoriza deuda técnica (por ejemplo, al reducir advertencias de complejidad ciclomática o elevar la cobertura global), se ajusta a la baja el techo en `scripts/quality-gate.js` para consolidar la mejora.
