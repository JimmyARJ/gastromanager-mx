-- Actualizar Rol Gerente
UPDATE "roles"
SET "permisos" = '["catalogo:ver", "catalogo:editar", "ordenes:crear", "ordenes:ver", "ordenes:enviar", "ordenes:cancelar", "ordenes:descuento", "pagos:autorizar", "mesas:ver", "mesas:limpiar", "personal:admin", "reportes:ver", "cocina:ver", "cocina:operar", "turnos:abrir", "turnos:cerrar", "caja:movimientos", "descuentos:autorizar"]'::jsonb
WHERE "nombre" = 'gerente';

-- Actualizar Rol Cajero
UPDATE "roles"
SET "permisos" = '["pagos:autorizar", "ordenes:ver", "turnos:abrir", "turnos:cerrar", "caja:movimientos"]'::jsonb
WHERE "nombre" = 'cajero';

-- Actualizar Rol Mesero
UPDATE "roles"
SET "permisos" = '["ordenes:crear", "ordenes:ver", "ordenes:enviar", "mesas:ver", "mesas:limpiar"]'::jsonb
WHERE "nombre" = 'mesero';

-- Actualizar Rol Cocinero y Bartender
UPDATE "roles"
SET "permisos" = '["ordenes:ver", "cocina:ver", "cocina:operar"]'::jsonb
WHERE "nombre" IN ('cocinero', 'bartender');
