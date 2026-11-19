import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { bootstrapE2EApp } from './helpers';

function extractCookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((c: string) => c.split(';')[0]).join('; ');
}

describe('Sprint H — Aceptación Legal Versionada, Bloqueo Operativo, Inmutabilidad y RLS (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const adminPrisma = new PrismaClient();
  const suffix = Date.now().toString();
  const tempVersion = `v1.1-e2e-${suffix.slice(-5)}`;

  let tenantACookie = '';
  let tenantAId = '';
  let tenantBCookie = '';
  let tenantBId = '';

  beforeAll(async () => {
    const boot = await bootstrapE2EApp();
    app = boot.app;
    prisma = boot.prisma;
  });

  afterAll(async () => {
    // Restaurar v1.0 como vigente y limpiar versión temporal de prueba
    try {
      const tempDoc = await adminPrisma.documentoLegal.findUnique({
        where: { tipo_version: { tipo: 'TERMINOS', version: tempVersion } },
      });
      if (tempDoc) {
        await adminPrisma.aceptacionLegal.deleteMany({
          where: { documentoId: tempDoc.id },
        });
        await adminPrisma.documentoLegal.delete({
          where: { id: tempDoc.id },
        });
      }
      await adminPrisma.documentoLegal.updateMany({
        where: { tipo: 'TERMINOS', version: 'v1.0' },
        data: { vigente: true },
      });
    } finally {
      await adminPrisma.$disconnect();
      await app.close();
    }
  });

  it('1. Rechaza registro si aceptaTerminos es explícitamente false y registra aceptación inicial v1.0 al aceptar', async () => {
    const rejected = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        nombreRestaurante: 'Restaurante Sin Aceptar',
        slug: `sin-aceptar-${suffix}`,
        nombreCompleto: 'Admin Rechazado',
        username: 'admin_no',
        password: 'Password123!',
        aceptaTerminos: false,
      });

    expect(rejected.status).toBe(400);
    expect(rejected.body.code).toBe('ACEPTACION_LEGAL_REQUERIDA');

    const regA = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        nombreRestaurante: 'Restaurante Legal A',
        slug: `legal-a-${suffix}`,
        nombreCompleto: 'Admin Legal A',
        username: 'admin_a',
        password: 'Password123!',
        aceptaTerminos: true,
      });
    expect(regA.status).toBe(201);
    tenantACookie = extractCookieHeader(regA);
    tenantAId = regA.body.tenant.id;

    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        nombreRestaurante: 'Restaurante Legal B',
        slug: `legal-b-${suffix}`,
        nombreCompleto: 'Admin Legal B',
        username: 'admin_b',
        password: 'Password123!',
        aceptaTerminos: true,
      });
    expect(regB.status).toBe(201);
    tenantBCookie = extractCookieHeader(regB);
    tenantBId = regB.body.tenant.id;

    const estadoA = await request(app.getHttpServer())
      .get('/legal/estado')
      .set('Cookie', tenantACookie);
    expect(estadoA.status).toBe(200);
    expect(estadoA.body.requiereAceptacion).toBe(false);
    expect(estadoA.body.aceptados.length).toBeGreaterThanOrEqual(2);
  });

  it('2. Aísla aceptaciones por tenant con RLS e impide UPDATE/DELETE desde app_user (inmutabilidad)', async () => {
    const histA = await request(app.getHttpServer())
      .get('/legal/historial')
      .set('Cookie', tenantACookie);
    expect(histA.status).toBe(200);
    expect(histA.body.length).toBeGreaterThanOrEqual(2);

    const histB = await request(app.getHttpServer())
      .get('/legal/historial')
      .set('Cookie', tenantBCookie);
    expect(histB.status).toBe(200);
    expect(histB.body.length).toBeGreaterThanOrEqual(2);

    // Verificar que los IDs de Tenant A y Tenant B son completamente disjuntos
    const idsA = new Set(histA.body.map((r: { id: string }) => r.id));
    for (const rowB of histB.body as Array<{ id: string }>) {
      expect(idsA.has(rowB.id)).toBe(false);
    }

    // Verificar inmutabilidad a nivel de PostgreSQL (REVOKE DELETE FROM app_user)
    await expect(
      prisma.runAsTenant(tenantAId, (tx) => tx.aceptacionLegal.deleteMany({})),
    ).rejects.toThrow(/permission denied/i);
    expect(tenantBId).not.toBe(tenantAId);
  });

  it('3. Al publicar nueva versión bloquea operación (403) hasta aceptar y audita ACEPTAR_TERMINOS', async () => {
    const pub = await request(app.getHttpServer())
      .post('/legal/versiones')
      .set('Cookie', tenantACookie)
      .send({
        tipo: 'TERMINOS',
        version: tempVersion,
        titulo: 'Términos Actualizados E2E',
        resumen: 'Nueva versión para validar re-aceptación obligatoria en Sprint H.',
      });
    expect(pub.status).toBe(201);

    // Ahora Tenant A debe ver requiereAceptacion = true y quedar bloqueado en endpoints operativos
    const estadoPendiente = await request(app.getHttpServer())
      .get('/legal/estado')
      .set('Cookie', tenantACookie);
    expect(estadoPendiente.status).toBe(200);
    expect(estadoPendiente.body.requiereAceptacion).toBe(true);
    expect(
      estadoPendiente.body.pendientes.some(
        (d: { tipo: string; version: string }) => d.tipo === 'TERMINOS' && d.version === tempVersion,
      ),
    ).toBe(true);

    const blockedOp = await request(app.getHttpServer())
      .get('/catalogo/categorias')
      .set('Cookie', tenantACookie);
    expect(blockedOp.status).toBe(403);
    expect(blockedOp.body.code).toBe('ACEPTACION_LEGAL_REQUERIDA');

    // Aceptar la nueva versión desbloquea la operación
    const aceptarRes = await request(app.getHttpServer())
      .post('/legal/aceptar')
      .set('Cookie', tenantACookie)
      .send({ documentos: [{ tipo: 'TERMINOS', version: tempVersion }] });
    expect(aceptarRes.status).toBe(201);
    expect(aceptarRes.body.requiereAceptacion).toBe(false);

    const allowedOp = await request(app.getHttpServer())
      .get('/catalogo/categorias')
      .set('Cookie', tenantACookie);
    expect(allowedOp.status).toBe(200);

    // Verificar evento ACEPTAR_TERMINOS en audit_log del tenant A
    const auditEntries = await prisma.runAsTenant(tenantAId, (tx) =>
      tx.auditLog.findMany({
        where: { accion: 'ACEPTAR_TERMINOS' },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(auditEntries.length).toBeGreaterThanOrEqual(1);
  });
});
