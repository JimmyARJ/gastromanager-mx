# Reporte de Análisis Estático, Complejidad Ciclomática y Cobertura (Antes vs. Después)

**Fuentes verificables en repositorio:**
- **Línea base (Antes del Paso 3):** `docs/hardening/artifacts/quality-metrics-before.json` (`2026-11-04T14:16:00Z`)
- **Estado consolidado (Después de Pasos 3–6):** `docs/hardening/artifacts/quality-metrics-after.json` (`2026-11-19T14:34:20Z`)
- **Compuerta automática en CI:** `scripts/quality-gate.js` invocada en `.github/workflows/ci.yml` (`pnpm quality:gate`)

---

## 1. Comparativa de Análisis Estático y Formato

| Métrica de Análisis Estático | Antes (`BEFORE_PASO_3`) | Después (`AFTER_PASO_3` + Pasos 5–6) | Umbral / Techo Ratchet en CI | Estado |
| :--- | :---: | :---: | :---: | :---: |
| **Herramientas** | ESLint 9.39.5 + typescript-eslint 8.70.0 (sin Prettier ni compuerta) | ESLint 9.39.5 + typescript-eslint 8.70.0 + Prettier 3.9.6 + `quality-gate.js` | Ejecución obligatoria en CI | Activo |
| **Archivos fuente analizados** | `116` | `126` | Todo el monorepo | Ampliado |
| **Errores de ESLint (incl. `no-explicit-any`)** | `2` (`no-require-imports`) | **`0`** | **`0` (Bloqueante)** | **PASS** |
| **Archivos sin formato estándar Prettier** | `116` (100% sin verificar) | **`0`** (`passed: true`) | **`0` (Bloqueante)** | **PASS** |
| **Advertencias `complexity > 10`** | `54` | `55` | Techo `<= 56` | **PASS** |
| **Advertencias `max-depth > 4`** | `6` | `6` | Techo `<= 7` | **PASS** |
| **Advertencias `max-lines-per-function > 80`** | `58` | `62` | Techo `<= 62` | **PASS** |
| **Advertencias `max-params > 5`** | `3` | `3` | Techo `<= 4` | **PASS** |

> **Nota sobre el mecanismo *Ratchet*:** Durante la implementación del Paso 6 (`legal.service.spec.ts`, `legal-acceptance-modal.tsx` y `auth.service.ts`), el *Quality Gate* detectó automáticamente un incremento de `62` a `66` advertencias de `max-lines-per-function` y **bloqueó la validación** hasta que dichas funciones fueron refactorizadas en subfunciones cohesivas devolviendo el contador a `62/62`. Esto demuestra en práctica real que el control previene la degradación estructural del código nuevo.

---

## 2. Comparativa de Cobertura de Pruebas (`apps/api` — Jest 30.5.2)

### 2.1 Cobertura Global de `apps/api`

| Dimensión de Cobertura | Antes (`BEFORE_PASO_3`) | Después (2026-11-19) | Mejora Absoluta | Piso Ratchet en CI |
| :--- | :---: | :---: | :---: | :---: |
| **Sentencias (*Statements*)** | `49.56%` | **`67.26%`** | `+17.70 pp` | `>= 60.0%` |
| **Ramas (*Branches*)** | `28.02%` | **`46.87%`** | `+18.85 pp` | `>= 40.0%` |
| **Funciones (*Functions*)** | `30.27%` | **`54.46%`** | `+24.19 pp` | `>= 44.0%` |
| **Líneas (*Lines*)** | `49.00%` | **`66.93%`** | `+17.93 pp` | `>= 60.0%` |

### 2.2 Cobertura de Líneas por Módulo Crítico (Umbral Obligatorio `>= 80%`)

| # | Módulo Crítico (`apps/api`) | Antes | Después (2026-11-19) | Umbral CI | Cumplimiento |
| :---: | :--- | :---: | :---: | :---: | :---: |
| 1 | `src/modules/operaciones/domain/pricing.ts` | `100.00%` | **`100.00%`** | `>= 80%` | **PASS** |
| 2 | `src/modules/auth/auth.service.ts` | `0.00%` | **`88.57%`** | `>= 80%` | **PASS** |
| 3 | `src/modules/auth/auth.guard.ts` | `24.39%` | **`100.00%`** | `>= 80%` | **PASS** |
| 4 | `src/modules/auth/guards/permissions.guard.ts` | `0.00%` | **`94.44%`** | `>= 80%` | **PASS** |
| 5 | `src/prisma/prisma.service.ts` | `16.00%` | **`100.00%`** | `>= 80%` | **PASS** |
| 6 | `src/modules/audit/audit.service.ts` | `41.66%` | **`100.00%`** | `>= 80%` | **PASS** |
| 7 | `src/modules/billing/limits.service.ts` | `100.00%` | **`100.00%`** | `>= 80%` | **PASS** |
| 8 | `src/modules/billing/domain/estado-efectivo.ts` | `100.00%` | **`100.00%`** | `>= 80%` | **PASS** |
| 9 | `src/modules/billing/guards/tenant-status.guard.ts` | `94.59%` | **`94.59%`** | `>= 80%` | **PASS** |
| 10 | `src/modules/inventario/domain/inventario-costos.ts` | `97.67%` | **`97.67%`** | `>= 80%` | **PASS** |
| 11 | `src/modules/impresion/domain/ruteo-estaciones.ts` | `74.07%` | **`86.79%`** | `>= 80%` | **PASS** |
| 12 | `src/common/config/env.validation.ts` | `93.33%` | **`93.33%`** | `>= 80%` | **PASS** |
| 13 | `src/common/utils/log-redactor.ts` *(agregado en Paso 5)* | N/A | **`100.00%`** | `>= 80%` | **PASS** |
| 14 | `src/modules/legal/legal.service.ts` *(agregado en Paso 6)* | N/A | **`98.11%`** | `>= 80%` | **PASS** |

---

## 3. Comando de Reproducción Exacta
```powershell
pnpm --filter @gastromanager/api test -- --coverage --coverageReporters="json-summary" --coverageReporters="text-summary"
pnpm quality:gate
```
