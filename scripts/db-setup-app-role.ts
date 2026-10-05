// ─────────────────────────────────────────────────────────────────
// scripts/db-setup-app-role.ts — Activa el rol app_user en un ambiente
// ─────────────────────────────────────────────────────────────────
// ¿POR QUÉ UN SCRIPT SEPARADO Y NO DENTRO DE LA MIGRACIÓN?
// Las migraciones se versionan en Git. Si la contraseña estuviera ahí,
// cualquiera con acceso al repositorio tendría acceso a la base de datos
// de producción. Aquí la contraseña llega por variable de entorno, y cada
// ambiente (dev, staging, prod) tiene la suya.
//
// USO (se ejecuta con el usuario ADMINISTRADOR, DATABASE_URL):
//   npx tsx --env-file=.env scripts/db-setup-app-role.ts
//
// Requiere en el entorno:
//   DATABASE_URL     → conexión de administrador (migraciones, seed)
//   APP_DB_PASSWORD  → contraseña que tendrá app_user

import { PrismaClient } from '@prisma/client';

async function main() {
  const password = process.env.APP_DB_PASSWORD;
  if (!password || password.length < 24) {
    throw new Error('APP_DB_PASSWORD es obligatoria y debe tener al menos 24 caracteres.');
  }

  const prisma = new PrismaClient();
  try {
    // ¿Por qué format('%L')?
    // ALTER ROLE no acepta parámetros ($1), así que hay que armar el SQL
    // como texto. %L escapa el valor como literal de PostgreSQL, lo que
    // evita una inyección SQL aunque la contraseña tenga comillas.
    const [{ sql }] = await prisma.$queryRaw<{ sql: string }[]>`
      SELECT format('ALTER ROLE app_user WITH LOGIN PASSWORD %L', ${password}::text) AS sql
    `;
    await prisma.$executeRawUnsafe(sql);

    // Verificación: el rol NO debe poder saltarse el RLS.
    const [role] = await prisma.$queryRaw<
      { rolsuper: boolean; rolbypassrls: boolean; rolcanlogin: boolean }[]
    >`SELECT rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname = 'app_user'`;

    if (!role) throw new Error('El rol app_user no existe. Corre primero: prisma migrate deploy');
    if (role.rolsuper || role.rolbypassrls) {
      throw new Error('app_user tiene SUPERUSER o BYPASSRLS: el aislamiento no funcionaría.');
    }

    console.log('app_user listo:', role);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
