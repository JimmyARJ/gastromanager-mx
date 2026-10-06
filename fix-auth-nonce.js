const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.service.ts';
let authSvc = fs.readFileSync(path, 'utf8');

// Inyectar import crypto si no existe
if (!authSvc.includes("import * as crypto")) {
    authSvc = "import * as crypto from 'crypto';\n" + authSvc;
}

// Inyectar el nonce requerido en la creacion del token
authSvc = authSvc.replace(/data: \{/g, "data: { nonce: crypto.randomBytes(16).toString('hex'),");

fs.writeFileSync(path, authSvc, 'utf8');
console.log("Nonce criptográfico inyectado en AuthService.");