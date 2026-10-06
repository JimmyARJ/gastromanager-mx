const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.service.ts';
let authSvc = fs.readFileSync(path, 'utf8');

// Deshacer la inyeccion global
authSvc = authSvc.replace(/data: \{ nonce: crypto\.randomBytes\(16\)\.toString\('hex'\),/g, 'data: {');

// Inyectar especificamente en refreshToken.create
authSvc = authSvc.replace(/const record = await tx\.refreshToken\.create\(\{\s*data: \{/g, 'const record = await tx.refreshToken.create({\n        data: {\n          nonce: crypto.randomBytes(16).toString("hex"),');

fs.writeFileSync(path, authSvc, 'utf8');