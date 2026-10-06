const fs = require('fs');

function fixOrphan(path) {
    if (!fs.existsSync(path)) return;
    let mod = fs.readFileSync(path, 'utf8');
    mod = mod.replace(/import \{ AuditModule \} from '\.\.\/audit\/audit\.module'; from '@nestjs\/common';/g, "import { AuditModule } from '../audit/audit.module';");
    fs.writeFileSync(path, mod, 'utf8');
    console.log(`Corregido: ${path}`);
}

fixOrphan('apps/api/src/modules/configuracion/configuracion.module.ts');
fixOrphan('apps/api/src/modules/cocina/cocina.module.ts');