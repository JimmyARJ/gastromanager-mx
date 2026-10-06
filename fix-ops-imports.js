const fs = require('fs');
const path = 'apps/api/src/modules/operaciones/operaciones.controller.ts';
let ctrl = fs.readFileSync(path, 'utf8');

if (!ctrl.includes("RequirePermissions } from")) {
    ctrl = "import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';\n" + ctrl;
}

if (!ctrl.includes("CancelarOrdenDto } from")) {
    ctrl = "import { CancelarOrdenDto, AplicarDescuentoDto } from './dto';\n" + ctrl;
}

fs.writeFileSync(path, ctrl, 'utf8');