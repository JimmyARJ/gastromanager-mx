const fs = require('fs');
const path = 'apps/api/src/modules/configuracion/configuracion.service.ts';
let svc = fs.readFileSync(path, 'utf8');

// Correccion de alias en el chequeo de cierre de turno
svc = svc.replace(/status:/g, 'estatus:');

fs.writeFileSync(path, svc, 'utf8');
console.log("Alias estatus corregido en ConfiguracionService.");