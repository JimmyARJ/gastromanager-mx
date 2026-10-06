const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.controller.ts';
let ctrl = fs.readFileSync(path, 'utf8');

// 1. Corregir la firma de la funcion
ctrl = ctrl.replace(/\{ accessToken: string; refreshToken: string \}/g, '{ token: string; refreshToken: string }');

// 2. Corregir el acceso a la propiedad
ctrl = ctrl.replace(/tokens\.accessToken/g, 'tokens.token');

fs.writeFileSync(path, ctrl, 'utf8');
console.log("Controlador alineado a la estructura { token, refreshToken }");