const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.service.ts';
let authSvc = fs.readFileSync(path, 'utf8');

// Mapear accessToken a token para compatibilidad retroactiva con los tests de Sprint 0
authSvc = authSvc.replace(/return \{ accessToken, refreshToken \};/, 'return { token: accessToken, refreshToken };');

fs.writeFileSync(path, authSvc, 'utf8');
console.log("Compatibilidad de respuesta ajustada (accessToken -> token).");