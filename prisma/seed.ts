import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Sembrando datos de demostración...\n');

  // ═══ 1. TENANT ═══
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'tacos-el-patron' },
    update: {},
    create: {
      nombre: 'Tacos El Patrón',
      slug: 'tacos-el-patron',
      plan: 'trial',
      maxMesas: 20,
      maxPersonal: 15,
      trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      configPropinas: { modo: 'mesero_100' },
    },
  });
  console.log(`✅ Tenant: ${tenant.nombre} (${tenant.id})`);

  // ═══ 2. ROLES ═══
  const rolesData = [
    { nombre: 'admin', permisos: ['*'], esSistema: true },
    {
      nombre: 'gerente',
      permisos: [
        'catalogo:*',
        'mesas:*',
        'zonas:*',
        'ordenes:*',
        'pagos:*',
        'turnos:*',
        'cocina:*',
        'reportes:*',
        'personal:*',
        'descuentos:autorizar',
      ],
      esSistema: true,
    },
    {
      nombre: 'mesero',
      permisos: ['catalogo:ver', 'ordenes:crear', 'ordenes:editar', 'ordenes:ver', 'mesas:ver', 'mesas:editar'],
      esSistema: true,
    },
    { nombre: 'cocinero', permisos: ['ordenes:ver', 'cocina:*', 'mesas:ver'], esSistema: true },
    { nombre: 'bartender', permisos: ['ordenes:ver', 'barra:*', 'cocina:*'], esSistema: true },
    {
      nombre: 'cajero',
      permisos: ['catalogo:ver', 'pagos:*', 'turnos:*', 'ordenes:ver', 'ordenes:cerrar', 'mesas:ver'],
      esSistema: true,
    },
  ];

  const roles: Record<string, { id: number; nombre: string }> = {};
  for (const r of rolesData) {
    let role = await prisma.role.findFirst({
      where: { tenantId: tenant.id, nombre: r.nombre },
    });
    if (!role) {
      role = await prisma.role.create({
        data: { tenantId: tenant.id, ...r },
      });
    } else {
      role = await prisma.role.update({
        where: { id: role.id },
        data: { permisos: r.permisos },
      });
    }
    roles[r.nombre] = role;
  }
  console.log(`✅ Roles: ${Object.keys(roles).join(', ')}`);

  // ═══ 3. PERSONAL ═══
  const passwordHash = await bcrypt.hash('admin123', 12);
  const adminPinHash = await bcrypt.hash('0000', 12);

  const admin = await prisma.personal.upsert({
    where: { tenantId_username: { tenantId: tenant.id, username: 'admin' } },
    update: { pinAcceso: adminPinHash },
    create: {
      tenantId: tenant.id,
      nombreCompleto: 'Carlos Admin',
      username: 'admin',
      passwordHash,
      pinAcceso: adminPinHash,
      rolId: roles.admin.id,
      activo: true,
    },
  });

  const gerente = await prisma.personal.upsert({
    where: { tenantId_username: { tenantId: tenant.id, username: 'maria.g' } },
    update: {},
    create: {
      tenantId: tenant.id,
      nombreCompleto: 'María García',
      username: 'maria.g',
      passwordHash: await bcrypt.hash('gerente123', 12),
      pinAcceso: await bcrypt.hash('5678', 12),
      rolId: roles.gerente.id,
      activo: true,
    },
  });

  const mesero = await prisma.personal.upsert({
    where: { tenantId_username: { tenantId: tenant.id, username: 'pedro.m' } },
    update: {},
    create: {
      tenantId: tenant.id,
      nombreCompleto: 'Pedro Martínez',
      username: 'pedro.m',
      passwordHash: await bcrypt.hash('mesero123', 12),
      pinAcceso: await bcrypt.hash('1234', 12),
      rolId: roles.mesero.id,
      activo: true,
    },
  });

  const cocinero = await prisma.personal.upsert({
    where: { tenantId_username: { tenantId: tenant.id, username: 'juan.c' } },
    update: {},
    create: {
      tenantId: tenant.id,
      nombreCompleto: 'Juan Cocinero',
      username: 'juan.c',
      passwordHash: await bcrypt.hash('cocina123', 12),
      pinAcceso: await bcrypt.hash('9999', 12),
      rolId: roles.cocinero.id,
      activo: true,
    },
  });
  console.log(
    `✅ Personal: ${admin.nombreCompleto}, ${gerente.nombreCompleto}, ${mesero.nombreCompleto}, ${cocinero.nombreCompleto}`,
  );

  // ═══ 4. ZONAS Y MESAS ═══
  const existingZonas = await prisma.zona.findMany({ where: { tenantId: tenant.id } });
  if (existingZonas.length === 0) {
    const zonaTerraza = await prisma.zona.create({
      data: { tenantId: tenant.id, nombre: 'Terraza', orden: 1 },
    });
    const zonaSalon = await prisma.zona.create({
      data: { tenantId: tenant.id, nombre: 'Salón Principal', orden: 2 },
    });
    const zonaBarra = await prisma.zona.create({
      data: { tenantId: tenant.id, nombre: 'Barra', orden: 3 },
    });

    const mesasData = [
      { numeroMesa: 'T-01', zonaId: zonaTerraza.id, capacidad: 4 },
      { numeroMesa: 'T-02', zonaId: zonaTerraza.id, capacidad: 6 },
      { numeroMesa: 'T-03', zonaId: zonaTerraza.id, capacidad: 2 },
      { numeroMesa: 'S-01', zonaId: zonaSalon.id, capacidad: 4 },
      { numeroMesa: 'S-02', zonaId: zonaSalon.id, capacidad: 8 },
      { numeroMesa: 'S-03', zonaId: zonaSalon.id, capacidad: 4 },
      { numeroMesa: 'B-01', zonaId: zonaBarra.id, capacidad: 1 },
      { numeroMesa: 'B-02', zonaId: zonaBarra.id, capacidad: 1 },
    ];

    for (const m of mesasData) {
      await prisma.mesa.create({ data: { tenantId: tenant.id, ...m } });
    }
    console.log('✅ Zonas: 3 zonas con 8 mesas');
  } else {
    console.log('⏭️  Zonas ya existen, saltando...');
  }

  // ═══ 5. CATEGORÍAS Y PRODUCTOS ═══
  const existingCats = await prisma.categoria.findMany({ where: { tenantId: tenant.id } });
  if (existingCats.length === 0) {
    const catTacos = await prisma.categoria.create({
      data: { tenantId: tenant.id, nombre: 'Tacos', color: '#E74C3C', orden: 1 },
    });
    const catBebidas = await prisma.categoria.create({
      data: { tenantId: tenant.id, nombre: 'Bebidas', color: '#3498DB', orden: 2 },
    });
    const catEntradas = await prisma.categoria.create({
      data: { tenantId: tenant.id, nombre: 'Entradas', color: '#2ECC71', orden: 3 },
    });
    const catPostres = await prisma.categoria.create({
      data: { tenantId: tenant.id, nombre: 'Postres', color: '#9B59B6', orden: 4 },
    });
    const catEspeciales = await prisma.categoria.create({
      data: { tenantId: tenant.id, nombre: 'Especiales', color: '#F39C12', orden: 5 },
    });

    const modTermino = await prisma.modificadorGrupo.create({
      data: {
        tenantId: tenant.id,
        nombre: 'Término de carne',
        seleccionMin: 1,
        seleccionMax: 1,
        opciones: {
          create: [
            { nombre: 'Término medio', precioExtra: 0, orden: 1 },
            { nombre: 'Bien cocido', precioExtra: 0, orden: 2 },
            { nombre: 'Tres cuartos', precioExtra: 0, orden: 3 },
          ],
        },
      },
    });

    const modExtras = await prisma.modificadorGrupo.create({
      data: {
        tenantId: tenant.id,
        nombre: 'Extras',
        seleccionMin: 0,
        seleccionMax: 3,
        opciones: {
          create: [
            { nombre: 'Guacamole', precioExtra: 15.0, orden: 1 },
            { nombre: 'Queso extra', precioExtra: 10.0, orden: 2 },
            { nombre: 'Cebolla asada', precioExtra: 8.0, orden: 3 },
          ],
        },
      },
    });

    const productos = [
      { nombre: 'Taco al Pastor', precio: 25.0, categoriaId: catTacos.id },
      { nombre: 'Taco de Bistec', precio: 30.0, categoriaId: catTacos.id },
      { nombre: 'Taco de Suadero', precio: 28.0, categoriaId: catTacos.id },
      { nombre: 'Quesadilla de Chicharrón', precio: 35.0, categoriaId: catTacos.id },
      { nombre: 'Gringa', precio: 40.0, categoriaId: catTacos.id },
      { nombre: 'Agua de Horchata', precio: 30.0, categoriaId: catBebidas.id },
      { nombre: 'Agua de Jamaica', precio: 30.0, categoriaId: catBebidas.id },
      { nombre: 'Refresco', precio: 25.0, categoriaId: catBebidas.id },
      { nombre: 'Cerveza', precio: 45.0, categoriaId: catBebidas.id },
      { nombre: 'Michelada', precio: 65.0, categoriaId: catBebidas.id },
      { nombre: 'Guacamole con Totopos', precio: 85.0, categoriaId: catEntradas.id },
      { nombre: 'Queso Fundido', precio: 95.0, categoriaId: catEntradas.id },
      { nombre: 'Volcanes', precio: 45.0, categoriaId: catEspeciales.id },
      { nombre: 'Flan Napolitano', precio: 45.0, categoriaId: catPostres.id },
      { nombre: 'Churros', precio: 40.0, categoriaId: catPostres.id },
    ];

    for (const p of productos) {
      const producto = await prisma.producto.create({
        data: { tenantId: tenant.id, ...p },
      });
      if (p.categoriaId === catTacos.id || p.categoriaId === catEspeciales.id) {
        await prisma.productoModificador.createMany({
          data: [
            { productoId: producto.id, grupoId: modTermino.id },
            { productoId: producto.id, grupoId: modExtras.id },
          ],
        });
      }
    }
    console.log(
      `✅ Catálogo: 5 categorías, ${productos.length} productos, 2 grupos de modificadores`,
    );
  } else {
    console.log('⏭️  Catálogo ya existe, saltando...');
  }

  console.log('\n🎉 ¡Seed completado!');
  console.log('\n📋 Credenciales de prueba:');
  console.log('   Slug: tacos-el-patron');
  console.log('   Admin:   admin / admin123 (PIN: 0000)');
  console.log('   Gerente: maria.g / gerente123 (PIN: 5678)');
  console.log('   Mesero:  pedro.m / mesero123 (PIN: 1234)');
}

main()
  .catch((e) => {
    console.error('❌ Error en seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
