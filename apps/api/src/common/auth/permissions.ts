export const PERMISSIONS = [
  '*',
  'ordenes:crear',
  'ordenes:ver',
  'ordenes:enviar',
  'ordenes:cancelar',
  'ordenes:descuento',
  'pagos:autorizar',
  'mesas:ver',
  'mesas:limpiar',
  'catalogo:ver',
  'catalogo:editar',
  'personal:admin',
  'reportes:ver',
  'cocina:ver',
  'cocina:operar',
  'turnos:abrir',
  'turnos:cerrar',
  'caja:movimientos',
  'descuentos:autorizar'
];

export const ROLES_DEFAULT = {
  admin: ['*'],
  gerente: [
    'catalogo:ver', 'catalogo:editar', 
    'ordenes:crear', 'ordenes:ver', 'ordenes:enviar', 'ordenes:cancelar', 'ordenes:descuento',
    'pagos:autorizar', 'mesas:ver', 'mesas:limpiar', 'personal:admin', 
    'reportes:ver', 'cocina:ver', 'cocina:operar', 
    'turnos:abrir', 'turnos:cerrar', 'caja:movimientos', 'descuentos:autorizar'
  ],
  cajero: [
    'pagos:autorizar', 'ordenes:ver', 'turnos:abrir', 'turnos:cerrar', 'caja:movimientos'
  ],
  mesero: [
    'ordenes:crear', 'ordenes:ver', 'ordenes:enviar', 'mesas:ver', 'mesas:limpiar'
  ],
  cocinero: [
    'ordenes:ver', 'cocina:ver', 'cocina:operar'
  ],
  bartender: [
    'ordenes:ver', 'cocina:ver', 'cocina:operar'
  ]
};
