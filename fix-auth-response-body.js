const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.controller.ts';
let ctrl = fs.readFileSync(path, 'utf8');

// Aplanar las respuestas para los tests (devolver el token en el JSON)
ctrl = ctrl.replace(/return \{ tenant: data\.tenant, user: data\.user \};/g, 'return { tenant: data.tenant, user: data.user, token: data.tokens.token };');
ctrl = ctrl.replace(/return \{ user: data\.user \};/g, 'return { user: data.user, token: data.tokens.token };');

fs.writeFileSync(path, ctrl, 'utf8');
console.log("Token inyectado al cuerpo de la respuesta HTTP.");