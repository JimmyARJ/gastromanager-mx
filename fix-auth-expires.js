const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.service.ts';
let authSvc = fs.readFileSync(path, 'utf8');

authSvc = authSvc.replace(/expiraEn:/g, 'expiresAt:');

fs.writeFileSync(path, authSvc, 'utf8');
console.log("Tipado de expiración corregido a expiresAt.");