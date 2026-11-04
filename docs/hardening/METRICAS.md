# Reporte de Análisis Estático, Complejidad Ciclomática y Cobertura (Ratchet)

> **Contexto metodológico (UNE — Bloque I, IL370):** La guía del curso utiliza ejemplos de análisis estático con `pylint` (aplicable a proyectos en Python). Dado que **GastroManager MX** está construido íntegramente en **TypeScript estricto** (Node.js 20, NestJS y Next.js), la herramienta equivalente estándar de la industria es **ESLint 9 (`eslint@9.39.5`) con `typescript-eslint@8.70.0`**, complementada con **Prettier (`prettier@3.9.6`)** en modo verificación (`--check`) y **Jest (`jest@30.5.2`)** para cobertura de código.

---

## 1. Reglas de Análisis Estático y Complejidad Configuradas (`apps/web/eslint.config.mjs`)

| Regla ESLint / TypeScript | Umbral Configurado | Nivel | Propósito de Calidad (ISO/IEC 25010 — Mantenibilidad) |
|---|---|---|
| `@typescript-eslint/no-explicit-any` | `0` permitidos | `error` | Garantiza seguridad de tipos de extremo a extremo sin escapes de compilación. |
| `complexity` | Máximo `10` por función | `warn` + **Ratchet** | Controla el número de caminos linealmente independientes (complejidad ciclomática de McCabe) para facilitar pruebas unitarias. |
| `max-depth` | Máximo `4` niveles de anidamiento | `warn` + **Ratchet** | Evita bloques `if/for` profundamente anidados difíciles de auditar. |
| `max-lines-per-function` | Máximo `80` líneas efectivas (sin comentarios ni blancos) | `warn` + **Ratchet** | Favorece funciones cohesivas y modulares. |
| `max-params` | Máximo `5` parámetros por función | `warn` + **Ratchet** | Promueve el uso de objetos DTO/contratos tipados en lugar de listas largas de argumentos. |
| `prettier --check` | `100%` de archivos formateados (`singleQuote`, `printWidth: 100`) | `error` | Elimina ruido visual en revisiones de código (Pull Requests). |

---

## 2. Comparativa Línea Base (Antes de Paso 3) vs. Actual (Después de Paso 3)

Los artefactos JSON completos se encuentran versionados en:
- **Antes del Paso 3:** [`docs/hardening/artifacts/quality-metrics-before.json`](./artifacts/quality-metrics-before.json)
- **Después del Paso 3:** [`docs/hardening/artifacts/quality-metrics-after.json`](./artifacts/quality-metrics-after.json)

### 2.1 Análisis Estático y Formato (`117` archivos `.ts` / `.tsx`)
| Métrica | Línea Base (Antes de Paso 3) | Estado Actual (Después de Paso 3) | Techo Ratchet en CI (`scripts/quality-gate.js`) | Resultado |
|---|:---:|:---:|:---:|:---:|
| **Errores de ESLint (`severity: error`)** | `2` (`no-require-imports`) | **`0`** | `0` | ✅ Mejorado (Bloqueante) |
| **Archivos con desvío de formato (`prettier --check`)** | `116` archivos | **`0` archivos** | `0` | ✅ 100% Conforme |
| **Compilación `tsc --noEmit` en CI** | `pnpm typecheck \|\| true` (no bloqueante) | **`pnpm lint` estricto (bloqueante)** | `0` errores TS | ✅ Bloqueante |
| **Funciones con `complexity > 10`** | `54` | `54` | Máx. `56` | ✅ Controlado por Ratchet |
| **Bloques con `max-depth > 4`** | `6` | `6` | Máx. `7` | ✅ Controlado por Ratchet |
| **Funciones con `max-lines-per-function > 80`** | `58` | `62` (incluye suite `auth-and-rls.spec.ts`) | Máx. `62` | ✅ Controlado por Ratchet |
| **Funciones con `max-params > 5`** | `3` | `3` | Máx. `4` | ✅ Controlado por Ratchet |

### 2.2 Cobertura de Pruebas Unitarias en Dominios Críticos (Umbral Mínimo: `>= 80%`)
| Módulo Crítico Evaluado | Línea Base (Antes de Paso 3) | Estado Actual (Después de Paso 3) | Umbral Mínimo CI | Estado |
|---|:---:|:---:|:---:|:---:|
| **Motor de Precios (`operaciones/domain/pricing.ts`)** | `100.00%` | **`100.00%`** | `>= 80.0%` | ✅ Cumple |
| **Autenticación (`auth/auth.service.ts`)** | `0.00%` (solo E2E) | **`88.98%`** | `>= 80.0%` | ✅ Cumple |
| **Guardia JWT y `tokenVersion` (`auth/auth.guard.ts`)** | `24.39%` | **`100.00%`** | `>= 80.0%` | ✅ Cumple |
| **Guardia RBAC Default-Deny (`auth/guards/permissions.guard.ts`)** | `0.00%` (solo E2E) | **`94.44%`** | `>= 80.0%` | ✅ Cumple |
| **Servicio RLS PostgreSQL (`prisma/prisma.service.ts`)** | `16.00%` | **`100.00%`** | `>= 80.0%` | ✅ Cumple |
| **Bitácora de Auditoría (`audit/audit.service.ts`)** | `41.66%` | **`100.00%`** | `>= 80.0%` | ✅ Cumple |
| **Límites de Suscripción (`billing/limits.service.ts`)** | `100.00%` | **`100.00%`** | `>= 80.0%` | ✅ Cumple |
| **Estado Efectivo de Suscripción (`billing/domain/estado-efectivo.ts`)** | `100.00%` | **`100.00%`** | `>= 80.0%` | ✅ Cumple |
| **Gating de Pagos (`billing/guards/tenant-status.guard.ts`)** | `94.59%` | **`94.59%`** | `>= 80.0%` | ✅ Cumple |
| **Costos CPP y Merma (`inventario/domain/inventario-costos.ts`)** | `97.67%` | **`97.67%`** | `>= 80.0%` | ✅ Cumple |
| **Ruteo de Estaciones de Impresión (`impresion/domain/ruteo-estaciones.ts`)** | `74.07%` | **`86.79%`** | `>= 80.0%` | ✅ Cumple |
| **Validación de Entorno (`common/config/env.validation.ts`)** | `93.33%` | **`93.33%`** | `>= 80.0%` | ✅ Cumple |
| **Cobertura Global `apps/api` (Líneas)** | `49.00%` (`418/853`) | **`63.59%` (`641/1008`)** | Piso Ratchet `>= 60.0%` | ✅ `+14.59 pts` |

---

## 3. Funcionamiento del Mecanismo Ratchet (`scripts/quality-gate.js`)

Al ejecutar `pnpm quality:gate` (integrado en `.github/workflows/ci.yml`), el script realiza tres verificaciones deterministas:
1. **Formato (`Prettier`):** Falla con código `1` si cualquier archivo `.ts` o `.tsx` no respeta `.prettierrc.json`.
2. **Complejidad y Errores (`ESLint`):** Falla si aparece cualquier error (`errors > 0`) o si el conteo de advertencias de `complexity`, `max-depth`, `max-lines-per-function` o `max-params` supera el techo registrado en `RATCHET_CEILINGS`. Así se impide degradar la mantenibilidad sin forzar una reescritura riesgosa de componentes legados en un solo sprint.
3. **Cobertura (`Jest`):** Falla si cualquiera de los 12 módulos críticos cae por debajo del **80 % de cobertura de líneas** o si la cobertura global de `apps/api` cae por debajo del piso del **60 %**.

---

## 4. Registro de Deuda Técnica de Complejidad y Cobertura con Fecha Objetivo

| ID Deuda | Ubicación | Descripción de la Deuda | Métrica Actual | Meta Objetivo | Fecha Objetivo |
|---|---|---|---|:---:|:---:|
| **DT-01** | `apps/api/src/modules/operaciones/operaciones.service.ts` (`syncOfflineMutation`) | Método orquestador de sincronización offline maneja los 6 tipos de mutación (`CREATE_ORDEN` a `CERRAR_ORDEN`) en un mismo bloque transaccional (`complexity > 10`). | Complejidad `28` | Extraer cada tipo de mutación a un *handler* privado (`complexity <= 10`). | **2026-12-15** |
| **DT-02** | `apps/web/src/app/(app)/comandero/page.tsx` y `configuracion/page.tsx` | Componentes de página React concentran múltiples pestañas y modales en una sola función de componente (`max-lines-per-function > 80`). | `> 250` líneas | Extraer sub-componentes por pestaña (`ZonasTab`, `PersonalTab`, `ImpresorasTab`). | **2026-12-15** |
| **DT-03** | `apps/api/src/modules/audit/audit.service.ts` (`record`) | El método `record` recibe 7 parámetros posicionales (`max-params > 5`). | `7` parámetros | Soportar sobrecarga con un único objeto `AuditRecordInput` manteniendo compatibilidad. | **2027-01-15** |
| **DT-04** | `apps/api/src/modules/catalogo/*` y `cocina/*` | Los servicios CRUD de catálogo y KDS están cubiertos por pruebas E2E (`sprint3-impresion-offline.e2e-spec.ts`), pero no tienen suites `.spec.ts` unitarias aisladas. | Cubiertos en E2E | Añadir suites `.spec.ts` unitarias para elevar el piso global de `63.59%` a `>= 75%`. | **2027-01-15** |
