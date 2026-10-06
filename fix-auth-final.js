const fs = require('fs');

// 1. Restaurar campos de seguridad en Personal (schema.prisma)
let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');

if (!schema.includes('intentosFallidos')) {
  schema = schema.replace(
    /(model Personal \{[^}]*)(\n\})/,
    "$1\n  intentosFallidos Int       @default(0) @map(\"intentos_fallidos\")\n  bloqueadoHasta   DateTime? @map(\"bloqueado_hasta\") @db.Timestamptz()\n  tokenVersion     Int       @default(1) @map(\"token_version\")$2"
  );
  fs.writeFileSync('prisma/schema.prisma', schema, 'utf8');
  console.log('Campos de seguridad restaurados en Personal.');
}

// 2. Arreglar auth.service.ts
let authSvc = fs.readFileSync('apps/api/src/modules/auth/auth.service.ts', 'utf8');

// Quitar id: rtId, (porque Prisma autoincrementa el BigInt)
authSvc = authSvc.replace(/\bid:\s*rtId,?\s*/g, '');

// Arreglar la ultima ocurrencia de familia: decoded.family -> family: decoded.family
authSvc = authSvc.replace(/familia:\s*decoded\.family/g, 'family: decoded.family');

fs.writeFileSync('apps/api/src/modules/auth/auth.service.ts', authSvc, 'utf8');
console.log('Auth service corregido.');