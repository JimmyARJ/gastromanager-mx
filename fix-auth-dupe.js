const fs = require('fs');

let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');

if (!schema.includes('intentosFallidos')) {
  schema = schema.replace(
    /(model Personal \{[^}]*)(\n\})/,
    "$1\n  intentosFallidos      Int                    @default(0) @map(\"intentos_fallidos\")\n  bloqueadoHasta        DateTime?              @map(\"bloqueado_hasta\") @db.Timestamptz()$2"
  );
  fs.writeFileSync('prisma/schema.prisma', schema, 'utf8');
}