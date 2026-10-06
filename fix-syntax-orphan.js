const fs = require('fs');
const path = 'apps/api/src/modules/operaciones/operaciones.module.ts';
let mod = fs.readFileSync(path, 'utf8');

// Eliminar el "from '@nestjs/common';" huerfano
mod = mod.replace(/import \{ AuditModule \} from '\.\.\/audit\/audit\.module'; from '@nestjs\/common';/, "import { AuditModule } from '../audit/audit.module';");

fs.writeFileSync(path, mod, 'utf8');
console.log("Error de sintaxis huerfano corregido.");