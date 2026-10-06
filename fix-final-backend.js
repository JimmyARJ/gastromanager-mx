const fs = require('fs');

// 1. Fix schema
let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');
if (!schema.includes('intentosFallidos')) {
  schema = schema.replace(/model Personal \{[\s\S]*?\}/, match => {
     return match.replace(/}$/, `  intentosFallidos Int @default(0) @map("intentos_fallidos")\n  bloqueadoHasta DateTime? @map("bloqueado_hasta") @db.Timestamptz()\n}`);
  });
  fs.writeFileSync('prisma/schema.prisma', schema, 'utf8');
}

// 2. Fix auth.service.ts
let authSvc = fs.readFileSync('apps/api/src/modules/auth/auth.service.ts', 'utf8');
authSvc = authSvc.replace(/personalId:\s*payload\.sub/g, 'userId: payload.sub');
fs.writeFileSync('apps/api/src/modules/auth/auth.service.ts', authSvc, 'utf8');

console.log("Correcciones aplicadas.");