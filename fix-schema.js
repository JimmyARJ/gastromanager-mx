const fs = require('fs');
let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');

schema = schema.replace(
  /(model DetalleOrden \{[^}]*)(\n\})/,
  "$1\n  estado            String    @default(\"PENDIENTE\") @db.VarChar(20)\n  horaEnviado       DateTime? @map(\"hora_enviado\") @db.Timestamptz()\n  horaInicio        DateTime? @map(\"hora_inicio\") @db.Timestamptz()\n  horaListo         DateTime? @map(\"hora_listo\") @db.Timestamptz()\n  tiempoPreparacion Int?      @map(\"tiempo_preparacion\")\n  ronda             Int       @default(0)$2"
);

schema = schema.replace(
  /(model Turno \{[^}]*)(\n\})/,
  "$1\n  efectivoEsperado Decimal? @map(\"efectivo_esperado\") @db.Decimal(10, 2)\n  efectivoFisico   Decimal? @map(\"efectivo_fisico\") @db.Decimal(10, 2)\n  diferencia       Decimal? @db.Decimal(10, 2)\n  desgloseZ        Json?    @map(\"desglose_z\")$2"
);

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
fs.writeFileSync('prisma/schema.prisma', schema, 'utf8');