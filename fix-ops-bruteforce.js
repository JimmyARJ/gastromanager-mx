const fs = require('fs');
const path = 'apps/api/src/modules/operaciones/operaciones.service.ts';
let svc = fs.readFileSync(path, 'utf8');

// Eliminar cualquier orfandad de prisma service
svc = svc.replace(/from '\.\.\/\.\.\/prisma\/prisma\.service';/g, '');

// Asegurar que PrismaService SI este importado correctamente arriba
if (!svc.includes('import { PrismaService }')) {
    svc = "import { PrismaService } from '../../prisma/prisma.service';\n" + svc;
}

fs.writeFileSync(path, svc, 'utf8');
console.log("Servicio de Operaciones sanitizado (fuerza bruta).");