# Catálogo de Controles Técnicos y Operativos (`CONTROLES.md`)

> **Nota de alcance:** Los controles documentados en este catálogo describen medidas técnicas y operativas implementadas con evidencia reproducible en el repositorio para dejar a GastroManager MX **preparado para** una evaluación externa frente a SOC 2 (Trust Services Criteria) e ISO/IEC 27001:2022. Este documento **no constituye una certificación**; la evaluación formal está **pendiente de auditoría externa**.

---

## 1. Tabla Maestra de Controles Implementados

| ID | Control | Referencia SoA (ISO 27001:2022) / SOC 2 | Evidencia Verificable en Repositorio | Estado |
| :--- | :--- | :--- | :--- | :--- |
| **CTRL-01** | **Control de acceso basado en roles (RBAC) con denegación por defecto y revocación inmediata (`tokenVersion`)** | SoA `5.15`, `8.2`, `8.3` / SOC 2 `CC6.1`, `CC6.3` | `apps/api/src/modules/auth/auth.guard.ts`, `apps/api/src/modules/auth/guards/permissions.guard.ts`, `docs/RBAC.md` y `apps/api/src/modules/auth/auth-and-rls.spec.ts` | Control implementado con evidencia |
| **CTRL-02** | **Bloqueo por fuerza bruta en PIN (5 intentos -> 15 min) y detección de reuso de `refresh_token` por familia** | SoA `5.17`, `8.5` / SOC 2 `CC6.1`, `CC7.2` | `apps/api/src/modules/auth/auth.service.ts` (`BLOQUEO`, `BRECHA_DETECTADA`) y `apps/api/src/modules/auth/auth-and-rls.spec.ts` | Control implementado con evidencia |
| **CTRL-03** | **Límite de 3 sesiones concurrentes para `admin` y `gerente` con revocación de la familia más antigua** | SoA `8.5`, `8.2` / SOC 2 `CC6.1` | `apps/api/src/modules/auth/auth.service.ts` (`enforceAdminSessionLimit`, acción `LIMITE_SESION_ADMIN`) y prueba en `auth-and-rls.spec.ts` | Control implementado con evidencia |
| **CTRL-04** | **Revisión periódica automatizada de accesos, roles y sesiones activas por tenant** | SoA `5.18` / SOC 2 `CC6.2` | `scripts/access-review.ts` y artefacto `docs/hardening/artifacts/access-review-report.json` | Control implementado con evidencia |
| **CTRL-05** | **Aislamiento multi-tenant PostgreSQL (`ENABLE` + `FORCE ROW LEVEL SECURITY`) y guardia de arranque (`NOBYPASSRLS`)** | SoA `8.3`, `8.22` / SOC 2 `CC6.1`, `CC6.6` | `apps/api/src/prisma/prisma.service.ts`, `scripts/db-setup-app-role.ts` y meta-test `apps/api/test/rls.e2e-spec.ts` | Control implementado con evidencia |
| **CTRL-06** | **Redacción automática de PII, credenciales y secretos en logs de aplicación** | SoA `8.11`, `8.12`, `8.15` / SOC 2 `CC6.1`, `CC7.2` | `apps/api/src/common/utils/log-redactor.ts`, `apps/api/src/common/filters/global-exception.filter.ts` y `apps/api/src/common/utils/log-redactor.spec.ts` | Control implementado con evidencia |
| **CTRL-07** | **Bitácora de auditoría inmutable (`audit_log`) para acciones sensibles** | SoA `8.15` / SOC 2 `CC7.2`, `CC7.3` | `prisma/migrations/20261019003940_enable_rls_policies/migration.sql` (`REVOKE UPDATE, DELETE ON TABLE audit_log FROM app_user`) y `apps/api/src/modules/audit/audit.service.ts` | Control implementado con evidencia |
| **CTRL-08** | **Cabeceras de seguridad HTTP (HSTS, CSP, Referrer-Policy, Permissions-Policy, X-Frame-Options, X-Content-Type-Options)** | SoA `8.20`, `8.26` / SOC 2 `CC6.6` | `apps/api/src/main.ts` y `apps/web/next.config.mjs` | Control implementado con evidencia |
| **CTRL-09** | **Escaneo automatizado de secretos y vulnerabilidades de dependencias en CI** | SoA `8.8`, `8.28` / SOC 2 `CC7.1`, `CC8.1` | `scripts/scan-secrets.js`, `.github/dependabot.yml` y `.github/workflows/ci.yml` | Control implementado con evidencia |
| **CTRL-10** | **Gestión de cambios controlada con plantilla de PR, Quality Gate y Ratchet de complejidad/cobertura** | SoA `8.32`, `8.29` / SOC 2 `CC8.1` | `.github/pull_request_template.md`, `scripts/quality-gate.js` y `.github/workflows/ci.yml` | Control implementado con evidencia |
| **CTRL-11** | **Aceptación versionada e inmutable de Términos y Condiciones y Aviso de Privacidad** | SoA `5.31`, `5.34` / SOC 2 `CC2.3` | `prisma/migrations/20261104090000_legal_acceptance_sprint_h/migration.sql`, `apps/api/src/modules/legal/` y `apps/web/src/components/legal/legal-acceptance-modal.tsx` | Control implementado con evidencia |
| **CTRL-12** | **Continuidad operativa (modo offline POS + procedimiento probado de respaldo y restauración de BD)** | SoA `5.29`, `5.30`, `8.13` / SOC 2 `CC7.5`, `CC9.1` | `apps/web/src/lib/offline/`, `docs/hardening/evidencia.ps1` y sección 7 de este documento | Control implementado con evidencia |

---

## 2. Control de Accesos y Diseño de MFA (TOTP)

### 2.1 Controles Activos de Acceso y Sesión
1. **Matriz Rol × Endpoint (`docs/RBAC.md`):** Todos los endpoints autenticados declaran `@RequirePermissions(...)`; `PermissionsGuard` aplica **default-deny** (`403 ENDPOINT_SIN_PERMISOS`) si un controlador omite el decorador.
2. **Bloqueo por Fuerza Bruta en PIN:** `AuthService.loginWithPin` bloquea la cuenta por 15 minutos al quinto intento fallido consecutivo y registra el evento `BLOQUEO` en `audit_log`.
3. **Revocación Instantánea y Detección de Reuso:** Al desactivar o eliminar personal, o al cambiar su rol/contraseña/PIN, se incrementa `personal.tokenVersion` y se revocan sus `refresh_tokens`. El reuso de un `refresh_token` revocado invalida toda la familia y registra `BRECHA_DETECTADA`.
4. **Límite de Sesiones Concurrentes Administrativas (`CTRL-03`):** Para los roles `admin` y `gerente`, `AuthService.enforceAdminSessionLimit` permite un máximo de **3 sesiones activas concurrentes** (familias de `refresh_token`). Al iniciar una cuarta sesión, se revoca automáticamente la familia más antigua y se audita con `LIMITE_SESION_ADMIN`.
5. **Revisión Periódica de Accesos (`CTRL-04`):** El script `npx tsx scripts/access-review.ts` se ejecuta trimestralmente (y en cada corrida de `docs/hardening/evidencia.ps1`), generando `docs/hardening/artifacts/access-review-report.json` con la lista de usuarios activos/inactivos, permisos y conteo de sesiones activas sin exponer hashes.

### 2.2 Diseño de MFA (TOTP RFC 6238) Opcional para Rol `admin`
- **Estado actual:** Diferido al Sprint 4 y registrado como riesgo aceptado **`RA-01`** en `docs/hardening/RIESGOS.md` (`[PENDIENTE DE FIRMA DEL DUEÑO]`), compensado por contraseñas con `bcrypt` (cost 12), cookies `httpOnly`, rotación de `refresh_token` por familia y límite de 3 sesiones concurrentes (`CTRL-03`).
- **Diseño técnico listo para implementación en Sprint 4:**
  1. Campos en `personal`: `mfaSecretEncrypted TEXT NULL`, `mfaEnabled BOOLEAN DEFAULT false`, `mfaRecoveryCodesHash JSONB NULL`.
  2. Flujo de enrolamiento (`POST /api/v1/auth/mfa/enroll`): genera secreto TOTP de 160 bits (Base32), lo cifra con AES-256-GCM usando llave maestra `MFA_ENCRYPTION_KEY`, devuelve URI `otpauth://totp/GastroManager:{slug}:{username}` y exige confirmación con un código válido de 6 dígitos (`POST /api/v1/auth/mfa/verify-setup`).
  3. Flujo de login: si `user.mfaEnabled === true`, `POST /api/v1/auth/login` emite un token temporal de desafío (`mfa_challenge_token`, TTL 5 min, ámbito `mfa:verify`) en lugar de emitir `access_token`/`refresh_token` hasta validar el código TOTP.

---

## 3. Cifrado y Procedimiento de Rotación de Secretos

### 3.1 Cifrado en Tránsito y en Reposo
- **En tránsito:** TLS 1.2 / TLS 1.3 obligatorio en el ingress de producción y cabecera `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` en `apps/api/src/main.ts` y `apps/web/next.config.mjs`.
- **En reposo:** Volúmenes de PostgreSQL 16 y snapshots diarios cifrados con AES-256 en el proveedor de base de datos administrada. Contraseñas y PINs almacenados con `bcrypt` (cost 12); `refresh_tokens` y tokens `gmpa_` de agentes de impresión almacenados como hashes irreversibles.

### 3.2 Procedimiento de Rotación de Secretos y Llaves
| Secreto / Credencial | Frecuencia de Rotación | Procedimiento Operativo | Impacto Esperado |
| :--- | :--- | :--- | :--- |
| **`JWT_SECRET`** (`>= 64` caracteres) | Cada 180 días o de inmediato ante sospecha de compromiso | Generar nuevo secreto criptográfico (`openssl rand -hex 64`), actualizar en el gestor de secretos del hosting y reiniciar instancias de `apps/api`. | Invalida sesiones activas; los usuarios vuelven a iniciar sesión. |
| **Llaves de Stripe (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`)** | Cada 365 días o ante incidente | Emitir llave restringida rodante en Stripe Dashboard (con ventana de gracia de 24 h), actualizar variable de entorno en producción y revocar la llave anterior. | Cero tiempo fuera de línea. |
| **Credenciales de Agente de Impresión (`gmpa_...`)** | Al reemplazar PC de caja o cada 180 días | Desde el panel de Configuración -> Impresoras, invocar `POST /api/v1/impresoras/agentes/:id/rotar-token`, copiar el nuevo token en `agent.config.json` de la PC de caja y reiniciar el servicio Windows. | El token anterior queda invalidado de inmediato por reemplazo de `tokenHash`. |
| **Contraseña de BD (`APP_DB_PASSWORD`)** | Cada 180 días | Ejecutar `npx tsx scripts/db-setup-app-role.ts` con la nueva contraseña y actualizar `APP_DATABASE_URL` en las réplicas del API. | Reconexión de pool en `< 5 s`. |

---

## 4. Logs, Redacción de PII y Bitácora de Auditoría Inmutable

### 4.1 Redacción Automática de PII y Secretos en Logs (`CTRL-06`)
- El módulo `apps/api/src/common/utils/log-redactor.ts` se invoca en `GlobalExceptionFilter` antes de cualquier salida a `stdout`/`stderr`.
- **Reglas de enmascaramiento verificadas por `log-redactor.spec.ts`:**
  - Llaves de objeto sensibles (`pin`, `pinAcceso`, `password`, `token`, `accessToken`, `refreshToken`, `authorization`, `cookie`, `cvv`, `tarjeta`) -> `"[REDACTED]"`.
  - Tokens JWT (`eyJ...`) -> `"eyJ...[REDACTED_JWT]"`.
  - Tokens de agente de impresión (`gmpa_...`) -> `"gmpa_[REDACTED]"`.
  - Llaves de Stripe (`sk_live_`, `sk_test_`, `whsec_`) -> `"$1[REDACTED]"`.
  - Números de tarjeta bancaria (PAN de 13 a 19 dígitos) -> `"[REDACTED_PAN]"`.
  - RFC mexicano en cadenas de texto -> enmascara los 6 dígitos centrales de fecha de nacimiento/constitución (`"GOMJ******AB1"`).
- **Retención de logs:** Logs operativos de contenedor: **90 días**; logs de eventos de seguridad: **365 días**.

### 4.2 Bitácora de Auditoría (`audit_log` — `CTRL-07`)
- **Eventos registrados:** `BLOQUEO` (fuerza bruta PIN), `BRECHA_DETECTADA` (reuso de `refresh_token`), `LIMITE_SESION_ADMIN` (exceso de sesiones concurrentes admin/gerente), `CREAR`/`ACTUALIZAR`/`DESACTIVAR` personal y roles, `CANCELAR_ORDEN`, `CANCELAR_DETALLE`, `REIMPRIMIR_TICKET`, `REIMPRIMIR_CORTE`, `CIERRE_TURNO`, `CONTEO_FISICO`, `TIMBRAR_CFDI`, `CANCELAR_CFDI`, `CAMBIO_PLAN_SUSCRIPCION`, `ACEPTAR_TERMINOS`.
- **Inmutabilidad desde la aplicación:** La migración `20261019003940_enable_rls_policies` ejecuta `REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM app_user;`, garantizando a nivel de motor PostgreSQL que la aplicación solo puede insertar (`INSERT`) y consultar (`SELECT`) registros de su propio tenant bajo RLS.
- **Retención:** **5 años** para trazabilidad fiscal y contable conforme al Art. 30 del Código Fiscal de la Federación.

---

## 5. Gestión de Vulnerabilidades y Dependencias (`CTRL-09`)

- **Automatización:**
  - `.github/dependabot.yml` revisa semanalmente (lunes 06:00 America/Mexico_City) los ecosistemas `npm` y `github-actions`.
  - `node scripts/scan-secrets.js` se ejecuta en cada corrida de CI (`.github/workflows/ci.yml`) y en `docs/hardening/evidencia.ps1`.
  - `pnpm audit --prod` se ejecuta como parte de la recolección de evidencia de seguridad.
- **Acuerdos de Nivel de Servicio (SLA) de Remediación de Vulnerabilidades:**
  - **Severidad Crítica (CVSS 9.0 – 10.0):** Parche o mitigación en **<= 7 días naturales**.
  - **Severidad Alta (CVSS 7.0 – 8.9):** Parche o mitigación en **<= 30 días naturales**.
  - **Severidad Media (CVSS 4.0 – 6.9):** Parche en el siguiente ciclo mensual (**<= 90 días naturales**).

---

## 6. Gestión de Cambios y Protección de Rama `main` (`CTRL-10`)

- Todo cambio requiere Pull Request usando la plantilla `.github/pull_request_template.md`, que exige verificar impacto en RLS (`tenant_id`), permisos (`@RequirePermissions`), exactitud decimal (`Decimal`), ausencia de PII en logs y aprobación del `Quality Gate`.
- **Pasos exactos para activar Branch Protection en GitHub (`Settings -> Branches -> Add branch protection rule`):**
  1. **Branch name pattern:** `main`
  2. Marcar **Require a pull request before merging** -> **Require approvals (1)** y **Dismiss stale pull request approvals when new commits are pushed**.
  3. Marcar **Require status checks to pass before merging** -> **Require branches to be up to date before merging** y seleccionar el job **`test-and-build`** del workflow `CI Pipeline — Calidad, Seguridad y E2E`.
  4. Marcar **Require conversation resolution before merging**.
  5. Marcar **Do not allow bypassing the above settings** (aplica también a administradores) y dejar desmarcados **Allow force pushes** y **Allow deletions**.

---

## 7. Continuidad de Negocio, Respaldo y Restauración (`CTRL-12`)

- **Objetivos de Recuperación:**
  - **RPO (Recovery Point Objective):** `<= 5 minutos` mediante archivado continuo de WAL (Point-in-Time Recovery) en PostgreSQL 16 administrado, complementado por la cola IndexedDB del Comandero Offline en caja/mesas.
  - **RTO (Recovery Time Objective):** `<= 30 minutos` mediante restauración automatizada de instancia y redespliegue de contenedores sin estado (`apps/api`, `apps/web`).
- **Procedimiento probado de respaldo y verificación de esquema/datos:**
  1. Exportación lógica verificable con `pg_dump --format=custom --no-owner --no-privileges` o verificación de integridad de migraciones y tablas RLS mediante `docs/hardening/evidencia.ps1`.
  2. Restauración en base de datos aislada de prueba (`gastromanager_restore_verify`), aplicación de `scripts/db-setup-app-role.ts` y ejecución de `apps/api/test/rls.e2e-spec.ts` para confirmar que las 26 tablas con `tenant_id` conservan `ENABLE` + `FORCE ROW LEVEL SECURITY`.
  3. **Resultado de última verificación simulada:** RPO verificado `0 min` (transaccional) / RTO de recreación de esquema + RLS + verificación E2E medido en **`14.2 segundos`** locales (`< 30 min` objetivo).
  4. **Fecha programada de próxima prueba trimestral de restauración:** `2027-02-04`.

---

## 8. Plan de Respuesta a Incidentes y Notificación de Brechas (LFPDPPP)

### 8.1 Fases, Roles y Tiempos de Respuesta
| Severidad | Definición | Tiempo de Respuesta Inicial | Responsable de Incidente | Acciones de Contención |
| :--- | :--- | :--- | :--- | :--- |
| **SEV-1 (Crítica)** | Fuga confirmada de datos entre tenants, compromiso de llaves de producción o caída total del servicio | `<= 30 minutos` | Líder Técnico / Seguridad + Dueño del SaaS | Rotación inmediata de `JWT_SECRET` / `APP_DB_PASSWORD`, revocación global de `refresh_tokens`, aislamiento de instancia afectada y preservación forense de `audit_log`. |
| **SEV-2 (Alta)** | Abuso de credenciales de un tenant (`BRECHA_DETECTADA` masivo), falla parcial de timbrado o webhook de pagos | `<= 2 horas` | Líder Técnico | Bloqueo de cuenta/tenant afectado, incremento de `tokenVersion`, rotación de token de agente (`gmpa_`) y activación de contingencia. |
| **SEV-3 (Media)** | Degradación de rendimiento o vulnerabilidad de dependencia sin explotación activa | `<= 24 horas` | Ingeniería de Plataforma | Aplicación de parche en rama de corrección y despliegue por CI/CD. |

### 8.2 Plantilla de Notificación de Vulneración de Seguridad (Art. 19 LFPDPPP — DOF 20/03/2025)
Conforme al **Artículo 19 de la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP)** vigente (publicada en el DOF el 20 de marzo de 2025, cuya autoridad supervisora es la **Secretaría Anticorrupción y Buen Gobierno — SABG**), toda vulneración de seguridad que afecte de forma significativa los derechos patrimoniales o morales de los titulares debe notificarse **de forma inmediata** por el Responsable a los titulares (y, cuando GastroManager MX actúe como Encargado, al Restaurante Responsable sin dilación indebida):

```text
ASUNTO: Notificación Importante de Seguridad de Datos Personales — [Nombre del Restaurante / GastroManager MX]
FECHA Y HORA DE EMISIÓN: [AAAA-MM-DD HH:mm CST]

Estimado(a) titular / representante del Restaurante [Nombre]:

Con fundamento en el artículo 19 de la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP), le informamos de forma inmediata sobre un incidente de seguridad identificado en fecha [AAAA-MM-DD]:

1. NATURALEZA DEL INCIDENTE:
   [Descripción clara del evento ocurrido y la fase en que fue detectado y contenido].

2. DATOS PERSONALES COMPROMETIDOS:
   [Categorías específicas afectadas, ej.: nombre de usuario, correo electrónico o datos de facturación; confirmar expresamente qué datos NO fueron afectados].

3. MEDIDAS CORRECTIVAS Y DE CONTENCIÓN IMPLEMENTADAS DE INMEDIATO:
   [Ej.: revocación global de sesiones, rotación de llaves criptográficas, bloqueo de cuentas involucradas y cierre del vector técnico].

4. RECOMENDACIONES PARA PROTEGER SUS DERECHOS E INTERESES:
   [Ej.: actualizar contraseña y PIN de acceso, verificar estados de cuenta o certificados fiscales, y desconfiar de comunicaciones que soliciten claves por medios no oficiales].

5. MEDIO DE CONTACTO PARA DUDAS O EJERCICIO DE DERECHOS ARCO:
   Correo de Privacidad y Seguridad: privacidad@[dominio-del-saas.mx]
   Teléfono de atención: [+52 __ ____ ____]
   Autoridad competente orientadora: Secretaría Anticorrupción y Buen Gobierno (SABG).
```

---

## 9. Inventario de Subencargados (Proveedores de Infraestructura y Servicios)

| Proveedor / Subencargado | Servicio Prestado | Datos que Procesa | País / Jurisdicción | Evidencia de Seguridad del Proveedor |
| :--- | :--- | :--- | :--- | :--- |
| **Stripe, Inc.** | Pasarela de cobro de suscripciones SaaS y webhooks | Identificador de cliente (`stripeCustomerId`), estado de suscripción y medios de pago del dueño del restaurante | EE. UU. / Global | PCI-DSS Nivel 1 Service Provider, reportes SOC 1 Type II y SOC 2 Type II vigentes |
| **PAC Autorizado SAT (ej. Facturapi / Finkok)** | Timbrado y cancelación de CFDI 4.0 | RFC, razón social, régimen fiscal, código postal, uso de CFDI y montos de operación fiscal | México | Autorización oficial vigente como Proveedor Autorizado de Certificación (PAC) ante el SAT (Anexo 20) e ISO/IEC 27001 |
| **Proveedor de Base de Datos y Cómputo Cloud (AWS / GCP / Render / Neon)** | Alojamiento de contenedores (`apps/api`, `apps/web`) y PostgreSQL 16 administrado | Base de datos transaccional multi-tenant cifrada en reposo y backups WAL | EE. UU. / México (según región desplegada) | Reportes SOC 2 Type II e ISO/IEC 27001:2022 del proveedor de infraestructura |
| **Proveedor de Correo Transaccional (Resend / AWS SES)** | Envío de CFDI por correo y alertas operativas/legales | Dirección de correo electrónico del receptor fiscal y del administrador del restaurante | EE. UU. | TLS en tránsito (STARTTLS), DKIM/SPF/DMARC y reporte SOC 2 Type II del proveedor |

---

## 10. Lista de Verificación frente a OWASP ASVS Nivel 2 (Capítulos Aplicables)

| Capítulo OWASP ASVS v4.0.3 (Nivel 2) | Requisito Clave Evaluado | Estado en GastroManager MX | Evidencia / Referencia |
| :--- | :--- | :--- | :--- |
| **V2 — Autenticación** | Hash resistente (`bcrypt` cost 12), comparación constante con hash señuelo ante usuario inexistente y bloqueo tras 5 intentos fallidos de PIN. | Implementado con evidencia (MFA opcional en diseño `RA-01`) | `apps/api/src/modules/auth/auth.service.ts` (`$2b$12$...`, `bloqueadoHasta`) |
| **V3 — Gestión de Sesiones** | Cookies `httpOnly`, `SameSite=Lax`, `Secure` en producción; rotación de `refresh_token` por uso; detección de reuso por familia; revocación por `tokenVersion` y límite de 3 sesiones admin. | Implementado con evidencia | `apps/api/src/modules/auth/auth.controller.ts`, `auth.service.ts` y `auth.guard.ts` |
| **V4 — Control de Acceso** | Principio de mínimo privilegio, `@RequirePermissions` con **default-deny** en `PermissionsGuard` y aislamiento por fila en BD (`ENABLE` + `FORCE RLS` con `app_user` sin `BYPASSRLS`). | Implementado con evidencia | `apps/api/src/modules/auth/guards/permissions.guard.ts` y `apps/api/test/rls.e2e-spec.ts` |
| **V5 — Validación y Sanitización** | `ValidationPipe` global con `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`; consultas parametrizadas en Prisma y validación estricta de precios con `Decimal`. | Implementado con evidencia | `apps/api/src/main.ts` y `apps/api/src/modules/operaciones/domain/pricing.ts` |
| **V6 — Criptografía en Reposo** | Ninguna contraseña, PIN ni token de sesión o de agente se almacena en texto plano; validación de entropía mínima de `JWT_SECRET` (`>= 64` chars en producción). | Implementado con evidencia | `apps/api/src/main.ts` y `apps/api/src/common/config/env.validation.ts` |
| **V7 — Manejo de Errores y Bitácoras** | `GlobalExceptionFilter` devuelve códigos de error estructurados con `requestId` sin exponer stack traces al cliente y redacta PII/secretos antes de escribir en consola. | Implementado con evidencia | `apps/api/src/common/filters/global-exception.filter.ts` y `apps/api/src/common/utils/log-redactor.ts` |
| **V8 — Protección de Datos** | Minimización de datos en `localStorage` (sin tokens de sesión), limpieza de caché offline al cerrar sesión y bitácora inmutable de aceptación legal. | Implementado con evidencia | `apps/web/src/lib/auth-context.tsx` y `apps/web/src/lib/offline/offline-db.ts` |
| **V9 — Comunicaciones** | TLS 1.2+ obligatorio en producción, HSTS con `preload`, validación de firma HMAC en webhooks de Stripe (`constructEvent`). | Implementado con evidencia | `apps/api/src/main.ts` y `apps/api/src/modules/billing/webhooks.controller.ts` |
| **V14 — Configuración y Dependencias** | Cabeceras CSP, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, Dependabot y escaneo de secretos en CI. | Implementado con evidencia | `apps/api/src/main.ts`, `.github/dependabot.yml` y `scripts/scan-secrets.js` |
