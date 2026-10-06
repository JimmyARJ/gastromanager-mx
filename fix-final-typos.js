const fs = require('fs');

// 1. Restaurar tokenVersion
let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');
if (!schema.includes('tokenVersion')) {
  schema = schema.replace(
    /(bloqueadoHasta\s+DateTime\?\s+@map\("bloqueado_hasta"\)\s+@db\.Timestamptz\(\))/,
    "$1\n  tokenVersion          Int                    @default(1) @map(\"token_version\")"
  );
  fs.writeFileSync('prisma/schema.prisma', schema, 'utf8');
}

// 2. Arreglar familia -> family en auth.service.ts
let authSvc = fs.readFileSync('apps/api/src/modules/auth/auth.service.ts', 'utf8');
authSvc = authSvc.replace(/familia,\s*\/\/ O el parametro/g, 'family: familia,');
authSvc = authSvc.replace(/familia,/g, 'family: familia,');
fs.writeFileSync('apps/api/src/modules/auth/auth.service.ts', authSvc, 'utf8');

console.log("Defectos purgados.");