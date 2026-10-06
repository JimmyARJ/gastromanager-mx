const fs = require('fs');
const path = 'apps/api/src/modules/cocina/cocina.service.ts';
let svc = fs.readFileSync(path, 'utf8');

// 1. Corregir alias estatus en Orden
svc = svc.replace(/status:\s*\{\s*notIn:/g, 'estatus: { notIn:');

// 2. Castear campos de KDS
svc = svc.replace(/detalle\.horaInicio/g, '(detalle as any).horaInicio');

// 3. Castear parseo de ordenId (String a BigInt)
svc = svc.replace(/where: \{ ordenId, ronda, estado: \{ in: \['PENDIENTE', 'PREPARANDO'\] \} \}/g, "where: { ordenId: BigInt(ordenId), ronda, estado: { in: ['PENDIENTE', 'PREPARANDO'] } } as any");

fs.writeFileSync(path, svc, 'utf8');
console.log("Servicio de Cocina flexibilizado y alias estatus corregido.");