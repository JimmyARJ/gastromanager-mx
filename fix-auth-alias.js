const fs = require('fs');
const path = 'apps/api/src/modules/auth/auth.service.ts';
let authSvc = fs.readFileSync(path, 'utf8');

// 1. Alinear bloque de generacion de refresh token con variables en scope
authSvc = authSvc.replace(/tx\.refreshToken\.create\(\{\s*data:\s*\{[\s\S]*?\}\s*\}\)/, `tx.refreshToken.create({
        data: {
          tenantId: payload.tenantId,
          personalId: payload.sub,
          familia,
          hashToken,
          expiraEn: new Date(Date.now() + 12 * 60 * 60 * 1000)
        }
      })`);

// 2. Corregir uso de alias antiguos en el resto del archivo (revokedAt -> revocado, family -> familia)
authSvc = authSvc.replace(/record\.family/g, 'record.familia');
authSvc = authSvc.replace(/where:\s*\{\s*family:/g, 'where: { familia:');
authSvc = authSvc.replace(/decoded\.family/g, 'decoded.familia');
authSvc = authSvc.replace(/!!record\.revokedAt/g, 'record.revocado');
authSvc = authSvc.replace(/revokedAt:\s*new Date\(\)/g, 'revocado: true');

fs.writeFileSync(path, authSvc, 'utf8');
console.log("AuthService alineado y alias depurados.");