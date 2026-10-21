# Modelo de Seguridad y Amenazas (Threat Model)

## 1. Identificación, Sesiones y Autenticación
- **Cookies `httpOnly` (`access_token` + `refresh_token`):** Ningún token JWT se expone a `localStorage`. El `refresh_token` se almacena hasheado (`SHA-256`) en la tabla `refresh_tokens` con rotación por familia; reutilizar un token ya rotado revoca toda la familia de inmediato.
- **Login POS por PIN (`pinAcceso`):** Compara contra hash `bcrypt` (o dummy hash constante si el usuario no existe para mitigar *timing attacks*).
- **Bloqueo por Fuerza Bruta:** 5 intentos fallidos bloquean la cuenta durante 15 minutos (`bloqueadoHasta`).
- **Revocación Inmediata (`tokenVersion`):** Cambiar contraseña, PIN o desactivar personal incrementa `tokenVersion`, invalidando al instante cualquier sesión activa.

## 2. Aislamiento Multi-Tenant (PostgreSQL RLS Forzado)
- Todas las tablas con `tenant_id` (incluyendo `subscriptions`, `insumos`, `proveedores`, `compras`, `compra_detalles`, `movimientos_inventario`, `recetas`) tienen `ENABLE` y `FORCE ROW LEVEL SECURITY`.
- Funciones `SECURITY DEFINER` de alcance mínimo (`app_find_tenant_by_slug`, `app_find_tenant_by_stripe_customer`) tienen `search_path = public` fijo y sólo exponen el `UUID` necesario para establecer el contexto transaccional.
- La tabla global `stripe_events` almacena únicamente `{ id, tipo, processed_at }` sin payloads ni datos de ningún restaurante.

## 3. Autorización por Defecto y Gating Operativo
- **Default-Deny (`PermissionsGuard`):** Todo endpoint no público sin `@RequirePermissions()` se rechaza con `403 Forbidden`.
- **Gating Seguro (`TenantStatusGuard`):** Bloquea creación de nuevas órdenes en restaurantes con suscripción `SUSPENDED` (`402 SUSCRIPCION_VENCIDA`), pero honra `@AllowWhenSuspended()` en cobros, cierre de cuentas abiertas y cierre de turno para nunca atrapar a un restaurante a mitad de servicio.

## 4. Libros Inmutables (Append-Only) y Sanitización CSV
- **`audit_log` y `movimientos_inventario`:** El rol `app_user` sólo posee privilegios `SELECT, INSERT`. Los permisos `UPDATE` y `DELETE` están revocados a nivel PostgreSQL.
- **Anti-CSV Injection:** La importación masiva de insumos (`POST /inventario/insumos/import-csv`) limita el lote a 500 filas y rechaza cualquier celda cuyo valor comience con `=`, `+`, `-`, `@`, `\t` o `\r`.
