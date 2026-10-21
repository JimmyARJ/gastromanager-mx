import { PrismaClient, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { ROLES_DEFAULT } from '@gastromanager/shared-types';

const prisma = new PrismaClient();
const Decimal = Prisma.Decimal;

async function main() {
  console.log('🌱 Sembrando datos de demostración en gastromanager_dev...\n');

  const slug = 'tacos-el-patron';
  const foundRows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM app_find_tenant_by_slug(${slug})
  `;
  const tenantId = foundRows[0]?.id ?? randomUUID();

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;

    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const graceUntil = new Date(trialEndsAt.getTime() + 7 * 24 * 60 * 60 * 1000);

    // 1. TENANT Y SUSCRIPCIÓN PRO (TRIAL 14 DÍAS)
    const tenant = await tx.tenant.upsert({
      where: { id: tenantId },
      update: {
        plan: 'PRO',
        maxMesas: 40,
        maxPersonal: 20,
        trialEndsAt,
        activo: true,
      },
      create: {
        id: tenantId,
        nombre: 'Tacos El Patrón',
        slug,
        plan: 'PRO',
        maxMesas: 40,
        maxPersonal: 20,
        trialEndsAt,
        configPropinas: { modo: 'mesero_100' },
        activo: true,
      },
    });

    const existingSub = await tx.subscription.findFirst({
      where: { tenantId: tenant.id },
    });
    if (!existingSub) {
      await tx.subscription.create({
        data: {
          tenantId: tenant.id,
          plan: 'PRO',
          status: 'trialing',
          estado: 'TRIALING',
          trialEndsAt,
          graceUntil,
        },
      });
    } else {
      await tx.subscription.update({
        where: { id: existingSub.id },
        data: {
          plan: 'PRO',
          status: 'trialing',
          estado: 'TRIALING',
          trialEndsAt,
          graceUntil,
        },
      });
    }
    console.log(`✅ Tenant: ${tenant.nombre} (${tenant.id}) — Plan PRO (TRIALING)`);

    // 2. ROLES (Sincronizados con ROLES_DEFAULT de @gastromanager/shared-types)
    const roles: Record<string, { id: number; nombre: string }> = {};
    for (const [nombreRol, permisos] of Object.entries(ROLES_DEFAULT)) {
      let role = await tx.role.findFirst({
        where: { tenantId: tenant.id, nombre: nombreRol },
      });
      if (!role) {
        role = await tx.role.create({
          data: {
            tenantId: tenant.id,
            nombre: nombreRol,
            permisos: [...permisos],
            esSistema: true,
          },
        });
      } else {
        role = await tx.role.update({
          where: { id: role.id },
          data: { permisos: [...permisos], esSistema: true },
        });
      }
      roles[nombreRol] = role;
    }
    console.log(`✅ Roles actualizados: ${Object.keys(roles).join(', ')}`);

    // 3. PERSONAL DE PRUEBA
    const staffList = [
      {
        username: 'admin',
        nombreCompleto: 'Carlos Admin (Dueño)',
        passwordPlain: 'admin123',
        pinPlain: '0000',
        rolId: roles.admin.id,
      },
      {
        username: 'maria.g',
        nombreCompleto: 'María García (Gerente)',
        passwordPlain: 'gerente123',
        pinPlain: '5678',
        rolId: roles.gerente.id,
      },
      {
        username: 'pedro.m',
        nombreCompleto: 'Pedro Martínez (Mesero)',
        passwordPlain: 'mesero123',
        pinPlain: '1234',
        rolId: roles.mesero.id,
      },
      {
        username: 'laura.c',
        nombreCompleto: 'Laura Cajera (Caja)',
        passwordPlain: 'cajero123',
        pinPlain: '4321',
        rolId: roles.cajero.id,
      },
      {
        username: 'juan.c',
        nombreCompleto: 'Juan Cocinero (KDS)',
        passwordPlain: 'cocina123',
        pinPlain: '9999',
        rolId: roles.cocinero.id,
      },
    ];

    for (const u of staffList) {
      const passwordHash = await bcrypt.hash(u.passwordPlain, 12);
      const pinAcceso = await bcrypt.hash(u.pinPlain, 12);
      await tx.personal.upsert({
        where: { tenantId_username: { tenantId: tenant.id, username: u.username } },
        update: {
          nombreCompleto: u.nombreCompleto,
          passwordHash,
          pinAcceso,
          rolId: u.rolId,
          activo: true,
          deletedAt: null,
          intentosFallidos: 0,
          bloqueadoHasta: null,
        },
        create: {
          tenantId: tenant.id,
          nombreCompleto: u.nombreCompleto,
          username: u.username,
          passwordHash,
          pinAcceso,
          rolId: u.rolId,
          activo: true,
        },
      });
    }
    console.log('✅ Personal configurado (admin, maria.g, pedro.m, laura.c, juan.c)');

    // Restaurar cualquier registro borrado lógicamente (soft-delete) por accidente
    await tx.zona.updateMany({ where: { tenantId: tenant.id }, data: { activa: true } });
    await tx.mesa.updateMany({ where: { tenantId: tenant.id }, data: { deletedAt: null } });
    await tx.categoria.updateMany({
      where: { tenantId: tenant.id },
      data: { deletedAt: null, activa: true },
    });
    await tx.producto.updateMany({
      where: { tenantId: tenant.id },
      data: { deletedAt: null, disponible: true },
    });
    await tx.insumo.updateMany({
      where: { tenantId: tenant.id },
      data: { deletedAt: null, activo: true },
    });

    // 4. ZONAS Y MESAS
    const existingZonas = await tx.zona.findMany({
      where: { tenantId: tenant.id, activa: true },
    });
    if (existingZonas.length === 0) {
      const zonaTerraza = await tx.zona.create({
        data: { tenantId: tenant.id, nombre: 'Terraza', orden: 1 },
      });
      const zonaSalon = await tx.zona.create({
        data: { tenantId: tenant.id, nombre: 'Salón Principal', orden: 2 },
      });
      const zonaBarra = await tx.zona.create({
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
        await tx.mesa.create({ data: { tenantId: tenant.id, ...m } });
      }
      console.log('✅ Zonas: 3 zonas con 8 mesas');
    }

    // 5. CATEGORÍAS Y PRODUCTOS
    const existingCats = await tx.categoria.findMany({ where: { tenantId: tenant.id } });
    if (existingCats.length === 0) {
      const catTacos = await tx.categoria.create({
        data: { tenantId: tenant.id, nombre: 'Tacos', color: '#E74C3C', orden: 1 },
      });
      const catBebidas = await tx.categoria.create({
        data: { tenantId: tenant.id, nombre: 'Bebidas', color: '#3498DB', orden: 2 },
      });
      const catEntradas = await tx.categoria.create({
        data: { tenantId: tenant.id, nombre: 'Entradas', color: '#2ECC71', orden: 3 },
      });

      const productos = [
        { nombre: 'Taco al Pastor', precio: 25.0, categoriaId: catTacos.id },
        { nombre: 'Taco de Bistec', precio: 30.0, categoriaId: catTacos.id },
        { nombre: 'Gringa al Pastor', precio: 45.0, categoriaId: catTacos.id },
        { nombre: 'Agua de Horchata', precio: 30.0, categoriaId: catBebidas.id },
        { nombre: 'Cerveza Artesanal', precio: 55.0, categoriaId: catBebidas.id },
        { nombre: 'Guacamole con Totopos', precio: 85.0, categoriaId: catEntradas.id },
      ];

      for (const p of productos) {
        await tx.producto.create({
          data: { tenantId: tenant.id, ...p },
        });
      }
      console.log(`✅ Catálogo: 3 categorías y ${productos.length} productos`);
    }

    // 6. INSUMOS, PROVEEDOR Y RECETA DEMO (SPRINT 2)
    const existingInsumos = await tx.insumo.findMany({ where: { tenantId: tenant.id } });
    if (existingInsumos.length === 0) {
      const carne = await tx.insumo.create({
        data: {
          tenantId: tenant.id,
          nombre: 'Carne al Pastor Marinada',
          unidadMedida: 'kg',
          stockActual: new Decimal('18.5000'),
          stockMinimo: new Decimal('5.0000'),
          costoUnitario: new Decimal('145.0000'),
          costoPromedio: new Decimal('145.0000'),
          activo: true,
        },
      });
      const tortilla = await tx.insumo.create({
        data: {
          tenantId: tenant.id,
          nombre: 'Tortilla Taquera de Maíz',
          unidadMedida: 'kg',
          stockActual: new Decimal('25.0000'),
          stockMinimo: new Decimal('5.0000'),
          costoUnitario: new Decimal('22.0000'),
          costoPromedio: new Decimal('22.0000'),
          activo: true,
        },
      });
      await tx.insumo.create({
        data: {
          tenantId: tenant.id,
          nombre: 'Aguacate Hass (Alerta Stock Bajo)',
          unidadMedida: 'kg',
          stockActual: new Decimal('1.8000'),
          stockMinimo: new Decimal('4.0000'),
          costoUnitario: new Decimal('72.0000'),
          costoPromedio: new Decimal('72.0000'),
          activo: true,
        },
      });

      await tx.proveedor.create({
        data: {
          tenantId: tenant.id,
          nombre: 'Distribuidora Cárnica El Patrón S.A. de C.V.',
          rfc: 'DCP190510AA1',
          contacto: 'Ing. Roberto Méndez',
          telefono: '55-8765-4321',
          email: 'ventas@carnicaelpatron.mx',
          activo: true,
        },
      });

      const prodPastor = await tx.producto.findFirst({
        where: { tenantId: tenant.id, nombre: 'Taco al Pastor' },
      });
      if (prodPastor) {
        await tx.receta.createMany({
          data: [
            {
              tenantId: tenant.id,
              productoId: prodPastor.id,
              insumoId: carne.id,
              cantidadRequerida: new Decimal('0.0450'),
              mermaEsperadaPct: new Decimal('5.00'),
            },
            {
              tenantId: tenant.id,
              productoId: prodPastor.id,
              insumoId: tortilla.id,
              cantidadRequerida: new Decimal('0.0600'),
              mermaEsperadaPct: new Decimal('0.00'),
            },
          ],
        });
        await tx.producto.update({
          where: { id: prodPastor.id },
          data: { esInventariable: true },
        });
      }
      console.log('✅ Inventario Demo: 3 insumos, 1 proveedor y receta de Taco al Pastor');
    } else {
      // Asegurar que la Tortilla Taquera de Maíz esté en kilos (kg) y no por pieza
      const tortillaExistente = existingInsumos.find((i) =>
        i.nombre.toLowerCase().includes('tortilla'),
      );
      if (tortillaExistente && tortillaExistente.unidadMedida === 'pza') {
        await tx.insumo.update({
          where: { id: tortillaExistente.id },
          data: {
            unidadMedida: 'kg',
            stockActual: new Decimal('25.0000'),
            stockMinimo: new Decimal('5.0000'),
            costoUnitario: new Decimal('22.0000'),
            costoPromedio: new Decimal('22.0000'),
          },
        });
        await tx.receta.updateMany({
          where: { tenantId: tenant.id, insumoId: tortillaExistente.id },
          data: { cantidadRequerida: new Decimal('0.0600') },
        });
        console.log('✅ Tortilla Taquera de Maíz actualizada a unidad en kilos (kg)');
      }
    }

    // Sincronizar platillos de órdenes abiertas que hayan quedado sin enviadoACocina
    const ordenesAbiertas = await tx.orden.findMany({
      where: { tenantId: tenant.id, estatus: 'abierta' },
      select: { id: true },
    });
    if (ordenesAbiertas.length > 0) {
      await tx.detalleOrden.updateMany({
        where: {
          ordenId: { in: ordenesAbiertas.map((o) => o.id) },
          enviadoACocina: false,
        },
        data: {
          enviadoACocina: true,
          horaEnviado: new Date(),
          ronda: 1,
          estado: 'PENDIENTE',
        },
      });
    }
  });

  console.log('\n🎉 ¡Seed completado exitosamente!');
}

main()
  .catch((e) => {
    console.error('❌ Error en seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
