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
      const tablesWithTenantId = await prisma.$queryRaw<Array<{ table_name: string }>>`
        SELECT table_name 
        FROM information_schema.columns 
        WHERE column_name = 'tenant_id' AND table_schema = 'public'
      `;

      for (const t of tablesWithTenantId) {
        const pgClass = await prisma.$queryRawUnsafe<Array<{ rls: boolean; forzado: boolean }>>(`
          SELECT relrowsecurity as rls, relforcerowsecurity as forzado
          FROM pg_class
          WHERE relname = '${t.table_name}'
        `);
        expect(pgClass.length).toBe(1);
        expect(pgClass[0].rls).toBe(true);
        expect(pgClass[0].forzado).toBe(true);

        const policies = await prisma.$queryRawUnsafe<Array<{ policyname: string }>>(`
          SELECT policyname FROM pg_policies WHERE tablename = '${t.table_name}'
        `);
        expect(policies.length).toBeGreaterThan(0);
      }
    });
  });

  describe('2. Aislamiento de Seguridad', () => {
    it('El arranque falla si el rol de la app (app_user) puede saltarse RLS', async () => {
      const roles = await prisma.$queryRaw<Array<{ rolname: string; rolbypassrls: boolean }>>`
        SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = 'app_user'
      `;
      expect(roles.length).toBe(1);
      expect(roles[0].rolbypassrls).toBe(false);
    });
  });

  describe('3. Registro de Restaurante Seguro', () => {
    it('Permite registrar un nuevo restaurante con su UUID pre-asignado atómicamente', async () => {
      const payload = {
        nombreRestaurante: 'Restaurante Test ' + Date.now(),
        slug: 'restaurante-test-' + Date.now(),
        nombreCompleto: 'Admin Test',
        username: 'admin_' + Date.now(),
        password: 'password123',
      };
      // Al no declarar app.setGlobalPrefix('api/v1') en el helper de test, apuntamos a la raíz del controlador
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send(payload);
      expect(response.status).toBe(201);
      const rawCookies = response.headers['set-cookie'];
      const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
      expect(cookies.some((c: string) => c.startsWith('access_token=') && c.includes('HttpOnly'))).toBe(true);
      expect(cookies.some((c: string) => c.startsWith('refresh_token=') && c.includes('HttpOnly'))).toBe(true);
      expect(response.body.token).toBeUndefined();
      expect(response.body.tenant.slug).toBe(payload.slug);
    });
  });
});
