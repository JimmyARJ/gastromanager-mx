# Control de Acceso Basado en Roles (RBAC)

## Principio
El sistema implementa el *Principio de Mínimo Privilegio*. La autorización se realiza por Permiso (Atributo), no por Rol explícito.
Formato: ecurso:acción. 

## Matriz de Permisos Base

| Rol        | Permisos Otorgados                                                                 | Acceso UI Principal   |
|------------|-------------------------------------------------------------------------------------|-----------------------|
| **Admin**  | * (Acceso Irrestricto a todo el Tenant)                                           | Dashboard, Configuración |
| **Gerente**| catalogo:*, operaciones:*, personal:admin, 	urnos:operar, descuentos:autorizar| Todas (excepto Delete Tenant) |
| **Cajero** | catalogo:ver, operaciones:ver, operaciones:cobrar, 	urnos:operar            | Comandero, Caja       |
| **Mesero** | catalogo:ver, operaciones:ver, operaciones:crear                              | Comandero Móvil       |
| **Cocinero**| catalogo:ver, cocina:*                                                         | KDS (Kitchen Display) |

## Extensibilidad
Esta matriz vive en pps/api/src/common/auth/permissions.ts. Los administradores del tenant en el futuro podrán crear "Roles Personalizados" inyectando arrays de permisos a su gusto, sin cambiar código.
