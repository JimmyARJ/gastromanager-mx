const fs = require('fs');
let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');

// 1. Inyectar RefreshToken model
if (!schema.includes('model RefreshToken')) {
  schema += `\n
model RefreshToken {
  id        BigInt   @id @default(autoincrement())
  tokenHash String   @map("token_hash") @db.VarChar(255)
  userId    Int      @map("user_id")
  family    String   @db.Uuid
  nonce     String   @db.VarChar(100)
  expiresAt DateTime @map("expires_at") @db.Timestamptz()
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  revokedAt DateTime? @map("revoked_at") @db.Timestamptz()
  tenantId  String   @map("tenant_id") @db.Uuid

  tenant   Tenant   @relation(fields: [tenantId], references: [id])
  user     Personal @relation(fields: [userId], references: [id])

  @@index([tenantId, userId])
  @@index([family])
  @@map("refresh_tokens")
}
`;
}

// 2. Inyectar CajaMovimiento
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

// 3. Inyectar campos de Caja a Turno (Solo si no existen)
if (!schema.includes('efectivoEsperado')) {
  schema = schema.replace(
    /(model Turno \{[^}]*)(\n\})/,
    "$1\n  efectivoEsperado Decimal? @map(\"efectivo_esperado\") @db.Decimal(10, 2)\n  efectivoFisico   Decimal? @map(\"efectivo_fisico\") @db.Decimal(10, 2)\n  diferencia       Decimal? @db.Decimal(10, 2)\n  desgloseZ        Json?    @map(\"desglose_z\")\n  cajaMovimientos  CajaMovimiento[]$2"
  );
}

fs.writeFileSync('prisma/schema.prisma', schema, 'utf8');