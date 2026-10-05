const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const prisma = new PrismaClient();

async function testAuth() {
  console.log("Iniciando prueba de autenticación...");
  
  const slug = 'tacos-el-patron';
  const username = 'admin';
  const password = 'admin123';

  // 1. Buscar tenant
  const tenant = await prisma.tenant.findUnique({ where: { slug } });
  console.log('Tenant:', tenant ? 'Encontrado' : 'NO ENCONTRADO', tenant?.id);

  if (!tenant) return;

  // 2. Buscar usuario
  const user = await prisma.personal.findUnique({
    where: { tenantId_username: { tenantId: tenant.id, username } },
  });
  
  console.log('Usuario:', user ? 'Encontrado' : 'NO ENCONTRADO', user?.username, 'Activo:', user?.activo);

  if (!user) return;

  // 3. Comparar Hash
  const valid = await bcrypt.compare(password, user.passwordHash);
  console.log('¿Contraseña correcta?:', valid);
}

testAuth()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
