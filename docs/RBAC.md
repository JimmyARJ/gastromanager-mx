# Control de Acceso Basado en Roles (RBAC)

## Principio
El sistema implementa el *Principio de Mínimo Privilegio*. La autorización se realiza por Permiso (`recurso:acción`), no por nombre de rol explícito. La fuente única de verdad vive en `@gastromanager/shared-types` (`packages/shared-types/src/permissions.ts`).

## Matriz de Permisos Base

| Rol | Permisos Otorgados | Acceso UI Principal |
|---|---|---|
| **Admin** | `*` (Incluye `billing:ver`, `billing:gestionar`, `impresoras:*`, `imprimir:reimprimir` e inventario completo) | Dashboard, Configuración, Facturación, Inventario, Impresoras, Bandeja Offline |
| **Gerente** | `catalogo:*`, `ordenes:*`, `pagos:autorizar`, `mesas:*`, `personal:admin`, `reportes:ver`, `cocina:*`, `turnos:*`, `caja:movimientos`, `descuentos:autorizar`, `billing:ver`, `inventario:*`, `compras:registrar`, `recetas:editar`, `impresoras:ver`, `impresoras:configurar`, `imprimir:reimprimir` | Operación completa, configuración de impresoras/ruteo, reimpresión auditada, resolución de órdenes offline (`REQUIERE_REVISION`) y consulta de suscripción |
| **Cajero** | `catalogo:ver`, `mesas:ver`, `pagos:autorizar`, `ordenes:ver`, `turnos:abrir`, `turnos:cerrar`, `caja:movimientos`, `impresoras:ver`, `imprimir:reimprimir` | Comandero, Caja, Impresión y Reimpresión de Tickets |
| **Mesero** | `catalogo:ver`, `ordenes:crear`, `ordenes:ver`, `ordenes:enviar`, `mesas:ver`, `mesas:limpiar`, `impresoras:ver` | Comandero (online y offline), Consulta de estado de impresoras |
| **Cocinero / Bartender** | `ordenes:ver`, `cocina:ver`, `cocina:operar`, `inventario:merma` | KDS (Kitchen Display) y registro rápido de mermas |

## Matriz Rol × Endpoint de Impresión y Modo Offline (Sprint 3)

| Endpoint | Permiso Requerido | Admin | Gerente | Cajero | Mesero | Cocinero |
|---|---|:---:|:---:|:---:|:---:|:---:|
| `GET /impresion/impresoras` | `impresoras:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /impresion/impresoras` | `impresoras:configurar` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `PATCH /impresion/impresoras/:id` | `impresoras:configurar` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `DELETE /impresion/impresoras/:id` | `impresoras:configurar` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `GET /impresion/ruteo` | `impresoras:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `PUT /impresion/ruteo` | `impresoras:configurar` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `GET /impresion/jobs` | `impresoras:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /impresion/jobs/prueba/:impresoraId` | `impresoras:configurar` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `POST /impresion/jobs/ticket/:ordenId` | `ordenes:ver` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `POST /impresion/jobs/corte/:turnoId` | `turnos:cerrar` | ✅ | ✅ | ✅ | ❌ | ❌ |
| `POST /impresion/jobs/reimprimir` | `imprimir:reimprimir` (Auditado) | ✅ | ✅ | ✅ | ❌ | ❌ |
| `GET /impresion/agentes` | `impresoras:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /impresion/agentes/emparejamiento` | `impresoras:configurar` (Auditado) | ✅ | ✅ | ❌ | ❌ | ❌ |
| `POST /impresion/agentes/:id/revocar` | `impresoras:configurar` (Auditado) | ✅ | ✅ | ❌ | ❌ | ❌ |
| `POST /impresion/agente/canjear` | `@Public()` + Código OTP SHA-256 | Dispositivo | Dispositivo | - | - | - |
| `GET /impresion/agente/trabajo-pendiente` | `@Public()` + Token Agente SHA-256 | Dispositivo | Dispositivo | - | - | - |
| `POST /impresion/agente/jobs/:jobId/ack` | `@Public()` + Token Agente SHA-256 | Dispositivo | Dispositivo | - | - | - |
| `POST /impresion/agente/heartbeat` | `@Public()` + Token Agente SHA-256 | Dispositivo | Dispositivo | - | - | - |
| `POST /operaciones/offline/sync` | `ordenes:crear` (`@AllowWhenSuspended()`) | ✅ | ✅ | ❌ | ✅ | ❌ |
| `GET /operaciones/offline/pendientes-revision` | `ordenes:ver` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `POST /operaciones/offline/ordenes/:id/resolver` | `descuentos:autorizar` (Auditado) | ✅ | ✅ | ❌ | ❌ | ❌ |
| `GET /legal/documentos-vigentes` | Público (`@Public`) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `GET /legal/estado` | `ordenes:ver` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `POST /legal/aceptar` | `ordenes:ver` (Auditado `ACEPTAR_TERMINOS`) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `GET /legal/historial` | `personal:admin` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `POST /legal/versiones` | `personal:admin` (Auditado `NUEVA_VERSION_LEGAL`) | ✅ | ❌ | ❌ | ❌ | ❌ |
| `GET /facturacion/catalogos` | Público (`@Public`) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `GET /facturacion/emisor` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `PUT /facturacion/emisor` | `facturacion:configurar` (Auditado `CONFIG_FISCAL`) | ✅ | ❌ | ❌ | ❌ | ❌ |
| `POST /facturacion/emisor/csd` | `facturacion:configurar` (Auditado `CARGAR_CSD`) | ✅ | ❌ | ❌ | ❌ | ❌ |
| `PATCH /facturacion/productos/datos-fiscales/masivo` | `facturacion:configurar` (Auditado) | ✅ | ❌ | ❌ | ❌ | ❌ |
| `GET /facturacion/clientes` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /facturacion/clientes` | `facturacion:emitir` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /facturacion/ordenes/:ordenId/emitir` | `facturacion:emitir` (Auditado `TIMBRAR_CFDI`) | ✅ | ✅ | ✅ | ✅ | ❌ |
| `GET /facturacion/cfdis` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `GET /facturacion/cfdis/:id` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /facturacion/cfdis/:id/reintentar` | `facturacion:emitir` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `GET /facturacion/cfdis/:id/xml` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `GET /facturacion/cfdis/:id/pdf` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `GET /facturacion/ordenes/:ordenId/qr-token` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `GET /facturacion/publico/autofactura/:token` | Público (`@Public` + HMAC + Rate Limit) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `POST /facturacion/publico/autofactura/:token/emitir` | Público (`@Public` + HMAC + Rate Limit) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `GET /facturacion/publico/descarga/:downloadToken/:fmt` | Público (`@Public` + HMAC temporal 15m) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `GET /facturacion/global/conciliacion` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /facturacion/global/emitir` | `facturacion:emitir` (Auditado `EMITIR_CFDI_GLOBAL`) | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /facturacion/cfdis/:id/cancelar` | `facturacion:cancelar` (Auditado `CANCELAR_CFDI`) | ✅ | ✅ | ❌ | ❌ | ❌ |
| `GET /facturacion/cfdis/:id/estatus-sat` | `facturacion:ver` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `GET /facturacion/exportacion/mensual` | `facturacion:ver` (Auditado `EXPORTAR_CFDI_ZIP`) | ✅ | ✅ | ✅ | ✅ | ❌ |
