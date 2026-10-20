import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { bootstrapE2EApp } from './helpers';

function extractCookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((c: string) => c.split(';')[0]).join('; ');
}

describe('Sprint 1.5 — Remediación Integral y Operación Completa (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const slug = `rest-e2e-${Date.now()}`;
  let adminCookie = '';
  let meseroCookie = '';
  let cajeroCookie = '';
  let cocineroCookie = '';

  let zonaId = 0;
  let mesaId = 0;
  let categoriaId = 0;
  let productoId = 0;
  let modOpcionId = 0;
  let turnoId = 0;
  let ordenId = '';

  beforeAll(async () => {
    const boot = await bootstrapE2EApp();
    app = boot.app;
    prisma = boot.prisma;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Sesiones seguras: registro emite cookies httpOnly, rota refresh token y detecta reuso', async () => {
    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        nombreRestaurante: 'Taquería E2E',
        slug,
        nombreCompleto: 'Admin General',
        username: 'admin_e2e',
        password: 'Password123!',
      });

    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeUndefined();
    const firstCookies = extractCookieHeader(reg);
    expect(firstCookies).toContain('access_token=');
    expect(firstCookies).toContain('refresh_token=');

    // Rotación válida de refresh token
    const ref1 = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', firstCookies);
    expect(ref1.status).toBe(201);
    const secondCookies = extractCookieHeader(ref1);

    // Reutilización del primer refresh token -> Brecha detectada (401) e invalida la familia
    const reuse = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', firstCookies);
    expect(reuse.status).toBe(401);

    // El segundo refresh token también queda revocado por pertenecer a la misma familia
    const afterBreach = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', secondCookies);
    expect(afterBreach.status).toBe(401);

    // Nuevo login limpio para continuar la operación
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ slug, username: 'admin_e2e', password: 'Password123!' });
    expect(loginRes.status).toBe(201);
    adminCookie = extractCookieHeader(loginRes);
  });

  it('2. Configuración de personal, login por PIN contra pinAcceso y matriz RBAC', async () => {
    const rolesRes = await request(app.getHttpServer())
      .get('/configuracion/roles')
      .set('Cookie', adminCookie);
    expect(rolesRes.status).toBe(200);

    const roles: Array<{ id: number; nombre: string }> = rolesRes.body;
    const rolMesero = roles.find((r) => r.nombre === 'mesero')!;
    const rolCajero = roles.find((r) => r.nombre === 'cajero')!;
    const rolCocinero = roles.find((r) => r.nombre === 'cocinero')!;
    const rolGerente = roles.find((r) => r.nombre === 'gerente')!;

    // Crear gerente con PIN supervisor 9999
    const gerRes = await request(app.getHttpServer())
      .post('/configuracion/personal')
      .set('Cookie', adminCookie)
      .send({
        nombreCompleto: 'Gerente Sup',
        username: 'gerente1',
        password: 'Password123!',
        pin: '9999',
        rolId: rolGerente.id,
      });
    expect(gerRes.status).toBe(201);

    // Crear mesero con PIN 1234
    const mesRes = await request(app.getHttpServer())
      .post('/configuracion/personal')
      .set('Cookie', adminCookie)
      .send({
        nombreCompleto: 'Mesero Uno',
        username: 'mesero1',
        password: 'Password123!',
        pin: '1234',
        rolId: rolMesero.id,
      });
    expect(mesRes.status).toBe(201);

    // Crear cajero y cocinero
    await request(app.getHttpServer())
      .post('/configuracion/personal')
      .set('Cookie', adminCookie)
      .send({
        nombreCompleto: 'Cajero Uno',
        username: 'cajero1',
        password: 'Password123!',
        pin: '2222',
        rolId: rolCajero.id,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/configuracion/personal')
      .set('Cookie', adminCookie)
      .send({
        nombreCompleto: 'Cocinero Uno',
        username: 'cocinero1',
        password: 'Password123!',
        pin: '3333',
        rolId: rolCocinero.id,
      })
      .expect(201);

    // Login por PIN del mesero (debe validar contra pinAcceso, no passwordHash)
    const pinLogin = await request(app.getHttpServer())
      .post('/auth/pin')
      .send({ slug, username: 'mesero1', pin: '1234' });
    expect(pinLogin.status).toBe(201);
    meseroCookie = extractCookieHeader(pinLogin);

    const cajeroLogin = await request(app.getHttpServer())
      .post('/auth/pin')
      .send({ slug, username: 'cajero1', pin: '2222' });
    expect(cajeroLogin.status).toBe(201);
    cajeroCookie = extractCookieHeader(cajeroLogin);

    const cocineroLogin = await request(app.getHttpServer())
      .post('/auth/pin')
      .send({ slug, username: 'cocinero1', pin: '3333' });
    expect(cocineroLogin.status).toBe(201);
    cocineroCookie = extractCookieHeader(cocineroLogin);

    // Matriz RBAC: mesero NO puede crear categorías (catalogo:editar) ni abrir turno (turnos:abrir)
    await request(app.getHttpServer())
      .post('/catalogo/categorias')
      .set('Cookie', meseroCookie)
      .send({ nombre: 'Prohibida' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/configuracion/turnos/abrir')
      .set('Cookie', meseroCookie)
      .send({ montoApertura: 500 })
      .expect(403);

    // Matriz RBAC: cocinero NO puede abrir turno, pero SÍ puede ver tickets de cocina
    await request(app.getHttpServer())
      .post('/configuracion/turnos/abrir')
      .set('Cookie', cocineroCookie)
      .send({ montoApertura: 500 })
      .expect(403);

    await request(app.getHttpServer())
      .get('/cocina/tickets')
      .set('Cookie', cocineroCookie)
      .expect(200);
  });

  it('3. Catálogo, apertura de turno y motor de precios en servidor con modificadores oficiales', async () => {
    // Admin configura zona, mesa, categoría, modificador y producto
    const zona = await request(app.getHttpServer())
      .post('/configuracion/zonas')
      .set('Cookie', adminCookie)
      .send({ nombre: 'Salón Principal', orden: 1 })
      .expect(201);
    zonaId = zona.body.id;

    const mesa = await request(app.getHttpServer())
      .post('/configuracion/mesas')
      .set('Cookie', adminCookie)
      .send({ numeroMesa: 'M-01', zonaId, capacidad: 4 })
      .expect(201);
    mesaId = mesa.body.id;

    const cat = await request(app.getHttpServer())
      .post('/catalogo/categorias')
      .set('Cookie', adminCookie)
      .send({ nombre: 'Tacos', orden: 1 })
      .expect(201);
    categoriaId = cat.body.id;

    const modGrupo = await request(app.getHttpServer())
      .post('/catalogo/modificadores')
      .set('Cookie', adminCookie)
      .send({
        nombre: 'Extras',
        seleccionMin: 0,
        seleccionMax: 2,
        opciones: [{ nombre: 'Con Queso', precioExtra: 16 }],
      })
      .expect(201);
    modOpcionId = modGrupo.body.opciones[0].id;

    const prod = await request(app.getHttpServer())
      .post('/catalogo/productos')
      .set('Cookie', adminCookie)
      .send({
        nombre: 'Orden de Pastor',
        precio: 100,
        categoriaId,
        modificadorGrupoIds: [modGrupo.body.id],
      })
      .expect(201);
    productoId = prod.body.id;

    // Cajero abre turno con $1,000.00
    const turno = await request(app.getHttpServer())
      .post('/configuracion/turnos/abrir')
      .set('Cookie', cajeroCookie)
      .send({ montoApertura: 1000 })
      .expect(201);
    turnoId = turno.body.id;

    // Mesero crea orden: 2x Orden de Pastor ($100) + Con Queso ($16) = $116 c/u -> Total $232.00 (Subtotal $200, IVA $32)
    const ordenRes = await request(app.getHttpServer())
      .post('/operaciones/ordenes')
      .set('Cookie', meseroCookie)
      .send({
        mesaId,
        numComensales: 2,
        detalles: [
          {
            productoId,
            cantidad: 2,
            modificadorOpcionIds: [modOpcionId],
          },
        ],
      });
    expect(ordenRes.status).toBe(201);
    ordenId = ordenRes.body.id;
    expect(ordenRes.body.folio).toBe('ORD-000001');
    expect(Number(ordenRes.body.total)).toBe(232);
    expect(Number(ordenRes.body.subtotal)).toBe(200);
    expect(Number(ordenRes.body.impuestos)).toBe(32);
  });

  it('4. Flujo de cocina (rondas, PREPARANDO y bump)', async () => {
    // Mesero envía a cocina (Ronda 1)
    const envRes = await request(app.getHttpServer())
      .post(`/operaciones/ordenes/${ordenId}/enviar-cocina`)
      .set('Cookie', meseroCookie)
      .expect(201);
    expect(envRes.body.ronda).toBe(1);
    expect(envRes.body.itemsEnviados).toBe(1);

    // Cocinero consulta tickets activos
    const tickets = await request(app.getHttpServer())
      .get('/cocina/tickets')
      .set('Cookie', cocineroCookie)
      .expect(200);
    expect(tickets.body.length).toBe(1);
    const detalleId = tickets.body[0].detalles[0].id;

    // Cocinero pasa a PREPARANDO
    await request(app.getHttpServer())
      .patch(`/cocina/detalles/${detalleId}/estado`)
      .set('Cookie', cocineroCookie)
      .send({ estado: 'PREPARANDO' })
      .expect(200);

    // Cocinero hace bump de la ronda 1
    const bump = await request(app.getHttpServer())
      .post(`/cocina/tickets/${ordenId}/rondas/1/bump`)
      .set('Cookie', cocineroCookie)
      .expect(201);
    expect(bump.body.bumped).toBe(1);
  });

  it('5. Descuento con PIN de supervisor, cobro idempotente, reglas de cierre/cancelación y Corte Z', async () => {
    // Mesero solicita descuento de $32 con PIN del gerente (9999) -> Nuevo total debe ser $200.00
    await request(app.getHttpServer())
      .post(`/operaciones/ordenes/${ordenId}/descuento`)
      .set('Cookie', meseroCookie)
      .send({
        tipo: 'monto',
        valor: 32,
        motivo: 'Cortesía parcial cliente frecuente',
        pinSupervisor: '9999',
      })
      .expect(201);

    const ordenTrasDesc = await request(app.getHttpServer())
      .get(`/operaciones/ordenes/${ordenId}`)
      .set('Cookie', meseroCookie)
      .expect(200);
    expect(Number(ordenTrasDesc.body.descuento)).toBe(32);
    expect(Number(ordenTrasDesc.body.total)).toBe(200);

    // No se puede cerrar orden con saldo pendiente
    await request(app.getHttpServer())
      .post(`/operaciones/ordenes/${ordenId}/cerrar`)
      .set('Cookie', cajeroCookie)
      .expect(400);

    // Pago 1 en efectivo ($100) con Idempotency-Key
    const idemKey = `idem-${Date.now()}`;
    const pago1 = await request(app.getHttpServer())
      .post('/operaciones/pagos')
      .set('Cookie', cajeroCookie)
      .send({
        ordenId: Number(ordenId),
        monto: 100,
        metodoPago: 'efectivo',
        idempotencyKey: idemKey,
      })
      .expect(201);

    // Repetir el mismo pago con la misma Idempotency-Key devuelve el mismo registro sin duplicar cobro
    const pago1Retry = await request(app.getHttpServer())
      .post('/operaciones/pagos')
      .set('Cookie', cajeroCookie)
      .send({
        ordenId: Number(ordenId),
        monto: 100,
        metodoPago: 'efectivo',
        idempotencyKey: idemKey,
      })
      .expect(201);
    expect(pago1Retry.body.id).toBe(pago1.body.id);

    // No se puede cancelar una orden que ya tiene pagos registrados
    await request(app.getHttpServer())
      .post(`/operaciones/ordenes/${ordenId}/cancelar`)
      .set('Cookie', adminCookie)
      .send({ motivo: 'Intento cancelar con pago' })
      .expect(409);

    // Intentar cobrar más del saldo restante ($100 restantes, intenta cobrar $150) -> 400
    await request(app.getHttpServer())
      .post('/operaciones/pagos')
      .set('Cookie', cajeroCookie)
      .send({
        ordenId: Number(ordenId),
        monto: 150,
        metodoPago: 'tarjeta',
      })
      .expect(400);

    // Pago 2 con tarjeta por el saldo restante ($100)
    await request(app.getHttpServer())
      .post('/operaciones/pagos')
      .set('Cookie', cajeroCookie)
      .send({
        ordenId: Number(ordenId),
        monto: 100,
        metodoPago: 'tarjeta',
        propinaMonto: 20,
      })
      .expect(201);

    // Ahora sí se puede cerrar la orden
    const ordenCerrada = await request(app.getHttpServer())
      .post(`/operaciones/ordenes/${ordenId}/cerrar`)
      .set('Cookie', cajeroCookie)
      .expect(201);
    expect(ordenCerrada.body.estatus).toBe('cerrada');

    // Movimiento de caja: retiro de $50 para hielo
    await request(app.getHttpServer())
      .post(`/configuracion/turnos/${turnoId}/movimientos`)
      .set('Cookie', cajeroCookie)
      .send({ tipo: 'RETIRO', monto: 50, motivo: 'Compra de hielo' })
      .expect(201);

    // Cerrar turno (Corte Z): Apertura 1000 + Efectivo 100 - Retiro 50 = 1050 esperado
    const cierre = await request(app.getHttpServer())
      .post(`/configuracion/turnos/${turnoId}/cerrar`)
      .set('Cookie', cajeroCookie)
      .send({ efectivoFisico: 1050 })
      .expect(201);
    expect(cierre.body.status).toBe('cerrado');
    expect(Number(cierre.body.efectivoEsperado)).toBe(1050);
    expect(Number(cierre.body.diferencia)).toBe(0);

    // Consultar Corte Z con usuario con permiso reportes:ver (admin)
    const corteZ = await request(app.getHttpServer())
      .get(`/configuracion/turnos/${turnoId}/corte`)
      .set('Cookie', adminCookie)
      .expect(200);
    expect(corteZ.body.esperado).toBe('1050.00');
    expect(corteZ.body.diferencia).toBe('0.00');
  });
});
