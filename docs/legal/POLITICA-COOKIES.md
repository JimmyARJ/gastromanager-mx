> **BORRADOR GENERADO CON IA — REQUIERE REVISIÓN DE ABOGADO ANTES DE USARSE**

# Política de Cookies y Almacenamiento Local del Navegador — GastroManager MX

**Versión:** `v1.0`
**Fecha de publicación del borrador:** 2026-11-19

---

## 1. Principio de Uso Mínimo
**GastroManager MX** utiliza exclusivamente cookies técnicas estrictamente necesarias para la autenticación segura y almacenamiento local en el navegador para el funcionamiento del modo offline del punto de venta. **No utilizamos cookies publicitarias, de rastreo entre sitios (`cross-site tracking`) ni píxeles de terceros para perfilado comercial.**

## 2. Inventario de Cookies Utilizadas

| Nombre | Tipo / Finalidad | Atributos de Seguridad | Duración | ¿Esencial? |
| :--- | :--- | :--- | :--- | :--- |
| **`access_token`** | Autenticación de sesión activa (JWT) contra la API multi-tenant | `HttpOnly`, `SameSite=Lax`, `Secure` (en HTTPS producción), `Path=/` | **15 minutos** | Sí (estrictamente necesaria) |
| **`refresh_token`** | Rotación segura de sesión sin reingreso continuo de contraseña/PIN y detección de reuso por familia | `HttpOnly`, `SameSite=Lax`, `Secure` (en HTTPS producción), `Path=/api/v1/auth` | **12 horas** | Sí (estrictamente necesaria) |

## 3. Almacenamiento Local del Navegador (`IndexedDB` y `localStorage`)
Para soportar el **modo offline en caja y comandero** durante caídas de internet:
- **`IndexedDB` (`gastromanager_offline_v1`):** Almacena temporalmente una copia del catálogo de productos, zonas/mesas y la cola de órdenes/cobros en efectivo pendientes de sincronización (`outbox`) asociados al `tenantId` activo. **Nunca almacena contraseñas, PINs ni tokens de sesión.**
- **Limpieza automática al cerrar sesión:** Al ejecutar cierre de sesión (`logout`), la aplicación purga el caché operativo de `IndexedDB` correspondiente para evitar exposición en dispositivos compartidos de restaurante.

## 4. Gestión y Deshabilitación
Dado que las cookies `access_token` y `refresh_token` son estrictamente necesarias para autenticar y aislar cada sesión de restaurante, bloquearlas en el navegador impedirá iniciar sesión en GastroManager MX. El usuario puede revisar o eliminar las cookies y el almacenamiento local en cualquier momento desde la configuración de privacidad de su navegador (`[VERIFICAR: necesidad de banner informativo explícito si en el futuro se agregan cookies de analítica]`).
