# Modelo de Seguridad y Amenazas (Threat Model)

## 1. Identificación, Sesiones y Autenticación
- **Cookies `httpOnly` (`access_token` + `refresh_token`):** Ningún token JWT se expone a `localStorage`. El `refresh_token` se almacena hasheado (`SHA-256`) en la tabla `refresh_tokens` con rotación por familia; reutilizar un token ya rotado revoca toda la familia de inmediato.
- **Login POS por PIN (`pinAcceso`):** Compara contra hash `bcrypt` (o dummy hash constante si el usuario no existe para mitigar *timing attacks*).
- **Bloqueo por Fuerza Bruta:** 5 intentos fallidos bloquean la cuenta durante 15 minutos (`bloqueadoHasta`).
- **Revocación Inmediata (`tokenVersion`):** Cambiar contraseña, PIN o desactivar personal incrementa `tokenVersion`, invalidando al instante cualquier sesión activa.

## 2. Aislamiento Multi-Tenant (PostgreSQL RLS Forzado)
- Todas las tablas con `tenant_id` (incluyendo `subscriptions`, `insumos`, `proveedores`, `compras`, `compra_detalles`, `movimientos_inventario`, `recetas`, `print_jobs`, `print_agents`, `producto_precio_historial`, `offline_mutaciones`) tienen `ENABLE` y `FORCE ROW LEVEL SECURITY`.
- Funciones `SECURITY DEFINER` de alcance mínimo (`app_find_tenant_by_slug`, `app_find_tenant_by_stripe_customer`, `app_find_agent_by_pairing_code`, `app_authenticate_print_agent`) tienen `search_path = public` fijo y sólo exponen los campos mínimos necesarios para autenticar o establecer el contexto transaccional.
- La tabla global `stripe_events` almacena únicamente `{ id, tipo, processed_at }` sin payloads ni datos de ningún restaurante.

## 3. Autorización por Defecto y Gating Operativo
- **Default-Deny (`PermissionsGuard`):** Todo endpoint no público sin `@RequirePermissions()` se rechaza con `403 Forbidden`.
- **Gating Seguro (`TenantStatusGuard`):** Bloquea creación de nuevas órdenes en restaurantes con suscripción `SUSPENDED` (`402 SUSCRIPCION_VENCIDA`), pero honra `@AllowWhenSuspended()` en cobros, cierre de cuentas abiertas, impresión de tickets/cortes y sincronización de órdenes offline ya cobradas para nunca atrapar a un restaurante a mitad de servicio.

## 4. Libros Inmutables (Append-Only) y Sanitización CSV
- **`audit_log` y `movimientos_inventario`:** El rol `app_user` sólo posee privilegios `SELECT, INSERT`. Los permisos `UPDATE` y `DELETE` están revocados a nivel PostgreSQL.
- **Anti-CSV Injection:** La importación masiva de insumos (`POST /inventario/insumos/import-csv`) limita el lote a 500 filas y rechaza cualquier celda cuyo valor comience con `=`, `+`, `-`, `@`, `\t` o `\r`.

## 5. Seguridad del Agente de Impresión y Modo Offline (Sprint 3)
- **Emparejamiento de Agente Local (`print_agents`):** El código de emparejamiento (`GM-XXXXXX`) es de un solo uso, expira en 15 minutos y se almacena únicamente como hash `SHA-256` (`pairing_code_hash`). Al canjearse, se invalida el código y se emite una credencial (`gmpa_...`) almacenada como hash `SHA-256` (`credential_hash`) con alcance exclusivo al `tenant_id` y sus impresoras. El endpoint LAN del agente exige esta misma credencial y valida coincidencia estricta de `tenantId`.
- **Almacenamiento Offline Mínimo y Efímero:** En IndexedDB (`gastromanager_offline_v1`) nunca se guardan JWTs ni hashes de contraseñas/PIN. La sesión offline expira de forma dura a las 12 horas (`OFFLINE_SESSION_TTL_MS`, duración máxima de un turno) exigiendo reautenticación en línea, y se destruye por completo al cerrar sesión (`clearOfflineDatabase`).
- **Integridad de Precios Offline:** El servidor valida todo cobro offline contra el precio actual o el historial con versión (`producto_precio_historial`). Si un monto cobrado offline no es reproducible, jamás se sobrescribe en silencio: la orden se marca `REQUIERE_REVISION` y la resolución del gerente queda registrada en `audit_log` (`RESOLVER_OFFLINE`).
