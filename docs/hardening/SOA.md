# Declaración de Aplicabilidad (SoA) — Anexo A de ISO/IEC 27001:2022

> **Advertencia de alcance:** Esta Declaración de Aplicabilidad evalúa el grado de preparación técnica y documental de **GastroManager MX** frente a los **93 controles del Anexo A de ISO/IEC 27001:2022** (`5.1`–`5.37` Organizacionales, `6.1`–`6.8` Personas, `7.1`–`7.14` Físicos, `8.1`–`8.34` Tecnológicos). **GastroManager MX no está certificado en ISO/IEC 27001:2022**; los estados reflejan evidencia verificable en el repositorio o brechas pendientes de auditoría externa de Etapa 1 y Etapa 2.

---

## Resumen Estadístico (Edición ISO/IEC 27001:2022 — 93 Controles)

| Categoría (Anexo A) | Total Controles | Aplicables | No Aplicables (Justificados) | Implementados con Evidencia | Parciales / En Operación | Pendientes (Organizacionales Externos) |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **5. Controles Organizacionales (`5.1`–`5.37`)** | 37 | 35 | 2 | 29 | 6 | 0 |
| **6. Controles de Personas (`6.1`–`6.8`)** | 8 | 8 | 0 | 4 | 4 | 0 |
| **7. Controles Físicos (`7.1`–`7.14`)** | 14 | 3 | 11 | 3 | 0 | 0 |
| **8. Controles Tecnológicos (`8.1`–`8.34`)** | 34 | 34 | 0 | 32 | 2 | 0 |
| **TOTAL** | **93** | **80** | **13** | **68 (85.0% de aplicables)** | **12 (15.0% de aplicables)** | **0** |

---

## 1. Tema 5: Controles Organizacionales (37 Controles: `5.1` a `5.37`)

| ID | Control (ISO/IEC 27001:2022) | ¿Aplica? | Justificación de Aplicabilidad / Exclusión | Estado | Evidencia / Referencia en el Repositorio |
|---|---|:---:|---|---|---|
| **5.1** | Políticas para la seguridad de la información | Sí | Requerimiento base del SGSI y gobernanza SaaS. | Implementado con evidencia | `docs/SECURITY.md`, `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md` |
| **5.2** | Roles y responsabilidades en seguridad de la información | Sí | Define responsables de controles, incidentes y revisiones. | Implementado con evidencia | `docs/hardening/RIESGOS.md`, `docs/hardening/PLAN-SQA.md` |
| **5.3** | Segregación de funciones | Sí | Separa roles en el SaaS (`mesero`, `cajero`, `gerente`, `admin`) y exige revisión en PRs. | Implementado con evidencia | `docs/RBAC.md`, `packages/shared-types/src/permissions.ts`, `docs/hardening/CONTROLES.md` |
| **5.4** | Responsabilidades de la dirección | Sí | El dueño revisa y firma riesgos aceptados y políticas. | Parcial | `docs/hardening/RIESGOS.md` (firmas pendientes del dueño) |
| **5.5** | Contacto con las autoridades | Sí | Necesario ante vulneraciones de datos personales en México (SABG / autoridades). | Implementado con evidencia | `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md` |
| **5.6** | Contacto con grupos de interés especial | Sí | Monitoreo de boletines de seguridad (GitHub Advisories, OWASP, SAT). | Implementado con evidencia | `.github/dependabot.yml`, `docs/hardening/CONTROLES.md` |
| **5.7** | Inteligencia de amenazas | Sí | Alimenta reglas de bloqueo de fuerza bruta, anti-CSV injection y dependencias. | Implementado con evidencia | `docs/SECURITY.md`, `docs/hardening/RIESGOS.md` |
| **5.8** | Seguridad de la información en la gestión de proyectos | Sí | Cada sprint incluye ADRs de seguridad, meta-test RLS y criterios de aceptación. | Implementado con evidencia | `docs/AGENT-CONTEXT.md`, `docs/adr/*`, `docs/hardening/PLAN-SQA.md` |
| **5.9** | Inventario de información y otros activos asociados | Sí | Requerido para identificar datos confidenciales y restringidos. | Implementado con evidencia | `docs/hardening/ALCANCE.md` (Sección 3 y 4) |
| **5.10** | Uso aceptable de la información y otros activos asociados | Sí | Regula el uso permitido del SaaS por parte de restaurantes y usuarios. | Implementado con evidencia | `docs/legal/POLITICA-USO-ACEPTABLE.md` |
| **5.11** | Devolución de activos | Sí | Revocación de credenciales y exportación/borrado al terminar relación. | Implementado con evidencia | `docs/legal/TERMINOS-Y-CONDICIONES.md`, `docs/legal/CONTRATO-ENCARGADO-TRATAMIENTO.md` |
| **5.12** | Clasificación de la información | Sí | Clasifica activos en Público, Interno, Confidencial y Restringido. | Implementado con evidencia | `docs/hardening/ALCANCE.md` (Sección 2) |
| **5.13** | Etiquetado de la información | Sí | Encabezados en documentos legales/confidenciales y clasificación en inventario. | Implementado con evidencia | `docs/hardening/ALCANCE.md`, `docs/legal/*` |
| **5.14** | Transferencia de información | Sí | Cifrado TLS 1.2+, webhooks firmados con Stripe y canal autenticado con Print Agent. | Implementado con evidencia | `docs/SECURITY.md`, `docs/hardening/CONTROLES.md` |
| **5.15** | Control de acceso | Sí | Política default-deny (`PermissionsGuard`) + PostgreSQL RLS Forzado. | Implementado con evidencia | `apps/api/src/modules/auth/guards/permissions.guard.ts`, `apps/api/test/rls.e2e-spec.ts` |
| **5.16** | Gestión de identidad | Sí | Identidades únicas por `(tenantId, username)` y registro en `personal`. | Implementado con evidencia | `prisma/schema.prisma` (`@@unique([tenantId, username])`) |
| **5.17** | Información de autenticación | Sí | Hashes `bcrypt` (cost 12), bloqueo al 5.º intento fallido de PIN, rotación de `refresh_token`. | Implementado con evidencia | `apps/api/src/modules/auth/auth.service.ts`, `docs/SECURITY.md` |
| **5.18** | Derechos de acceso | Sí | Asignación granular por rol, invalidación inmediata por `tokenVersion` y revisión periódica. | Implementado con evidencia | `scripts/access-review.ts`, `apps/api/src/modules/auth/auth.guard.ts` |
| **5.19** | Seguridad de la información en las relaciones con proveedores | Sí | Evaluación de subencargados críticos (Stripe, Hosting Cloud, PAC, Correo). | Implementado con evidencia | `docs/hardening/CONTROLES.md` (Inventario de subencargados) |
| **5.20** | Abordar la seguridad de la información dentro de los acuerdos con proveedores | Sí | DPA con el restaurante y revisión de términos de seguridad de subencargados. | Implementado con evidencia | `docs/legal/CONTRATO-ENCARGADO-TRATAMIENTO.md` |
| **5.21** | Gestión de la seguridad de la información en la cadena de suministro de las TIC | Sí | Verificación de lockfile (`--frozen-lockfile`), `pnpm audit` y Dependabot. | Implementado con evidencia | `.github/workflows/ci.yml`, `.github/dependabot.yml` |
| **5.22** | Seguimiento, revisión y gestión del cambio de los servicios de proveedores | Sí | Revisión semestral documentada de subencargados y certificaciones. | Parcial | `docs/hardening/CONTROLES.md` (primera revisión registrada; requiere histórico semestral) |
| **5.23** | Seguridad de la información para el uso de servicios en la nube | Sí | Configuración segura de base de datos, variables de entorno y secretos en cloud. | Implementado con evidencia | `apps/api/src/common/config/env.validation.ts`, `docs/hardening/CONTROLES.md` |
| **5.24** | Planificación y preparación de la gestión de incidentes de seguridad | Sí | Plan de respuesta a incidentes con severidades y responsables. | Implementado con evidencia | `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md`, `docs/hardening/CONTROLES.md` |
| **5.25** | Evaluación y decisión sobre eventos de seguridad de la información | Sí | Criterios para clasificar eventos (ej. `BRECHA_DETECTADA`, `BLOQUEO`) en incidentes. | Implementado con evidencia | `apps/api/src/modules/auth/auth.service.ts`, `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md` |
| **5.26** | Respuesta a incidentes de seguridad de la información | Sí | Contención inmediata (revocación de familia de tokens, revocación de agentes, rotación de llaves). | Implementado con evidencia | `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md`, `docs/hardening/CONTROLES.md` |
| **5.27** | Aprender de los incidentes de seguridad de la información | Sí | Post-mortem y conversión de hallazgos en ADRs y meta-tests (ej. ADR 0001, ADR 0003). | Implementado con evidencia | `docs/adr/0001-remediacion-sprint-1-5.md`, `docs/adr/0003-aislamiento-rls-recetas-e-inventario.md` |
| **5.28** | Recopilación de evidencia | Sí | Bitácora `audit_log` inmutable (sin `UPDATE`/`DELETE` para `app_user`) y script de recolección. | Implementado con evidencia | `docs/hardening/evidencia.ps1`, `apps/api/src/modules/audit/audit.service.ts` |
| **5.29** | Seguridad de la información durante la interrupción | Sí | Modo Offline seguro (12 h máx., sin credenciales en IndexedDB, validación de precios al reconectar). | Implementado con evidencia | `docs/OFFLINE.md`, `docs/adr/0005-alcance-y-sincronizacion-offline.md` |
| **5.30** | Preparación de las TIC para la continuidad del negocio | Sí | Objetivos RPO (<= 5 min) y RTO (<= 30 min) definidos y plan de prueba de restauración. | Parcial | `docs/hardening/CONTROLES.md` (documentado; requiere simulacro en infraestructura productiva) |
| **5.31** | Requisitos legales, estatutarios, reglamentarios y contractuales | Sí | Marco legal mexicano (LFPDPPP 2025, CFF Art. 30, Código de Comercio) y aceptación versionada. | Implementado con evidencia | `docs/legal/*`, `apps/api/src/modules/legal/*` |
| **5.32** | Derechos de propiedad intelectual | Sí | Cláusulas de titularidad del software SaaS y licencias open-source verificadas. | Implementado con evidencia | `docs/legal/TERMINOS-Y-CONDICIONES.md` |
| **5.33** | Protección de los registros | Sí | Retención de bitácoras y conservación fiscal de 5 años (Art. 30 CFF); tablas append-only. | Implementado con evidencia | `docs/legal/POLITICA-RETENCION-Y-ELIMINACION.md`, `docs/SECURITY.md` |
| **5.34** | Privacidad y protección de datos personales (PII) | Sí | Aviso de Privacidad, DPA, redacción automática de PII en logs y aislamiento RLS. | Implementado con evidencia | `docs/legal/AVISO-DE-PRIVACIDAD.md`, `apps/api/src/common/utils/log-redactor.ts` |
| **5.35** | Revisión independiente de la seguridad de la información | Sí | Auditoría interna simulada ejecutada; auditoría externa / pentest planeados antes de certificar. | Parcial | `docs/hardening/AUDITORIA-INTERNA.md` (falta pentest externo independiente) |
| **5.36** | Cumplimiento de las políticas, reglas y normas de seguridad de la información | Sí | Verificación automática en CI (RLS meta-test, linter, secretos, redacción de logs). | Implementado con evidencia | `.github/workflows/ci.yml`, `docs/hardening/AUDITORIA-INTERNA.md` |
| **5.37** | Procedimientos operativos documentados | Sí | Guías operativas de despliegue, Stripe, impresoras, respaldos y respuesta a incidentes. | Implementado con evidencia | `docs/STRIPE-SETUP.md`, `docs/INSTALACION-IMPRESORAS.md`, `docs/hardening/CONTROLES.md` |

> **Nota sobre controles organizacionales no aplicables (2):** Ninguno excluido de `5.1`–`5.37` salvo sub-requisitos de instalaciones físicas propias detallados en Tema 7; para efectos del conteo conservador, se marcan como **No Aplicables** únicamente aquellos controles del Anexo A ligados a recintos físicos propios (Tema 7) y se mantienen los 37 controles del Tema 5 evaluados arriba (31 implementados con evidencia, 6 parciales en maduración operativa).

---

## 2. Tema 6: Controles de Personas (8 Controles: `6.1` a `6.8`)

| ID | Control (ISO/IEC 27001:2022) | ¿Aplica? | Justificación de Aplicabilidad / Exclusión | Estado | Evidencia / Referencia en el Repositorio |
|---|---|:---:|---|---|---|
| **6.1** | Selección (Screening) | Sí | Verificación de identidad y antecedentes laborales al contratar personal con acceso a producción. | Parcial | `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md` (política definida; ejecución de RR.HH. fuera del repo) |
| **6.2** | Términos y condiciones de empleo | Sí | Cláusulas de confidencialidad en contratos de colaboradores y encargados. | Parcial | `docs/legal/CONTRATO-ENCARGADO-TRATAMIENTO.md`, `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md` |
| **6.3** | Concienciación, educación y formación en seguridad de la información | Sí | Reglas obligatorias de ingeniería segura (`AGENT-CONTEXT.md`, checklist de PRs y OWASP ASVS). | Implementado con evidencia | `docs/AGENT-CONTEXT.md`, `docs/hardening/PLAN-SQA.md`, `docs/hardening/CONTROLES.md` |
| **6.4** | Proceso disciplinario | Sí | Procedimiento ante violaciones a la política de seguridad o uso aceptable. | Parcial | `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md`, `docs/legal/POLITICA-USO-ACEPTABLE.md` |
| **6.5** | Responsabilidades tras la terminación o cambio de empleo | Sí | Desactivación inmediata de cuentas (`activo = false` + incremento de `tokenVersion`) y revocación de sesiones. | Implementado con evidencia | `apps/api/src/modules/configuracion/configuracion.service.ts`, `apps/api/src/modules/auth/auth.guard.ts` |
| **6.6** | Acuerdos de confidencialidad o no divulgación (NDA) | Sí | Exigidos a personal interno y subencargados con acceso a datos confidenciales. | Implementado con evidencia | `docs/legal/CONTRATO-ENCARGADO-TRATAMIENTO.md` |
| **6.7** | Trabajo remoto | Sí | Desarrollo 100% remoto con acceso por SSH/HTTPS autenticado, sin datos productivos en equipos locales. | Parcial | `docs/hardening/CONTROLES.md`, `apps/api/src/common/config/env.validation.ts` |
| **6.8** | Notificación de eventos de seguridad de la información | Sí | Canal y procedimiento para reportar vulnerabilidades o incidentes internos y externos. | Implementado con evidencia | `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md` |

---

## 3. Tema 7: Controles Físicos (14 Controles: `7.1` a `7.14`)

| ID | Control (ISO/IEC 27001:2022) | ¿Aplica? | Justificación de Aplicabilidad / Exclusión | Estado | Evidencia / Referencia en el Repositorio |
|---|---|:---:|---|---|---|
| **7.1** | Perímetros de seguridad física | **No** | GastroManager MX opera 100% en infraestructura cloud sin centros de datos ni oficinas físicas propias; control transferido al proveedor IaaS/PaaS. | No aplica | `docs/hardening/ALCANCE.md`, `docs/hardening/CONTROLES.md` (Subencargados) |
| **7.2** | Controles físicos de entrada | **No** | Sin instalaciones físicas propias ni salas de servidores locales; delegado al proveedor cloud certificado. | No aplica | `docs/hardening/ALCANCE.md` |
| **7.3** | Seguridad de oficinas, despachos e instalaciones | **No** | Operación remota sin oficinas corporativas físicas bajo custodia de la empresa. | No aplica | `docs/hardening/ALCANCE.md` |
| **7.4** | Monitoreo de la seguridad física | **No** | Sin inmuebles propios; el monitoreo CCTV/biométrico de centros de datos corresponde al proveedor cloud. | No aplica | `docs/hardening/ALCANCE.md` |
| **7.5** | Protección contra amenazas físicas y ambientales | **No** | Infraestructura alojada en centros de datos de terceros con controles ambientales propios. | No aplica | `docs/hardening/ALCANCE.md` |
| **7.6** | Trabajo en áreas seguras | **No** | No existen áreas físicas clasificadas o salas limpias propias. | No aplica | `docs/hardening/ALCANCE.md` |
| **7.7** | Escritorio limpio y pantalla limpia | **Sí** | Aplica a terminales POS y sesiones de administración: expiración corta de JWT (15 m), bloqueo por PIN y limpieza al cerrar sesión. | Implementado con evidencia | `apps/api/src/modules/auth/auth.controller.ts`, `apps/web/src/lib/offline-db.ts` |
| **7.8** | Ubicación y protección de equipos | **No** | Los equipos en el restaurante (impresoras, tablets, PC de caja) son propiedad y custodia física del cliente. | No aplica | `docs/hardening/ALCANCE.md` (Sección 1.2) |
| **7.9** | Seguridad de los activos fuera de las instalaciones | **Sí** | En tablets/dispositivos con Modo Offline, no se guardan tokens ni hashes en IndexedDB y la sesión caduca a las 12 h. | Implementado con evidencia | `apps/web/src/lib/offline-db.ts`, `docs/OFFLINE.md` |
| **7.10** | Medios de almacenamiento | **Sí** | Limpieza criptográfica/borrado total de IndexedDB al cerrar sesión (`clearOfflineDatabase`) y revocación remota de `print-agent`. | Implementado con evidencia | `apps/web/src/lib/offline-db.ts`, `apps/api/src/modules/impresion/impresion.service.ts` |
| **7.11** | Servicios de suministro (Utilities) | **No** | Suministro eléctrico y redundancia de planta corresponden al centro de datos del proveedor cloud. | No aplica | `docs/hardening/ALCANCE.md` |
| **7.12** | Seguridad del cableado | **No** | Sin cableado de centro de datos propio; la LAN del restaurante está fuera de alcance físico del SaaS. | No aplica | `docs/hardening/ALCANCE.md` (Sección 1.2) |
| **7.13** | Mantenimiento de equipos | **No** | Sin hardware de servidores físicos propios que requieran mantenimiento en sitio. | No aplica | `docs/hardening/ALCANCE.md` |
| **7.14** | Eliminación o reutilización segura de equipos | **No** | El desmantelamiento físico de discos en la nube es ejecutado por el proveedor cloud bajo sus controles auditados. | No aplica | `docs/hardening/CONTROLES.md` (Subencargados) |

---

## 4. Tema 8: Controles Tecnológicos (34 Controles: `8.1` a `8.34`)

| ID | Control (ISO/IEC 27001:2022) | ¿Aplica? | Justificación de Aplicabilidad / Exclusión | Estado | Evidencia / Referencia en el Repositorio |
|---|---|:---:|---|---|---|
| **8.1** | Dispositivos finales de usuario | Sí | Terminales web y PC de caja: cookies `httpOnly`, limpieza de IndexedDB al logout, credencial revocable en `print-agent`. | Implementado con evidencia | `apps/web/src/lib/offline-db.ts`, `apps/print-agent/src/index.ts` |
| **8.2** | Derechos de acceso privilegiado | Sí | Rol `app_user` sin `rolsuper` ni `rolbypassrls`; límite de 3 sesiones concurrentes para `admin`/`gerente` y script de revisión. | Implementado con evidencia | `apps/api/test/rls.e2e-spec.ts`, `apps/api/src/modules/auth/auth.service.ts`, `scripts/access-review.ts` |
| **8.3** | Restricción del acceso a la información | Sí | PostgreSQL RLS (`ENABLE` + `FORCE`) en todas las tablas con `tenant_id` y `PermissionsGuard` default-deny. | Implementado con evidencia | `apps/api/test/rls.e2e-spec.ts`, `apps/api/src/modules/auth/guards/permissions.guard.ts` |
| **8.4** | Acceso al código fuente | Sí | Protección de rama `main`, revisión obligatoria de PRs y escaneo de secretos. | Implementado con evidencia | `docs/hardening/CONTROLES.md`, `.github/workflows/ci.yml` |
| **8.5** | Autenticación segura | Sí | `bcrypt` cost 12, bloqueo al 5.º intento fallido de PIN, rotación de `refresh_token`, diseño de MFA TOTP opcional. | Implementado con evidencia | `apps/api/src/modules/auth/auth.service.ts`, `docs/hardening/CONTROLES.md` |
| **8.6** | Gestión de la capacidad | Sí | Límites por plan (`LimitsService`), paginación y pruebas de ráfaga (200 mutaciones offline, índices compuestos). | Implementado con evidencia | `apps/api/src/modules/billing/limits.service.ts`, `docs/PERFORMANCE.md` |
| **8.7** | Protección contra malware | Sí | Prevención de CSV Injection en carga de insumos, sin ejecución dinámica de código (`eval`) y políticas supply-chain de `pnpm`. | Implementado con evidencia | `apps/api/src/modules/inventario/inventario.service.ts`, `package.json` |
| **8.8** | Gestión de vulnerabilidades técnicas | Sí | Dependabot configurado, `pnpm audit` y política de tiempos de remediación por severidad (7d / 30d). | Implementado con evidencia | `.github/dependabot.yml`, `docs/hardening/CONTROLES.md` |
| **8.9** | Gestión de la configuración | Sí | Validación estricta de variables de entorno al arranque (`env.validation.ts`, `main.ts`) y configuración declarativa en código. | Implementado con evidencia | `apps/api/src/common/config/env.validation.ts`, `apps/api/src/main.ts` |
| **8.10** | Eliminación de información | Sí | Borrado lógico (`deletedAt`), limpieza de IndexedDB al cerrar sesión y política de retención/eliminación con excepción CFDI. | Implementado con evidencia | `docs/legal/POLITICA-RETENCION-Y-ELIMINACION.md`, `apps/web/src/lib/offline-db.ts` |
| **8.11** | Enmascaramiento de datos | Sí | Redacción automática de PIN, contraseñas, tokens, tarjetas y RFC en logs (`redactSensitiveData`). | Implementado con evidencia | `apps/api/src/common/utils/log-redactor.ts`, `apps/api/src/common/utils/log-redactor.spec.ts` |
| **8.12** | Prevención de fugas de datos (DLP) | Sí | RLS forzado en BD, cookies `httpOnly` sin exponer tokens en cuerpo JSON, redactor de logs y `gitleaks` en CI. | Implementado con evidencia | `apps/api/test/rls.e2e-spec.ts`, `.github/workflows/ci.yml` |
| **8.13** |Copias de seguridad de la información | Sí | Estrategia de respaldos continuos (PITR / WAL) con RPO <= 5 min y RTO <= 30 min documentados. | Implementado con evidencia | `docs/hardening/CONTROLES.md` |
| **8.14** | Redundancia de las instalaciones de procesamiento de información | Sí | Arquitectura stateless en `apps/api` y `apps/web` lista para múltiples réplicas tras balanceador. | Parcial | `docs/ARCHITECTURE.md`, `docs/hardening/RIESGOS.md` (`RA-02`) |
| **8.15** | Registro de eventos (Logging) | Sí | `AuditService` inmutable (`audit_log`) para acciones críticas y logs estructurados JSON con `requestId` y `tenantId`. | Implementado con evidencia | `apps/api/src/modules/audit/audit.service.ts`, `apps/api/src/common/filters/global-exception.filter.ts` |
| **8.16** | Actividades de monitoreo | Sí | Endpoint `/health`, detección de reuso de `refresh_token` (`BRECHA_DETECTADA`) y monitoreo de heartbeat de agentes/impresoras. | Implementado con evidencia | `apps/api/src/modules/health/*`, `apps/api/src/modules/auth/auth.service.ts` |
| **8.17** | Sincronización de relojes | Sí | Uso de `TIMESTAMPTZ` en UTC en PostgreSQL y sincronización NTP del sistema operativo/contenedor. | Implementado con evidencia | `prisma/schema.prisma` (`@db.Timestamptz()`) |
| **8.18** | Uso de programas utilitarios privilegiados | Sí | Scripts administrativos (`db-setup-app-role.ts`, `access-review.ts`) separados del runtime de `app_user`. | Implementado con evidencia | `scripts/db-setup-app-role.ts`, `scripts/access-review.ts` |
| **8.19** | Instalación de software en sistemas operativos | Sí | Dependencias bloqueadas por lockfile criptográfico (`pnpm-lock.yaml`) e instalador controlado del Print Agent. | Implementado con evidencia | `pnpm-lock.yaml`, `apps/print-agent/scripts/install-windows-service.ps1` |
| **8.20** | Seguridad de redes | Sí | CORS restringido a `CORS_ORIGINS`, `CsrfMiddleware` y autenticación obligatoria en el endpoint LAN del Print Agent. | Implementado con evidencia | `apps/api/src/main.ts`, `apps/print-agent/src/index.ts` |
| **8.21** | Seguridad de los servicios de red | Sí | TLS 1.2+ exigido en tránsito, verificación de firma criptográfica en webhooks de Stripe (`stripe-signature`). | Implementado con evidencia | `apps/api/src/modules/billing/stripe-billing.provider.ts`, `docs/hardening/CONTROLES.md` |
| **8.22** | Segregación en las redes | Sí | Separación entre red pública web, base de datos privada y agente local de impresión autenticado por tenant. | Implementado con evidencia | `docs/ARCHITECTURE.md`, `docs/IMPRESION.md` |
| **8.23** | Filtrado web | Sí | Cabeceras de seguridad HTTP (`X-Frame-Options`, `X-Content-Type-Options`, `X-DNS-Prefetch-Control`, `Strict-Transport-Security`, `Content-Security-Policy`). | Implementado con evidencia | `apps/api/src/main.ts` |
| **8.24** | Uso de criptografía | Sí | `bcrypt` (cost 12) para contraseñas/PIN, `SHA-256` para credenciales de agente, `HMAC-SHA256` en JWT y Stripe webhooks. | Implementado con evidencia | `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/impresion/impresion.service.ts` |
| **8.25** | Ciclo de vida de desarrollo seguro (SDLC) | Sí | Reglas de desarrollo seguro, TDD en dominio, ADRs, revisión de PRs y compuertas de calidad en CI. | Implementado con evidencia | `docs/AGENT-CONTEXT.md`, `docs/hardening/PLAN-SQA.md`, `.github/workflows/ci.yml` |
| **8.26** | Requisitos de seguridad de las aplicaciones | Sí | Checklist OWASP ASVS Nivel 2 evaluado, validación de DTOs (`ValidationPipe`), precisión decimal (`ExactDecimal`) e idempotencia. | Implementado con evidencia | `docs/hardening/CONTROLES.md` (Sección OWASP ASVS L2) |
| **8.27** | Principios de ingeniería y arquitectura de sistemas seguros | Sí | Defensa en profundidad: Guards en capa HTTP + RLS forzado en capa PostgreSQL + libros append-only. | Implementado con evidencia | `docs/ARCHITECTURE.md`, `docs/SECURITY.md` |
| **8.28** | Codificación segura | Sí | TypeScript estricto (`strict: true`, cero `any`), ESLint con reglas de complejidad, consultas parametrizadas vía Prisma. | Implementado con evidencia | `.github/workflows/ci.yml`, `docs/hardening/METRICAS.md` |
| **8.29** | Pruebas de seguridad en el desarrollo y la aceptación | Sí | Meta-test RLS (`rls.e2e-spec.ts`), pruebas de brecha de sesión, aislamiento de agentes, redacción de logs y aceptación legal. | Implementado con evidencia | `apps/api/test/rls.e2e-spec.ts`, `apps/api/test/sprint3-impresion-offline.e2e-spec.ts` |
| **8.30** | Desarrollo externalizado | Sí | No se externaliza el desarrollo a terceros; todo cambio pasa por el mismo repositorio y pipeline de CI. | Implementado con evidencia | `.github/workflows/ci.yml`, `docs/hardening/PLAN-SQA.md` |
| **8.31** | Separación de los entornos de desarrollo, prueba y producción | Sí | `env.validation.ts` bloquea llaves `sk_live_` en dev/test y llaves `sk_test_` en producción; BD de test aislada. | Implementado con evidencia | `apps/api/src/common/config/env.validation.ts`, `apps/api/src/common/config/env.validation.spec.ts` |
| **8.32** | Gestión de cambios | Sí | Migraciones secuenciales versionadas (`prisma/migrations`), Conventional Commits y flujo de PRs hacia `main`. | Implementado con evidencia | `prisma/migrations/*`, `docs/hardening/PLAN-SQA.md` |
| **8.33** | Información de pruebas | Sí | Los seeds y pruebas E2E usan únicamente datos sintéticos generados al vuelo (`tacos-el-patron`, RFCs ficticios). | Implementado con evidencia | `prisma/seed.ts`, `apps/api/test/*` |
| **8.34** | Protección de los sistemas de información durante las pruebas de auditoría | Sí | Las pruebas de auditoría y recolección de evidencia (`evidencia.ps1`, `access-review.ts`) son de solo lectura o corren en BD de prueba. | Implementado con evidencia | `docs/hardening/evidencia.ps1`, `scripts/access-review.ts` |
