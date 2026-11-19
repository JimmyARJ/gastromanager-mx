> **BORRADOR GENERADO CON IA — REQUIERE REVISIÓN DE ABOGADO ANTES DE USARSE**

# Política de Retención y Eliminación de Datos — GastroManager MX

**Versión:** `v1.0`
**Fecha de publicación del borrador:** 2026-11-19
**Referencias normativas verificadas:**
- **Artículo 30 del Código Fiscal de la Federación (CFF):** Obligación de conservar la contabilidad y comprobantes fiscales (CFDI) durante un plazo de **5 años** contados a partir de la fecha en que se presentaron o debieron haberse presentado las declaraciones con ellas relacionadas (con extensión si subsisten efectos fiscales en ejercicios posteriores o litigio).
- **Artículo 38 del Código de Comercio:** Obligación de los comerciantes de conservar debidamente archivados los comprobantes originales de sus operaciones por un plazo mínimo de **10 años**.
- **LFPDPPP (DOF 20 de marzo de 2025):** Principio de proporcionalidad, bloqueo previo a supresión y supresión una vez cumplidas las finalidades y plazos legales obligatorios.

---

## 1. Matriz de Retención por Categoría de Información

| Categoría de Datos | Ubicación Técnica | Plazo de Retención Activa | Plazo de Bloqueo / Conservación Legal | Método de Eliminación / Disposición |
| :--- | :--- | :--- | :--- | :--- |
| **Comprobantes Fiscales (CFDI 4.0) y folios de facturación** | Tablas fiscales y almacenamiento en BD del tenant | Vigencia de la suscripción | **5 años** mínimos conforme al Art. 30 CFF (y exportación recomendada al Cliente para conservación de **10 años** bajo Art. 38 Código de Comercio) (`[VERIFICAR]`) | Exportación XML/PDF disponible al Cliente; purga irreversible o anonimización al vencer el plazo legal aplicable |
| **Órdenes, pagos, turnos de caja y movimientos de inventario** | `ordenes`, `pagos`, `turnos_caja`, `movimientos_inventario` | Vigencia de la suscripción | **5 años** para respaldo contable/fiscal (Art. 30 CFF) (`[VERIFICAR: responsabilidad de archivo de largo plazo entre Proveedor y Restaurante tras baja]`) | Eliminación lógica (`soft delete`) durante ventana de exportación de 30 días tras cancelación, seguida de borrado físico o anonimización |
| **Bitácora de auditoría (`audit_log`) y aceptaciones legales (`aceptaciones_legales`)** | `audit_log`, `aceptaciones_legales` | Vigencia de la suscripción | **5 años** (trazabilidad fiscal, contractual y de defensa jurídica) | Inmutable desde la aplicación (`REVOKE UPDATE, DELETE`); purga solo por proceso administrativo autorizado vencido el plazo |
| **Cuentas de personal dado de baja** | `personal` (`activo=false`, `deletedAt`) | Baja operativa inmediata (`tokenVersion++`, revocación de `refresh_tokens`) | Se conserva referencia mínima no sensible (`id`, nombre en registros históricos de turnos/órdenes) por trazabilidad contable; credenciales revocadas de inmediato | Eliminación de hashes de contraseña/PIN y anonimización de datos de contacto tras solicitud ARCO válida y fin de bloqueo legal |
| **Tokens de sesión (`refresh_tokens`)** | `refresh_tokens` | Máximo **12 horas** de vigencia | **30 días** tras expiración o revocación para forense de reuso | Purga periódica automatizada |
| **Trabajos de impresión (`print_jobs`)** | `print_jobs` | **30 días** operativos (`[VERIFICAR]`) | Sin obligación fiscal (el documento fiscal reside en órdenes/CFDI) | Purga periódica automatizada |
| **Logs técnicos de aplicación y errores** | Salida de contenedores (redactados con `log-redactor.ts`) | **90 días** operativos / **365 días** eventos de seguridad | N/A | Rotación y borrado automático por política de retención del agregador de logs |
| **Respaldos cifrados de base de datos (WAL y snapshots)** | Almacenamiento de backups PostgreSQL 16 | **30 días** de historial rodante (`[VERIFICAR]`) | N/A | Sobrescritura y expiración criptográfica automática al concluir el ciclo de 30 días |

---

## 2. Procedimiento ante Terminación de Cuenta o Cancelación de Suscripción
1. **Ventana de exportación (`[VERIFICAR: 30 / 60 días naturales]`):** Al cancelarse o suspenderse definitivamente una suscripción, el administrador del Restaurante conserva acceso de solo lectura para descargar sus reportes, catálogos, órdenes y CFDI en formatos estándar (CSV/JSON/XML).
2. **Periodo de bloqueo:** Vencida la ventana de exportación, el tenant queda desactivado (`activo = false`) y bloqueado para impedir cualquier tratamiento operativo adicional.
3. **Eliminación definitiva:** Concluido el periodo de bloqueo y cualquier obligación legal de conservación aplicable al Proveedor, los registros del tenant se eliminan físicamente de las tablas activas y desaparecen de los respaldos rodantes al concluir su ciclo de 30 días.

## 3. Procedimiento ante Solicitudes ARCO de Cancelación
Cuando un titular solicite la cancelación de sus datos personales:
1. Si los datos pertenecen al Restaurante (empleados o comensales), la solicitud se canaliza al Restaurante en su calidad de Responsable.
2. Si los datos corresponden a la cuenta del Cliente ante GastroManager MX y resulta procedente la cancelación, los datos se someten primero a **bloqueo** durante el plazo de prescripción de obligaciones legales o fiscales aplicables y posteriormente se suprimen de forma irreversible.
