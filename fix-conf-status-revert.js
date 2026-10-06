const fs = require('fs');
const path = 'apps/api/src/modules/configuracion/configuracion.service.ts';
let svc = fs.readFileSync(path, 'utf8');

// 1. Deshacer el reemplazo global (Turno usa "status")
svc = svc.replace(/estatus:/g, 'status:');

// 2. Aplicar "estatus" SOLO a la consulta de la tabla Orden
svc = svc.replace(/tx\.orden\.count\(\{\s*where:\s*\{\s*turnoId,\s*status:/g, 'tx.orden.count({ where: { turnoId, estatus:');

fs.writeFileSync(path, svc, 'utf8');
console.log("Separación quirurgica entre Turno.status y Orden.estatus completada.");