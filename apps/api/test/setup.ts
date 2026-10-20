import { execSync } from 'child_process';
import * as path from 'path';

export default async () => {
  console.log('\n[Test Setup] Iniciando base de datos de pruebas...');
  const dbUrl = process.env.DATABASE_URL;

  if (!dbUrl || !dbUrl.includes('_test')) {
    throw new Error('ABORTADO: DATABASE_URL no apunta a una base de datos terminada en _test.');
  }

  const rootDir = path.resolve(__dirname, '../../../');

  console.log('[Test Setup] Aplicando migraciones y creando base gastromanager_test...');
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', { stdio: 'inherit', cwd: rootDir });

  console.log('[Test Setup] Inyectando roles de aplicacion (app_user)...');
  execSync('npx tsx scripts/db-setup-app-role.ts', { stdio: 'inherit', cwd: rootDir });
};
