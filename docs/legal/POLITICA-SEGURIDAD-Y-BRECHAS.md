> **BORRADOR GENERADO CON IA — REQUIERE REVISIÓN DE ABOGADO ANTES DE USARSE**

# Política de Seguridad de la Información y Gestión de Brechas — GastroManager MX

**Versión:** `v1.0`
**Fecha de publicación del borrador:** 2026-11-19
**Marco de referencia:** LFPDPPP (DOF 20 de marzo de 2025, Art. 19), controles técnicos catalogados en `docs/hardening/CONTROLES.md`, preparados para alineación con ISO/IEC 27001:2022 y SOC 2 Trust Services Criteria (pendiente de auditoría externa).

---

## 1. Principios de Seguridad de GastroManager MX
1. **Aislamiento multi-tenant estricto:** Ningún restaurante puede leer ni modificar datos de otro restaurante; el aislamiento se aplica en el motor PostgreSQL mediante `ENABLE` y `FORCE ROW LEVEL SECURITY` con usuario de aplicación sin privilegios `SUPERUSER` ni `BYPASSRLS`.
2. **Mínimo privilegio y denegación por defecto:** Todo usuario opera con el rol estrictamente necesario (`admin`, `gerente`, `cajero`, `mesero`, `cocinero`) y todo endpoint autenticado exige permisos explícitos (`@RequirePermissions`).
3. **Protección de credenciales y datos en tránsito/reposo:** Cifrado TLS 1.2+ en comunicaciones, cifrado AES-256 en base de datos y respaldos, contraseñas y PINs con hash `bcrypt` (cost 12) y redacción automática de PII y secretos en logs de aplicación.
4. **Inmutabilidad de trazas críticas:** Tanto la bitácora de auditoría (`audit_log`) como el registro de aceptaciones legales (`aceptaciones_legales`) tienen revocados los permisos `UPDATE` y `DELETE` para el usuario de aplicación (`app_user`).

## 2. Clasificación de Incidentes de Seguridad
- **SEV-1 (Crítica):** Acceso no autorizado confirmado entre tenants, exposición masiva de datos personales o compromiso de llaves criptográficas de producción. Respuesta inicial: `<= 30 minutos`.
- **SEV-2 (Alta):** Compromiso aislado de cuenta de un restaurante, reuso anómalo de `refresh_token` (`BRECHA_DETECTADA`) o vulnerabilidad explotable en producción. Respuesta inicial: `<= 2 horas`.
- **SEV-3 (Media):** Vulnerabilidad de dependencia sin evidencia de explotación o incidente operativo sin compromiso de confidencialidad. Respuesta inicial: `<= 24 horas`.

## 3. Protocolo de Notificación de Vulneraciones de Datos Personales (Art. 19 LFPDPPP)
De conformidad con el **Artículo 19 de la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP, DOF 20 de marzo de 2025)**:
1. **Evaluación de impacto:** Ante cualquier vulneración de seguridad ocurrida en cualquier fase del tratamiento, el equipo técnico evalúa de inmediato si se afectan de forma significativa los derechos patrimoniales o morales de los titulares.
2. **Notificación cuando GastroManager MX actúa como Encargado:** Se notifica al administrador del Restaurante (Responsable) **sin dilación indebida y dentro de un máximo de 24 horas** (`[VERIFICAR]`) desde la confirmación del incidente, proporcionando naturaleza del evento, datos potencialmente afectados, medidas correctivas tomadas y recomendaciones.
3. **Notificación cuando GastroManager MX actúa como Responsable:** Se notifica **de forma inmediata** a los titulares afectados empleando la plantilla oficial documentada en `docs/hardening/CONTROLES.md` Sección 8.2, indicando:
   - Naturaleza del incidente;
   - Datos personales comprometidos;
   - Recomendaciones al titular para proteger sus intereses;
   - Acciones correctivas realizadas de forma inmediata; y
   - Medios donde obtener más información.
4. **Relación con la autoridad supervisora:** Se documenta el expediente completo del incidente, las pruebas forenses y las acciones de remediación para atender cualquier requerimiento de la **Secretaría Anticorrupción y Buen Gobierno (SABG)** (`[VERIFICAR: lineamientos vigentes de aviso a la autoridad tras reforma de 2025]`).

## 4. Post-Mortem y Mejora Continua
Todo incidente SEV-1 o SEV-2 concluye con un análisis de causa raíz (post-mortem) en un plazo máximo de **5 días hábiles**, incorporando pruebas automatizadas de regresión y actualización de la matriz de riesgos (`docs/hardening/RIESGOS.md`).
