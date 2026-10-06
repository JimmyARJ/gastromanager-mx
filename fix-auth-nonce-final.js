const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.service.ts';
let authSvc = fs.readFileSync(path, 'utf8');

// Inyectar el nonce exactamente donde se crea el refresh token (buscando la linea family:)
if (!authSvc.includes('crypto.randomBytes(16).toString(')) {
    authSvc = authSvc.replace(/family:\s*familia,/g, "family: familia,\n          nonce: crypto.randomBytes(16).toString('hex'),");
    fs.writeFileSync(path, authSvc, 'utf8');
}