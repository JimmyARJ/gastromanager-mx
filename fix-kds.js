const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

try {
  const migDir = fs.readdirSync('prisma/migrations').find(d => d.endsWith('_cocina_kds'));
  if (migDir) {
    const migPath = path.join('prisma/migrations', migDir, 'migration.sql');
    const sql = `ALTER TABLE "detalles_orden" \nADD COLUMN "hora_enviado" TIMESTAMPTZ,\nADD COLUMN "hora_inicio" TIMESTAMPTZ,\nADD COLUMN "hora_listo" TIMESTAMPTZ,\nADD COLUMN "tiempo_preparacion" INTEGER,\nADD COLUMN "ronda" INTEGER NOT NULL DEFAULT 0;\n`;
    fs.writeFileSync(migPath, sql, 'utf8');
    console.log('Migracion corregida: ' + migPath);
  }

  execSync('git checkout prisma/schema.prisma');
  
  let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');
  
  // Agregar campos a DetalleOrden
  schema = schema.replace(
    /(model DetalleOrden \{[^}]*estado\s+String\s+@default\("PENDIENTE"\)\s+@db\.VarChar\(20\))/,
    `$1\n  horaEnviado       DateTime?   @map("hora_enviado") @db.Timestamptz()\n  horaInicio        DateTime?   @map("hora_inicio") @db.Timestamptz()\n  horaListo         DateTime?   @map("hora_listo") @db.Timestamptz()\n  tiempoPreparacion Int?        @map("tiempo_preparacion")\n  ronda             Int         @default(0)`
  );

  // Re-agregar Turno y CajaMovimiento perdidos por el checkout
  schema = schema.replace(
    /(model Turno \{[^}]*)(\n\})/,
    `$1\n  efectivoEsperado Decimal? @map("efectivo_esperado") @db.Decimal(10, 2)\n  efectivoFisico   Decimal? @map("efectivo_fisico") @db.Decimal(10, 2)\n  diferencia       Decimal? @db.Decimal(10, 2)\n  desgloseZ        Json?    @map("desglose_z")\n  cajaMovimientos  CajaMovimiento[]$2`
  );

  if (!schema.includes('model CajaMovimiento')) {
    schema += `\n
model CajaMovimiento {
  id          BigInt   @id @default(autoincrement())
  tenantId    String   @map("tenant_id") @db.Uuid
  turnoId     Int      @map("turno_id")
  tipo        String   @db.VarChar(20) // INGRESO, RETIRO
  monto       Decimal  @db.Decimal(10, 2)
  motivo      String   @db.VarChar(255)
  personalId  Int      @map("personal_id")
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz()

  tenant   Tenant   @relation(fields: [tenantId], references: [id])
  turno    Turno    @relation(fields: [turnoId], references: [id])
  personal Personal @relation(fields: [personalId], references: [id])

  @@index([tenantId, turnoId])
  @@map("caja_movimientos")
}
`;
  }

  fs.writeFileSync('prisma/schema.prisma', schema, 'utf8');
  console.log('Schema corregido.');
} catch(e) {
  console.error(e);
}