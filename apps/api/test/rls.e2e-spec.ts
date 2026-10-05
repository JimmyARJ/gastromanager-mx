import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { bootstrapE2EApp } from './helpers';
import * as request from 'supertest';

describe('Pruebas Base: Seguridad RLS y Aislamiento (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const bootstrap = await bootstrapE2EApp();
    app = bootstrap.app;
    prisma = bootstrap.prisma;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('1. RLS Meta-Test: Todas las tablas con tenant_id deben estar protegidas', () => {
    it('Debe tener RLS activo y FORZADO en cada tabla aplicable', async () => {
      // 1. Obtener tablas con columna tenant_id
      const tablesWithTenantId: Array<{ table_name: string }> = await prisma.$queryRaw\
        SELECT table_name 
        FROM information_schema.columns 
        WHERE column_name = 'tenant_id' AND table_schema = 'public'
      \;

      for (const t of tablesWithTenantId) {
        // 2. Verificar que RLS esté activo (rowsecurity = true) y forzado (forcerowsecurity = true)
        const pgClass: any[] = await prisma.$queryRawUnsafe(\
          SELECT relrowsecurity as rls, relforcerowsecurity as forzado
          FROM pg_class
          WHERE relname = '\ + t.table_name + \'
        \);
        
        expect(pgClass.length).toBe(1);
        expect(pgClass[0].rls).toBe(true);
        expect(pgClass[0].forzado).toBe(true);

        // 3. Verificar que exista al menos una política para esta tabla
        const policies: any[] = await prisma.$queryRawUnsafe(\
          SELECT * FROM pg_policies WHERE tablename = '\ + t.table_name + \'
        \);
        expect(policies.length).toBeGreaterThan(0);
      }
    });
  });

  describe('2. Aislamiento de Seguridad', () => {
    it('El arranque falla si el rol de la app (app_user) puede saltarse RLS', async () => {
      // app_user NO debe tener el atributo BYPASSRLS
      const roles: any[] = await prisma.$queryRaw\
        SELECT rolname, rolbypasserls FROM pg_roles WHERE rolname = 'app_user'
      \;
      
      expect(roles.length).toBe(1);
      expect(roles[0].rolbypasserls).toBe(false);
    });
  });

  describe('3. Registro de Restaurante (BUG ESPERADO EN SPRINT 0)', () => {
    it('Falla al registrar restaurante porque el rol/personal insertado viola RLS (Bug actual)', async () => {
      // Esta prueba REPRODUCE el bug que arreglaremos en el Paso 2
      // El endpoint register no setea el current_tenant_id antes de insertar,
      // lo cual debería lanzar un error de base de datos 'new row violates row-level security policy'.
      const payload = {
        nombre: 'Restaurante Test',
        slug: 'restaurante-test',
        nombreAdmin: 'Admin Test',
        emailAdmin: 'admin@test.com',
        username: 'admin',
        password: 'password123',
      };

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(payload);

      // Actualmente esperamos que falle con un 500 debido al error de Postgres
      expect(response.status).toBe(500);
      expect(response.body.message).toContain('Internal server error');
    });
  });
});
