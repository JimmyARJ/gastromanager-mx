# Reporte Final — Sprint H: Hardening, Calidad y Preparación para Auditoría

**Proyecto:** GastroManager MX
**Rama:** `feat/sprint-h-hardening` *(sin merge a `main`)*
**Fecha de corte:** 2026-11-19

> **Aviso de alcance y no certificación:** Este sprint prepara técnica y documentalmente a **GastroManager MX** para futuras evaluaciones externas y entrega las evidencias técnicas del Bloque I (UNE, IL370). **Este sprint NO certifica nada:** GastroManager MX **no** cuenta con un informe SOC 2 emitido por un CPA, **no** posee certificación ISO/IEC 27001:2022 y los documentos en `docs/legal/` son borradores que requieren revisión de abogado mexicano antes de su uso comercial. Todo resultado aquí descrito corresponde a controles implementados con evidencia interna o brechas abiertas pendientes de auditoría externa.

---

## 1. Estado Consolidado por Estándar y Marco de Referencia

| Estándar / Marco | Alcance Evaluado | Controles / Requisitos con Evidencia | % con Evidencia | Estado Actual | Documento Principal |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **ISO/IEC 25010** *(2011 / ref. 2023)* | 8 características de calidad + 4 prioritarias con KPIs | `8 / 8` características (`4 / 4` prioritarias con KPIs cumplidos) | **100%** | Preparado con evidencia reproducible | `docs/hardening/ISO25010.md`, `docs/academico/ISO25010-PRIORITARIAS.md` |
| **IEEE Std 730 (SQA)** | Plan SQA con prevención (QA) y detección (QC) | `9 / 9` actividades (`5` QA + `4` QC) | **100%** | Control implementado con evidencia | `docs/hardening/PLAN-SQA.md`, `docs/academico/PLAN-SQA-RESUMEN.md` |
| **ISO/IEC 33000 / 33020** | Evaluación de capacidad de procesos (niveles 0–5) | `7 / 7` procesos evaluados (actual: Niveles 2–3; meta: Nivel 3) | **100%** *(evaluación)* | Plan de mejora definido | `docs/hardening/CAPACIDAD.md` |
| **Análisis Estático, Complejidad y Cobertura** | Prettier, ESLint Ratchet, `>= 80%` en 14 módulos críticos | `14 / 14` módulos críticos (`86.79%–100%`), `0` errores ESLint/TS, `0` BOM | **100%** *(compuerta)* | Control implementado con evidencia en CI | `docs/hardening/METRICAS.md`, `scripts/quality-gate.js` |
| **ISO/IEC 27001:2022 (Anexo A — SoA)** | 93 controles (`80` aplicables, `13` no aplicables justificados) | `68 / 80` aplicables implementados con evidencia; `12 / 80` parciales | **85.0%** *(aplicables)* | Preparado para pre-auditoría; **pendiente de auditoría externa** | `docs/hardening/SOA.md` |
| **SOC 2 TSC (Seguridad CC1–CC9)** | 33 criterios Common Criteria (`CC1.1`–`CC9.2`) | `33 / 33` con diseño y evidencia técnica en repositorio | **100%** *(diseño)* | Preparado para revisión Tipo I; **pendiente de auditoría externa** y periodo de observación Tipo II | `docs/hardening/SOC2-MAPA.md`, `docs/hardening/CONTROLES.md` |
| **OWASP ASVS v4.0.3 (Nivel 2)** | 9 capítulos aplicables (V2–V9, V14) | `8 / 9` capítulos con evidencia completa; `1 / 9` (V2 MFA opcional) en diseño (`RA-01`) | **88.9%** | Controles implementados con evidencia | `docs/hardening/CONTROLES.md` (Sección 10) |
| **Marco Legal Mexicano (LFPDPPP 2025, CFF, C. Com.)** | 9 borradores + aceptación versionada en BD/API/Web con RLS | Mecanismo técnico `100%` probado; validación jurídica externa `0%` | **100% técnico / 0% revisión legal** | Borradores listos; **requiere revisión de abogado antes de usarse** | `docs/legal/*`, `apps/api/src/modules/legal/` |

---

## 2. Brechas Abiertas y Severidad

| ID | Severidad | Descripción de la Brecha | Remediación Requerida | SLA / Ventana |
| :--- | :---: | :--- | :--- | :--- |
| **H-01** | **Alta** | `pnpm audit --prod` reportó `4` vulnerabilidades críticas, `11` altas, `9` moderadas y `2` bajas en dependencias transitivas del monorepo (evidencia en `docs/hardening/artifacts/evidencia-resumen.json`). | Aplicar actualizaciones / overrides compatibles vía PRs de Dependabot verificados con CI completo hasta reducir `critical = 0` y `high = 0`. | Críticas `<= 7 días`; Altas `<= 30 días` |
| **H-02** | **Alta (Legal)** | Los 9 documentos de `docs/legal/` son borradores generados con IA y contienen marcadores `[VERIFICAR]` (razón social, RFC, domicilio, fuero, plazos reglamentarios 2025). | Revisión y aprobación por abogado mexicano en privacidad/SaaS y contador público usando `docs/legal/PREGUNTAS-ABOGADO.md`. | Obligatorio antes de comercialización |
| **H-03** | **Media** | La verificación de restauración (`simulatedRestoreRtoSec: 19.26 s`) se ejecutó contra PostgreSQL local y la protección de rama `main` aún debe activarse en el repositorio remoto de GitHub. | Ejecutar simulacro real `pg_dump` / `pg_restore` en staging cloud y activar Branch Protection en GitHub siguiendo `docs/hardening/CONTROLES.md` Sección 6. | Previo a salida a producción (`<= 30 días`) |
| **H-04** | **Media** | `12` controles organizacionales/de personas de la SoA ISO 27001 están en estado **Parcial** porque requieren evidencia operativa recurrente (firmas de dirección, capacitaciones anuales de personal interno, revisión semestral histórica de proveedores). | Operar el calendario de revisiones trimestrales/semestrales una vez conformado el equipo operativo en producción. | Durante primeros 3–6 meses en producción |

---

## 3. Riesgos Aceptados Pendientes de Firma del Dueño

Documentados formalmente en `docs/hardening/RIESGOS.md` y verificados en `docs/hardening/AUDITORIA-INTERNA.md`:
1. **`RA-01`** — MFA (TOTP) opcional no obligatorio por defecto para `admin`/`gerente` (diseño listo para Sprint 4; compensado por `bcrypt` cost 12, bloqueo PIN, rotación `refresh_token` y límite de 3 sesiones concurrentes `CTRL-03`). Revisión: `2027-05-01` — **`[PENDIENTE DE FIRMA DEL DUEÑO]`**.
2. **`RA-02`** — Despliegue inicial en un solo proveedor cloud sin clúster activo-activo multi-nube (compensado por respaldos WAL RPO `<= 5 min` y modo offline POS). Revisión: `2027-05-01` o `> 200` tenants — **`[PENDIENTE DE FIRMA DEL DUEÑO]`**.
3. **`RA-03`** — Vulnerabilidades transitivas exclusivamente en herramientas CLI de desarrollo/build (`@nestjs/cli`, `prisma` CLI) que no forman parte del runtime de producción. Revisión: `2026-12-01` — **`[PENDIENTE DE FIRMA DEL DUEÑO]`**.

---

## 4. Preguntas Clave para Abogado y Contador

El cuestionario completo se encuentra en `docs/legal/PREGUNTAS-ABOGADO.md`:
- **Abogado (7 temas):** tipo de entidad operadora y fuero; reglamento secundario vigente tras la nueva LFPDPPP publicada en DOF el 20 de marzo de 2025 (autoridad: Secretaría Anticorrupción y Buen Gobierno — SABG); suficiencia probatoria de `aceptaciones_legales` vs. NOM-151-SCFI-2016; validez del tope de responsabilidad de 12 meses frente a microempresas; consentimiento por transferencias internacionales a subencargados (Stripe/nube); plazo contractual de aviso de brecha Encargado -> Responsable (24 h vs. 48–72 h); y ventana de exportación tras suspensión por impago (30 vs. 60 días).
- **Contador Público / Fiscalista SAT (4 temas):** delimitación de conservación de 5 años (Art. 30 CFF) y 10 años (Art. 38 Código de Comercio) tras baja del cliente; tratamiento fiscal de propinas en tickets, corte Z y CFDI global; resguardo de certificados CSD delegados en PAC; y emisión automatizada de CFDI 4.0 propio por suscripciones cobradas vía Stripe.

---

## 5. Deuda Técnica y Discrepancias Encontradas en el Código

1. **Complejidad en vistas UI heredadas de Sprints 1–3:** `apps/web/src/app/(app)/configuracion/page.tsx`, `comandero/page.tsx` e `inventario/page.tsx` concentran la mayor parte de las `55` advertencias de `complexity > 10` y `62` de `max-lines-per-function > 80`. El *Ratchet* en `scripts/quality-gate.js` impide que empeoren; conviene descomponerlas en subcomponentes por pestaña en Sprint 4.
2. **Prisma v6 `Proxy` en herencia (`PrismaService.platform`):** Al implementar `LegalService` detectamos en E2E que el getter `get platform() { return this as PrismaClient; }` en una subclase de `PrismaClient` (Prisma 6.19.3) pierde el `Proxy` de delegates dinámicos para modelos nuevos (`documentoLegal` resultaba `undefined` vía `.platform`, pero funciona correctamente accediendo directo a `this.prisma.documentoLegal`). Se corrigió en `LegalService` y `AuthService` y quedó anotado para limpieza de `PrismaService` en Sprint 4.
3. **Aviso de deprecación de Prisma 7:** `package.json#prisma` emite advertencia para migrar a `prisma.config.ts` antes de actualizar a Prisma 7.
4. **Cobertura global de `apps/api`:** Subió de `49.00%` a `66.93%` de líneas (`+17.93 pp`), con `14/14` módulos críticos entre `86.79%` y `100%`. Queda como meta progresiva elevar la cobertura global a `>= 75%` añadiendo pruebas unitarias a controladores de catálogo y operaciones.

---

## 6. Hoja de Ruta para una Auditoría Externa Real (SOC 2 / ISO 27001)

Si el negocio decide obtener una atestación o certificación oficial en el futuro, **este es el camino real requerido**:
1. **Para SOC 2 (AICPA Trust Services Criteria):**
   - Debe contratar una **firma de Contadores Públicos Certificados (CPA) acreditada por el AICPA** (ninguna herramienta ni sprint interno puede emitir un informe SOC 2).
   - **SOC 2 Tipo I (diseño en un punto en el tiempo):** Puede prepararse una vez cerradas `H-01`, `H-02`, `H-03` y firmados los riesgos aceptados; toma típicamente 1–2 meses de revisión externa.
   - **SOC 2 Tipo II (efectividad operativa sostenida):** Exige un **periodo continuo de observación de 3 a 6 meses** durante el cual se recolecta evidencia periódica (ejecuciones de `evidencia.ps1`, revisiones trimestrales `access-review.ts`, bitácoras de cambios con PRs aprobados en `main`, parches dentro de SLA y simulacros de restauración).
2. **Para ISO/IEC 27001:2022:**
   - Requiere contratar un **Organismo de Certificación acreditado** (ej. acreditado por EMA en México, ANAB o UKAS) y completar el SGSI organizacional completo (auditoría interna independiente, revisión por la dirección formalizada y los 12 controles parciales de la SoA operando).
   - Consta de **Auditoría Etapa 1** (revisión documental del alcance, matriz de riesgos, SoA y políticas) y **Auditoría Etapa 2** (verificación operativa en sitio/remoto de la ejecución real de los controles), seguida de auditorías anuales de vigilancia y recertificación cada 3 años.
3. **¿Cuándo conviene contratarla?**
   - **No en etapa MVP / primeros 50 restaurantes independientes:** El costo de auditoría externa (USD \$15,000–\$45,000+ entre plataforma, auditor y dedicación del equipo) no se justifica frente a taquerías o restaurantes independientes, que priorizan operación estable, precio y cumplimiento fiscal SAT.
   - **Sí cuando se cierre el primer grupo restaurantero mediano/cadena o franquicia (`>= 10–20` sucursales)** que exija cuestionario de seguridad de proveedor, SOC 2 o ISO 27001 como requisito de compras corporativas.

---

## 7. Partes Académicas que el Estudiante Debe Redactar a Mano

En `docs/academico/` se generaron únicamente los **5 entregables técnicos objetivos** basados en evidencia real del repositorio (`FICHA-PROYECTO.md`, `ISO25010-PRIORITARIAS.md`, `PLAN-SQA-RESUMEN.md`, `RUBRICA-CALIDAD.md` y `REPORTE-ANALISIS-ESTATICO.md`). Las siguientes actividades del curso **NO fueron redactadas por IA y deben ser escritas a mano con criterio propio por el estudiante**:
1. **Participaciones y réplicas en los foros de discusión** del Bloque I.
2. **Ensayo o análisis argumentativo del caso práctico** asignado por el docente.
3. **Reflexiones personales, aprendizajes individuales y conclusiones propias** sobre la experiencia de aplicar ISO/IEC 25010, IEEE 730 e ISO/IEC 33000 al proyecto.
4. **Portada institucional, formato de entrega oficial de la UNE y referencias bibliográficas** conforme al estilo solicitado por el profesor.
