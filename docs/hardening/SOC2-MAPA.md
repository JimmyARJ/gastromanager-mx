# Mapa de Controles frente a SOC 2 (Trust Services Criteria — Seguridad CC1 a CC9)

> **Aviso importante:** Este documento mapea los controles técnicos y operativos de **GastroManager MX** frente a los **Trust Services Criteria (TSC) de AICPA para Seguridad (Common Criteria CC1 a CC9)** con fines de **preparación para auditoría**. GastroManager MX **no cuenta con un informe SOC 2 Tipo I ni Tipo II emitido por un auditor CPA independiente**.

---

## 1. Resumen de Cobertura por Serie (Common Criteria CC1 – CC9)

| Serie TSC | Nombre de la Categoría | Criterios Evaluados | Controles con Evidencia en Repo | Brechas Operativas / Observación Requerida |
|---|---|:---:|:---:|---|
| **CC1** | Entorno de Control (Control Environment) | `CC1.1` – `CC1.5` | 5 / 5 | Requiere firma autógrafa/electrónica del dueño en riesgos aceptados y evidencia de evaluaciones periódicas de RR.HH. |
| **CC2** | Comunicación e Información (Communication & Information) | `CC2.1` – `CC2.3` | 3 / 3 | Documentación técnica, SLA, T&C y avisos de privacidad listos; requiere revisión final de abogado antes de publicación. |
| **CC3** | Evaluación de Riesgos (Risk Assessment) | `CC3.1` – `CC3.4` | 4 / 4 | Matriz de 13 escenarios (incluyendo fraude/manipulación de precios y fuga multi-tenant) documentada en `RIESGOS.md`. |
| **CC4** | Monitoreo de Controles (Monitoring Activities) | `CC4.1` – `CC4.2` | 2 / 2 | CI automatizado + auditoría interna simulada (`AUDITORIA-INTERNA.md`); para Tipo II requiere 3–6 meses de registros continuos. |
| **CC5** | Actividades de Control (Control Activities) | `CC5.1` – `CC5.3` | 3 / 3 | Políticas desplegadas en código (RLS, Guards, Linter, Ratchet de cobertura, Gitleaks). |
| **CC6** | Controles de Acceso Lógico y Físico (Logical & Physical Access) | `CC6.1` – `CC6.8` | 8 / 8 | RLS forzado, RBAC default-deny, rotación JWT, límite de sesiones concurrentes admin, revocación por `tokenVersion`, TLS 1.2+. |
| **CC7** | Operaciones del Sistema (System Operations) | `CC7.1` – `CC7.5` | 5 / 5 | Detección de anomalías (`BRECHA_DETECTADA`, `BLOQUEO`), redacción de logs, plan de respuesta a incidentes y RPO/RTO. |
| **CC8** | Gestión de Cambios (Change Management) | `CC8.1` | 1 / 1 | Migraciones inmutables, CI obligatorio (`lint`, `typecheck`, `test`, `rls.e2e-spec.ts`), guía de protección de rama `main`. |
| **CC9** | Mitigación de Riesgos y Proveedores (Risk Mitigation & Vendors) | `CC9.1` – `CC9.2` | 2 / 2 | Modo Offline resiliente, gating seguro en Stripe y evaluación de subencargados críticos. |

---

## 2. Mapa Detallado por Criterio (CC1 a CC9)

### CC1 — Entorno de Control
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC1.1** | Compromiso con la integridad y valores éticos. | Código de conducta operativa, Política de Uso Aceptable y prohibición técnica de alterar montos cobrados o registros de auditoría (`REVOKE UPDATE, DELETE` en `audit_log`). | `docs/legal/POLITICA-USO-ACEPTABLE.md`, `docs/SECURITY.md` | Formalizar firma de aceptación de políticas por cada empleado interno de la empresa SaaS. |
| **CC1.2** | Supervisión de la dirección sobre el control interno. | Registro de decisiones de arquitectura (`docs/adr/*`) y tabla de riesgos aceptados con revisión semestral por el dueño. | `docs/hardening/RIESGOS.md`, `docs/adr/0001` a `0005` | Recabar firma del dueño en la sección 2 de `docs/hardening/RIESGOS.md`. |
| **CC1.3** | Estructura, autoridad y responsabilidades definidas. | Segregación de roles técnicos y operativos (`docs/RBAC.md`) y asignación de responsables en el Plan SQA (`PLAN-SQA.md`). | `docs/RBAC.md`, `docs/hardening/PLAN-SQA.md` | Ninguna en diseño; mantener organigrama actualizado conforme crezca el equipo. |
| **CC1.4** | Compromiso con la competencia técnica. | Estándares estrictos de ingeniería (`docs/AGENT-CONTEXT.md`), TypeScript estricto y verificación automatizada en CI. | `docs/AGENT-CONTEXT.md`, `.github/workflows/ci.yml` | Ninguna en diseño. |
| **CC1.5** | Rendición de cuentas sobre responsabilidades de control. | Cada actividad de QA/QC en `PLAN-SQA.md` y cada riesgo en `RIESGOS.md` tiene responsable, frecuencia, criterio y artefacto de evidencia. | `docs/hardening/PLAN-SQA.md`, `docs/hardening/AUDITORIA-INTERNA.md` | Acumular evidencia periódica durante la ventana de observación (3 a 6 meses para SOC 2 Tipo II). |

### CC2 — Comunicación e Información
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC2.1** | Obtención y generación de información relevante y de calidad para soportar controles. | Bitácora estructurada `audit_log`, métricas automáticas de calidad/cobertura (`METRICAS.md`) y script recolector de evidencia (`evidencia.ps1`). | `docs/hardening/METRICAS.md`, `docs/hardening/evidencia.ps1` | Ninguna en diseño. |
| **CC2.2** | Comunicación interna de objetivos y responsabilidades de seguridad. | Documentación centralizada en `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/RBAC.md` y `docs/hardening/CONTROLES.md`. | `docs/SECURITY.md`, `docs/hardening/CONTROLES.md` | Ninguna en diseño. |
| **CC2.3** | Comunicación con partes externas sobre el funcionamiento y seguridad del sistema. | Términos y Condiciones, Aviso de Privacidad, SLA, Política Pública de Seguridad y flujo de aceptación versionada en la aplicación. | `docs/legal/*`, `apps/api/src/modules/legal/*` | Revisión y visto bueno final por abogado mexicano antes del lanzamiento comercial. |

### CC3 — Evaluación de Riesgos
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC3.1** | Especificación de objetivos claros para identificar y evaluar riesgos. | Alcance del sistema e inventario clasificado de activos y datos personales en `ALCANCE.md`. | `docs/hardening/ALCANCE.md` | Ninguna en diseño. |
| **CC3.2** | Identificación y análisis de riesgos en toda la entidad. | Matriz de 13 riesgos (`R-01` a `R-13`) con probabilidad, impacto inherente/residual y controles asociados. | `docs/hardening/RIESGOS.md` | Revisar matriz semestralmente o ante cambios mayores de arquitectura. |
| **CC3.3** | Consideración del potencial de fraude en la evaluación de riesgos. | Escenarios específicos de fraude evaluados y mitigados: manipulación de precios (`R-03`), descuentos/cancelaciones sin supervisor (`R-02`), alteración de arqueo de caja o inventario (`audit_log` y `movimientos_inventario` append-only). | `docs/hardening/RIESGOS.md`, `packages/shared-types/src/pricing.ts`, `apps/api/src/modules/operaciones/operaciones.service.ts` | Ninguna en diseño. |
| **CC3.4** | Identificación y evaluación de cambios que puedan impactar significativamente los controles. | Proceso de ADR (`docs/adr/*`) y meta-test automático que detecta cualquier tabla nueva con `tenant_id` que carezca de RLS. | `apps/api/test/rls.e2e-spec.ts`, `docs/adr/*` | Ninguna en diseño. |

### CC4 — Actividades de Monitoreo
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC4.1** | Selección, desarrollo y ejecución de evaluaciones continuas e independientes. | Evaluación continua en cada commit/PR vía GitHub Actions (`.github/workflows/ci.yml`) y auditoría interna simulada sobre muestra de controles. | `.github/workflows/ci.yml`, `docs/hardening/AUDITORIA-INTERNA.md` | Contratar prueba de penetración (pentest) externa independiente antes de auditoría formal. |
| **CC4.2** | Evaluación y comunicación oportuna de deficiencias. | Registro de hallazgos en `BASELINE.md`, `AUDITORIA-INTERNA.md` y remediación trazada con pruebas de regresión. | `docs/hardening/BASELINE.md`, `docs/hardening/AUDITORIA-INTERNA.md` | Ninguna en diseño. |

### CC5 — Actividades de Control
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC5.1** | Selección y desarrollo de actividades de control que mitiguen riesgos. | Controles preventivos y detectivos documentados en `PLAN-SQA.md` y `CONTROLES.md`. | `docs/hardening/PLAN-SQA.md`, `docs/hardening/CONTROLES.md` | Ninguna en diseño. |
| **CC5.2** | Selección y desarrollo de controles generales sobre tecnología. | Defensa en profundidad en base de datos (`FORCE RLS`), aplicación (`AuthGuard`, `PermissionsGuard`, `TenantStatusGuard`) y CI (`gitleaks`, `eslint`, cobertura). | `docs/SECURITY.md`, `.github/workflows/ci.yml` | Ninguna en diseño. |
| **CC5.3** | Despliegue de actividades de control mediante políticas y procedimientos. | Políticas documentadas en `docs/SECURITY.md`, `docs/RBAC.md` y `docs/legal/*` respaldadas por pruebas automatizadas. | `docs/SECURITY.md`, `docs/RBAC.md` | Ninguna en diseño. |

### CC6 — Controles de Acceso Lógico y Físico
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC6.1** | Infraestructura y software de seguridad de acceso lógico. | Autenticación JWT en cookies `httpOnly`, RLS forzado en PostgreSQL (`app_user` sin `rolbypassrls`), `PermissionsGuard` default-deny. | `apps/api/src/modules/auth/*`, `apps/api/test/rls.e2e-spec.ts` | Ninguna en diseño. |
| **CC6.2** | Registro y autorización de nuevos usuarios y dispositivos antes de otorgar acceso. | Alta de personal restringida a `personal:admin`, emparejamiento de agentes de impresión mediante código de un solo uso (`GM-XXXXXX`) auditado (`EMPAREJAR_AGENTE`). | `apps/api/src/modules/configuracion/*`, `apps/api/src/modules/impresion/impresion.service.ts` | Ninguna en diseño. |
| **CC6.3** | Revocación oportuna de accesos y revisiones periódicas de privilegios. | Desactivación o cambio de rol/contraseña incrementa `tokenVersion` invalidando sesiones activas; límite de sesiones concurrentes admin; script `scripts/access-review.ts`. | `apps/api/src/modules/auth/auth.guard.ts`, `scripts/access-review.ts` | Ejecutar y archivar el reporte de `access-review.ts` trimestralmente en producción. |
| **CC6.4** | Restricción de acceso físico a instalaciones de procesamiento. | Sin centros de datos propios; control delegado al proveedor de infraestructura cloud (AWS/GCP/Render/Neon con SOC 2 / ISO 27001). | `docs/hardening/ALCANCE.md`, `docs/hardening/CONTROLES.md` | Archivar el puente de responsabilidad (bridge letter / informe SOC 2) del proveedor de hosting elegido al desplegar. |
| **CC6.5** | Eliminación segura de activos y medios al finalizar su uso. | Borrado completo de IndexedDB (`clearOfflineDatabase`) al cerrar sesión y política de retención/eliminación de datos. | `apps/web/src/lib/offline-db.ts`, `docs/legal/POLITICA-RETENCION-Y-ELIMINACION.md` | Ninguna en diseño. |
| **CC6.6** | Protección contra amenazas externas en fronteras de red. | Cabeceras HTTP de seguridad (HSTS, CSP, X-Frame-Options, nosniff), CORS estricto, `CsrfMiddleware`, bloqueo tras 5 intentos fallidos de PIN. | `apps/api/src/main.ts`, `apps/api/src/common/middlewares/csrf.middleware.ts` | Ninguna en diseño. |
| **CC6.7** | Restricción y cifrado en la transmisión de información. | TLS 1.2+ obligatorio en producción, cookies `secure: true`, firmas `HMAC-SHA256` en webhooks de Stripe. | `apps/api/src/main.ts`, `apps/api/src/modules/billing/stripe-billing.provider.ts` | Ninguna en diseño. |
| **CC6.8** | Prevención y detección de software no autorizado o malicioso. | `pnpm install --frozen-lockfile`, validación anti-CSV Injection, `ValidationPipe` con `forbidNonWhitelisted: true`. | `.github/workflows/ci.yml`, `apps/api/src/modules/inventario/inventario.service.ts` | Ninguna en diseño. |

### CC7 — Operaciones del Sistema
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC7.1** | Detección de cambios en configuración y vulnerabilidades. | Validación de variables de entorno al arranque (`env.validation.ts`), Dependabot (`.github/dependabot.yml`) y `gitleaks` en CI. | `apps/api/src/common/config/env.validation.ts`, `.github/dependabot.yml` | Ninguna en diseño. |
| **CC7.2** | Monitoreo de componentes del sistema en busca de anomalías. | Logs estructurados JSON con redacción de PII (`log-redactor.ts`), detección de reuso de `refresh_token` (`BRECHA_DETECTADA`) y bloqueo de fuerza bruta (`BLOQUEO`). | `apps/api/src/common/utils/log-redactor.ts`, `apps/api/src/modules/auth/auth.service.ts` | Conectar salida estándar de logs a un agregador centralizado con alertas en el despliegue productivo. |
| **CC7.3** | Evaluación de eventos de seguridad para determinar si constituyen incidentes. | Clasificación de severidad de eventos (`S1` a `S4`) y criterios de escalamiento en la Política de Gestión de Incidentes. | `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md` | Ninguna en diseño. |
| **CC7.4** | Respuesta a incidentes identificados con contención, mitigación y notificación. | Procedimiento de respuesta a incidentes y plantilla de notificación inmediata al titular conforme al Art. 19 de la LFPDPPP vigente (reforma DOF 2025). | `docs/legal/POLITICA-SEGURIDAD-Y-BRECHAS.md`, `docs/hardening/CONTROLES.md` | Realizar simulacro anual de mesa (*tabletop exercise*) con el equipo. |
| **CC7.5** | Recuperación ante incidentes y restauración de operaciones. | Objetivos RPO (<= 5 min) y RTO (<= 30 min) definidos, cola Outbox offline y procedimiento de prueba de restauración. | `docs/hardening/CONTROLES.md`, `docs/OFFLINE.md` | Ejecutar y registrar la prueba de restauración programada en el entorno productivo. |

### CC8 — Gestión de Cambios
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC8.1** | Autorización, diseño, desarrollo, configuración, documentación, prueba, aprobación e implementación de cambios. | Flujo en ramas `feat/*`, migraciones SQL inmutables en `prisma/migrations`, CI obligatorio con linter, typecheck, cobertura ratchet y E2E, e instrucciones de protección de rama `main`. | `.github/workflows/ci.yml`, `docs/hardening/PLAN-SQA.md`, `docs/hardening/CONTROLES.md` | Activar en la interfaz de GitHub las reglas de *Branch Protection* sobre `main` siguiendo `docs/hardening/CONTROLES.md`. |

### CC9 — Mitigación de Riesgos y Gestión de Proveedores
| Criterio | Descripción del Criterio | Control Implementado en GastroManager MX | Evidencia Verificable | Brecha / Acción Pendiente para Auditoría Externa |
|---|---|---|---|---|
| **CC9.1** | Identificación y mitigación de riesgos por interrupciones de negocio. | Modo Offline en PWA + Agente Local con cola en disco en PC de caja + Gating de suscripción que nunca interrumpe cobros ni cierres de turno (`@AllowWhenSuspended()`). | `docs/OFFLINE.md`, `docs/IMPRESION.md`, `apps/api/src/modules/billing/guards/tenant-status.guard.ts` | Ninguna en diseño. |
| **CC9.2** | Evaluación y monitoreo de riesgos asociados a proveedores y socios comerciales. | Inventario de subencargados (Stripe, Hosting, PAC, Correo), Contrato de Encargado de Tratamiento (DPA) y calendario de revisión. | `docs/hardening/CONTROLES.md`, `docs/legal/CONTRATO-ENCARGADO-TRATAMIENTO.md` | Completar el expediente documental del PAC específico que se seleccione en el Sprint 4. |
