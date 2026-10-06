const fs = require('fs');
const { execSync } = require('child_process');

// 1. Restaurar el archivo borrado por el regex
execSync('git restore apps/api/src/modules/auth/auth.service.ts', { stdio: 'inherit' });

// 2. Alinear SOLO el payload de refreshToken.create
let authSvc = fs.readFileSync('apps/api/src/modules/auth/auth.service.ts', 'utf8');

authSvc = authSvc.replace(/tx\.refreshToken\.create\(\{\s*data:\s*\{[\s\S]*?\}\s*\}\)/, `tx.refreshToken.create({
        data: {
          tenantId,
          personalId: user.id,
          familia: recordFamily || 'fallback-familia',
          hashToken: hash,
          expiraEn: new Date(Date.now() + 12 * 60 * 60 * 1000)
        }
      })`);
// Fix variable 'recordFamily' which is actually just 'family' or passed in parameter
authSvc = authSvc.replace(/familia: recordFamily \|\| 'fallback-familia',/, "familia: family || 'fallback-familia',");

fs.writeFileSync('apps/api/src/modules/auth/auth.service.ts', authSvc, 'utf8');
console.log("Restauración de AuthService y parche acotado exitoso.");