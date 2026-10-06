const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.controller.ts';
let ctrl = fs.readFileSync(path, 'utf8');

// 1. Aplanar la respuesta HTTP para que el token este en la raiz (como espera el test)
ctrl = ctrl.replace(/return data;/g, 'return { token: data.tokens.token, tenant: data.tenant, user: data.personal };');

fs.writeFileSync(path, ctrl, 'utf8');
console.log("Controlador de Auth aplanado para retrocompatibilidad con test E2E.");