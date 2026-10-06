const fs = require('fs');

// 1. Alinear el esquema con la DB
let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');
schema = schema.replace(/model RefreshToken \{[\s\S]*?\}/, `model RefreshToken {
  id         String   @id @default(uuid()) @db.Uuid
  tenantId   String   @map("tenant_id") @db.Uuid
  personalId Int      @map("personal_id")
  familia    String   @db.Uuid
  hashToken  String   @map("hash_token")
  revocado   Boolean  @default(false)
  expiraEn   DateTime @map("expira_en") @db.Timestamptz
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz

  tenant   Tenant   @relation(fields: [tenantId], references: [id])
  personal Personal @relation(fields: [personalId], references: [id])

  @@index([personalId, familia])
  @@map("refresh_tokens")
}`);
fs.writeFileSync('prisma/schema.prisma', schema, 'utf8');

// 2. Alinear el servicio
let authSvc = fs.readFileSync('apps/api/src/modules/auth/auth.service.ts', 'utf8');
authSvc = authSvc.replace(/tx\.refreshToken\.create\(\{[\s\S]*?\}\);/, `tx.refreshToken.create({
        data: {
          tenantId,
          personalId: user.id,
          familia: recordFamily,
          hashToken: hash,
          expiraEn: new Date(Date.now() + 12 * 60 * 60 * 1000)
        }
      });`);
fs.writeFileSync('apps/api/src/modules/auth/auth.service.ts', authSvc, 'utf8');

console.log("Sincronización modelo-DB-servicio completada exitosamente.");