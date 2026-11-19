> **BORRADOR GENERADO CON IA — REQUIERE REVISIÓN DE ABOGADO ANTES DE USARSE**

# Contrato de Encargado de Tratamiento de Datos Personales (DPA) — GastroManager MX

**Versión:** `v1.0`
**Fecha de publicación del borrador:** 2026-11-19
**Referencia normativa:** Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP, DOF 20 de marzo de 2025) y disposiciones reglamentarias aplicables a la relación Responsable–Encargado (`[VERIFICAR: artículos específicos de remisiones y contratos de encargado en reglamento vigente]`).

---

## 1. Partes y Roles
El presente Anexo / Contrato de Encargado de Tratamiento (**"DPA"**) forma parte integral de los Términos y Condiciones celebrados entre:
- **EL RESPONSABLE (el "Cliente" o "Restaurante"):** Persona física o moral que utiliza GastroManager MX para gestionar su restaurante y que determina las finalidades y medios del tratamiento de los datos personales de sus empleados, proveedores y comensales.
- **EL ENCARGADO (el "Proveedor" — GastroManager MX):** `[VERIFICAR: Razón Social o Persona Física]`, quien trata datos personales **únicamente por cuenta y bajo las instrucciones documentadas del Responsable** a través de la configuración y uso de la plataforma SaaS.

## 2. Naturaleza, Finalidad y Categorías de Datos Tratados por Cuenta del Responsable
- **Duración:** Mientras permanezca vigente la suscripción del Restaurante y durante el periodo de exportación/retención aplicable tras su terminación.
- **Titulares cuyos datos se tratan:** (a) Personal operativo y administrativo del Restaurante; (b) Proveedores del Restaurante; (c) Comensales que solicitan facturación CFDI 4.0.
- **Categorías de datos:**
  - Personal del Restaurante: nombre completo, nombre de usuario, rol, hash de contraseña/PIN, registro de turnos y acciones auditadas.
  - Proveedores: razón social/nombre, RFC, nombre de contacto y teléfono.
  - Comensales (solo si solicitan CFDI): RFC, razón social, régimen fiscal, código postal, uso de CFDI y correo electrónico de envío.
- **Exclusión de datos sensibles:** El Responsable se obliga a no introducir datos personales sensibles en campos de texto libre (como notas de platillo o motivos de cancelación).

## 3. Obligaciones del Encargado (GastroManager MX)
El Encargado se obliga a:
1. **Tratamiento bajo instrucciones:** Tratar los datos personales exclusivamente conforme a las instrucciones del Responsable derivadas de los Términos y Condiciones y la operación normal de la plataforma, sin utilizarlos para fines propios ni comerciales ajenos al servicio.
2. **Confidencialidad:** Garantizar que todo su personal técnico con acceso a infraestructura esté sujeto a obligaciones formales de confidencialidad que subsistan tras la terminación de su relación laboral o profesional.
3. **Medidas de seguridad técnicas y administrativas:** Mantener controles técnicos equivalentes o superiores a los descritos en `docs/hardening/CONTROLES.md`, incluyendo:
   - Aislamiento estricto multi-tenant mediante PostgreSQL Row-Level Security (`ENABLE` + `FORCE RLS`).
   - Cifrado TLS 1.2+ en tránsito y cifrado AES-256 en reposo en base de datos y respaldos.
   - Control de acceso por roles (RBAC) con denegación por defecto y bitácora de auditoría inmutable (`audit_log`).
   - Redacción automática de PII y credenciales en logs técnicos.
4. **Asistencia en derechos ARCO:** Proveer al Responsable mecanismos técnicos (exportación y baja/anonimización de registros no sujetos a retención fiscal obligatoria) para que el Responsable atienda solicitudes ARCO de sus titulares dentro de los plazos legales.
5. **Notificación de vulneraciones de seguridad:** Informar al Responsable **sin dilación indebida y a más tardar dentro de las 24 horas siguientes** (`[VERIFICAR: plazo contractual recomendado]`) desde la confirmación de una vulneración de seguridad que afecte datos personales tratados por su cuenta, entregando la información técnica necesaria para que el Responsable cumpla con la notificación inmediata a los titulares prevista en el **Art. 19 de la LFPDPPP**.
6. **Devolución y supresión al término del servicio:** Al concluir la relación contractual, habilitar la exportación de datos del Responsable durante `[VERIFICAR: 30 días naturales]` y posteriormente suprimir o anonimizar de manera irreversible los datos personales en bases activas y ciclos de respaldo, salvo aquellos que deban conservarse bloqueados por mandato legal.

## 4. Subencargados Autorizados
El Responsable otorga autorización general para que el Encargado utilice los subencargados de infraestructura estrictamente listados en `docs/hardening/CONTROLES.md` Sección 9 (Stripe, PAC autorizado SAT, proveedor de cómputo/BD administrada y proveedor de correo transaccional). El Encargado:
1. Impondrá a cada subencargado obligaciones de protección de datos y seguridad al menos equivalentes a las del presente DPA.
2. Notificará al Responsable con al menos **15 días naturales** de anticipación antes de incorporar o sustituir un subencargado que procese datos personales, otorgando al Responsable el derecho de oponerse por causa justificada o cancelar su suscripción sin penalización (`[VERIFICAR]`).

## 5. Obligaciones del Responsable (El Restaurante)
1. Poner a disposición de sus empleados, proveedores y comensales su propio Aviso de Privacidad conforme a la LFPDPPP.
2. Contar con el consentimiento o base lícita correspondiente para ingresar los datos personales en la plataforma.
3. Administrar diligentemente altas, bajas y permisos de sus usuarios dentro de su tenant.

## 6. Evidencia y Verificación
A solicitud razonable del Responsable (máximo una vez al año con aviso previo de 15 días hábiles), el Encargado pondrá a disposición documentación de controles técnicos y resúmenes de evidencia reproducible (`docs/hardening/CONTROLES.md` y reportes de evaluación vigentes) bajo acuerdo de confidencialidad (`[VERIFICAR: cláusula de auditoría por el cliente]`).
