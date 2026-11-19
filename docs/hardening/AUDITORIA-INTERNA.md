# Informe de Auditoría Interna Simulada (`AUDITORIA-INTERNA.md`)

> **Naturaleza de este ejercicio:** Esta es una **autoevaluación interna simulada** ejecutada mediante el script reproducible `docs/hardening/evidencia.ps1` sobre el commit `2b2daa1` (rama `feat/sprint-h-hardening`, fecha `2026-11-19T14:34:42Z`). **No sustituye una auditoría externa independiente** ni otorga certificación SOC 2 o ISO/IEC 27001:2022; su finalidad es verificar que la evidencia técnica existe, está fechada, es reproducible y detectar brechas abiertas antes de contratar a un auditor acreditado.

---

## 1. Alcance y Metodología del Muestreo
- **Fuente de controles:** Catálogo `docs/hardening/CONTROLES.md` (12 controles técnicos y operativos).
- **Tamaño de muestra:** **8 controles seleccionados** cubriendo acceso, aislamiento multi-tenant, protección de datos/logs, gestión de vulnerabilidades, aceptación legal y continuidad operativa.
- **Criterio de verificación:** Para cada control muestreado se comprueba: (1) existencia de evidencia técnica en código/artefacto, (2) vigencia (fecha de generación en la corrida actual) y (3) reproducibilidad mediante comando ejecutable en `docs/hardening/evidencia.ps1`.

---

## 2. Resultados del Muestreo de 8 Controles

| # | ID Control | Referencia SoA / SOC 2 | Evidencia Verificada (Fecha / Comando) | Reproducible | Dictamen Interno | Observaciones / Hallazgos |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **CTRL-01** — RBAC con default-deny y revocación por `tokenVersion` | `5.15`, `8.2` / `CC6.1`, `CC6.3` | `auth-and-rls.spec.ts` (`PASS`, `auth.guard.ts` 100% líneas, `permissions.guard.ts` 94.44% líneas) y matriz `docs/RBAC.md` actualizada con `/legal/*` (`2026-11-19`) | Sí (`pnpm --filter @gastromanager/api test`) | **Control implementado con evidencia** | Sin desviaciones; todo endpoint autenticado exige `@RequirePermissions`. |
| 2 | **CTRL-03** — Límite de 3 sesiones concurrentes para `admin`/`gerente` | `8.5`, `8.2` / `CC6.1` | `AuthService.enforceAdminSessionLimit` + prueba unitaria #7 en `auth-and-rls.spec.ts` (`PASS`, `auth.service.ts` 88.57% líneas) registrando `LIMITE_SESION_ADMIN` (`2026-11-19`) | Sí (`pnpm --filter @gastromanager/api test`) | **Control implementado con evidencia** | Verificado que al abrir una 4.ª sesión se revoca la familia más antigua. |
| 3 | **CTRL-04** — Revisión periódica de accesos, roles y sesiones | `5.18` / `CC6.2` | `scripts/access-review.ts` ejecutado en `evidencia.ps1` -> `docs/hardening/artifacts/access-review-report.json` (`16` tenants, `21` cuentas, `0` anomalías, `2026-11-19T14:34:22Z`) | Sí (`npx tsx scripts/access-review.ts`) | **Control implementado con evidencia** | Reporte sin exposición de hashes ni secretos. Falta formalizar calendario trimestral firmado por el dueño en producción. |
| 4 | **CTRL-05** — Aislamiento multi-tenant PostgreSQL (`ENABLE` + `FORCE RLS`) | `8.3`, `8.22` / `CC6.1`, `CC6.6` | Meta-test `rls.e2e-spec.ts` (`PASS`) y guardia de arranque `PrismaService.assertRlsEnforced` (`100%` líneas) ejecutados sobre las 17 migraciones aplicadas (`2026-11-19`) | Sí (`evidencia.ps1` Paso 6/6) | **Control implementado con evidencia** | Incluye la nueva tabla `aceptaciones_legales` con `ENABLE` + `FORCE RLS` y `app_user` con `rolbypassrls = false`. |
| 5 | **CTRL-06** — Redacción automática de PII y secretos en logs | `8.11`, `8.15` / `CC6.1`, `CC7.2` | `log-redactor.ts` (`100%` líneas), `log-redactor.spec.ts` (`PASS`) e integración en `GlobalExceptionFilter` (`2026-11-19`) | Sí (`pnpm --filter @gastromanager/api test`) | **Control implementado con evidencia** | Enmascara JWT, `gmpa_`, Stripe keys, PAN, RFC y claves sensibles sin corromper UUIDs. |
| 6 | **CTRL-09** — Escaneo de secretos y vulnerabilidades de dependencias | `8.8`, `8.28` / `CC7.1`, `CC8.1` | `scripts/scan-secrets.js` (`PASS`: `254` archivos, `0` secretos), `.github/dependabot.yml` y `pnpm audit --prod` en `evidencia-resumen.json` (`2026-11-19`) | Sí (`evidencia.ps1` Pasos 1 y 5) | **Brecha abierta (Hallazgo H-01)** | **Hallazgo H-01 (Severidad Alta):** `pnpm audit --prod` reportó `4` vulnerabilidades críticas, `11` altas, `9` moderadas y `2` bajas en dependencias transitivas (`apps/web`/`apps/api`). Requiere plan de actualización de dependencias dentro del SLA de 7 días (críticas) y 30 días (altas). |
| 7 | **CTRL-11** — Aceptación versionada e inmutable de Términos y Aviso | `5.31`, `5.34` / `CC2.3` | `legal.service.spec.ts` (`PASS`, `98.11%` líneas) y `legal-and-hardening.e2e-spec.ts` (`PASS`: rechazo `400`, bloqueo `403`, auditoría `ACEPTAR_TERMINOS`, `REVOKE UPDATE/DELETE`, aislamiento RLS) (`2026-11-19`) | Sí (`evidencia.ps1` Pasos 2 y 6) | **Control implementado con evidencia (pendiente revisión de abogado)** | El mecanismo técnico está verificado; el texto de los borradores en `docs/legal/` requiere revisión de abogado antes de producción (**Hallazgo H-02**). |
| 8 | **CTRL-12** — Continuidad, recreación de BD y Quality Gate en CI | `5.29`, `8.13`, `8.29` / `CC7.5`, `CC8.1` | `evidencia-resumen.json` (`qualityGate: PASS`, `simulatedRestoreRtoSec: 19.26 s` vs objetivo `1800 s`, cobertura global `66.93%` líneas, 14/14 módulos críticos `>= 80%`) (`2026-11-19`) | Sí (`docs/hardening/evidencia.ps1`) | **Control implementado con evidencia (observación H-03)** | Recreación de esquema + RLS validada localmente en `19.26 s`. **Observación H-03:** falta ejecutar el primer ejercicio de `pg_dump`/`pg_restore` sobre instancia cloud de staging antes del lanzamiento comercial. |

---

## 3. Resumen de Hallazgos Abiertos de la Auditoría Simulada

| ID Hallazgo | Severidad | Descripción | Acción Correctiva Planificada | Plazo / SLA |
| :--- | :--- | :--- | :--- | :--- |
| **H-01** | **Alta** | `pnpm audit --prod` detectó `4` vulnerabilidades críticas y `11` altas en dependencias transitivas del árbol de paquetes. | Actualizar versiones de dependencias afectadas (vía PRs de Dependabot / `pnpm.overrides` verificados con CI completo) y re-ejecutar `evidencia.ps1` hasta llevar `critical = 0` y `high = 0`. | Críticas `<= 7 días`, Altas `<= 30 días` |
| **H-02** | **Alta (Legal)** | Los 9 documentos en `docs/legal/` son borradores generados con IA con marcadores `[VERIFICAR]`. | Contratar revisión de abogado especializado en privacidad/SaaS en México y contador público usando `docs/legal/PREGUNTAS-ABOGADO.md` antes de vender a clientes reales. | Previo a salida a producción |
| **H-03** | **Media** | La prueba de restauración de BD (`19.26 s`) se ejecutó sobre PostgreSQL local; falta ejecutar un simulacro de `pg_restore` en staging cloud y activar Branch Protection en el repositorio remoto de GitHub. | Ejecutar simulacro de respaldo/restauración en staging y aplicar la lista de Branch Protection (`docs/hardening/CONTROLES.md` Sección 6) en GitHub. | Previo a salida a producción (`<= 30 días`) |

---

## 4. Tabla de Riesgos Aceptados (Pendientes de Firma del Dueño)

| ID Riesgo | Descripción | Controles Compensatorios Verificados | Próxima Revisión | Aprobación del Dueño |
| :--- | :--- | :--- | :--- | :--- |
| **RA-01** | MFA (TOTP) opcional no obligatorio por defecto para `admin`/`gerente` (diseño listo para Sprint 4). | `bcrypt` cost 12, bloqueo tras 5 intentos fallidos de PIN, rotación de `refresh_token` con detección de reuso y límite de 3 sesiones concurrentes (`CTRL-03`). | `2027-05-01` | `[PENDIENTE DE FIRMA DEL DUEÑO]` |
| **RA-02** | Despliegue inicial en un solo proveedor cloud (sin clúster activo-activo multi-nube). | Backups WAL con RPO `<= 5 min`, contenedores portables y modo offline en efectivo del comandero. | `2027-05-01` o `> 200` tenants | `[PENDIENTE DE FIRMA DEL DUEÑO]` |
| **RA-03** | Vulnerabilidades transitivas exclusivamente en herramientas CLI de desarrollo/build (`@nestjs/cli`, `prisma` CLI) que no corren en el runtime de producción. | Monitoreo semanal con Dependabot (`.github/dependabot.yml`) y separación `devDependencies` vs `dependencies`. | `2026-12-01` | `[PENDIENTE DE FIRMA DEL DUEÑO]` |
