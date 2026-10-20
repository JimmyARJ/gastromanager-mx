# Control de Acceso Basado en Roles (RBAC)

## Principio
El sistema implementa el *Principio de Mínimo Privilegio*. La autorización se realiza por Permiso (`recurso:acción`), no por nombre de rol explícito. La fuente única de verdad vive en `@gastromanager/shared-types` (`packages/shared-types/src/permissions.ts`).

## Matriz de Permisos Base

| Rol | Permisos Otorgados | Acceso UI Principal |
|---|---|---|
| **Admin** | `*` (Incluye `billing:ver`, `billing:gestionar`, e inventario completo) | Dashboard, Configuración, Facturación, Inventario |
| **Gerente** | `catalogo:*`, `ordenes:*`, `pagos:autorizar`, `mesas:*`, `personal:admin`, `reportes:ver`, `cocina:*`, `turnos:*`, `caja:movimientos`, `descuentos:autorizar`, `billing:ver`, `inventario:*`, `compras:registrar`, `recetas:editar` | Operación completa y consulta de estado de suscripción (sin `billing:gestionar`) |
| **Cajero** | `catalogo:ver`, `mesas:ver`, `pagos:autorizar`, `ordenes:ver`, `turnos:abrir`, `turnos:cerrar`, `caja:movimientos` | Comandero, Caja |
| **Mesero** | `catalogo:ver`, `ordenes:crear`, `ordenes:ver`, `ordenes:enviar`, `mesas:ver`, `mesas:limpiar` | Comandero |
| **Cocinero / Bartender** | `ordenes:ver`, `cocina:ver`, `cocina:operar`, `inventario:merma` | KDS (Kitchen Display) y registro rápido de mermas |
