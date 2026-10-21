import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import Stripe = require('stripe');
import { PrismaService } from '../src/prisma/prisma.service';
import { bootstrapE2EApp } from './helpers';
import {
  BILLING_PROVIDER,
  BillingProvider,
  ProviderSubscriptionSnapshot,
} from '../src/modules/billing/ports/billing-provider.port';
import { STRIPE_API_VERSION } from '../src/modules/billing/providers/stripe-billing.provider';

function extractCookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((c: string) => c.split(';')[0]).join('; ');
}

describe('Sprint 2 — Monetización e Inventario (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let billingProvider: BillingProvider;
  let stripeSdk: Stripe;

  const slugA = `rest-s2a-${Date.now()}`;
  const slugB = `rest-s2b-${Date.now()}`;
  let tenantAId = '';
  let tenantBId = '';

  let adminACookie = '';
  let adminBCookie = '';

  let rolGerenteAId = 0;
  let rolMeseroAId = 0;
  let zonaAId = 0;
  let mesaAId = 0;
  let categoriaAId = 0;
  let productoTacoId = 0;
  let turnoAId = 0;
  let ordenAbiertaAntesDeSuspensionId = '';

  let insumoCarneId = 0;
  let insumoTortillaId = 0;
  let proveedorAId = 0;

  let mockSubscriptionSnapshot: ProviderSubscriptionSnapshot;

  beforeAll(async () => {
    const boot = await bootstrapE2EApp();
    app = boot.app;
    prisma = boot.prisma;
    billingProvider = app.get<BillingProvider>(BILLING_PROVIDER);

    stripeSdk = new Stripe(
      process.env.STRIPE_SECRET_KEY || 'sk_test_sprint2_dummy_secret_key',
      {
        apiVersion: STRIPE_API_VERSION,
        typescript: true,
      },
    );

    jest
      .spyOn(billingProvider, 'retrieveSubscription')
      .mockImplementation(async () => mockSubscriptionSnapshot);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Parte A — Monetización, Stripe Webhooks, Límites y Gating', () => {
    it('1. Registra Tenant A y Tenant B: nacen en TRIALING con trialEndsAt a +14 días y plan PRO', async () => {
      const regA = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          nombreRestaurante: 'Taquería Sprint 2 A',
          slug: slugA,
          nombreCompleto: 'Admin Tenant A',
          username: 'admin_a',
          password: 'Password123!',
        });
      expect(regA.status).toBe(201);
      adminACookie = extractCookieHeader(regA);
      tenantAId = regA.body.tenant.id;

      const regB = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          nombreRestaurante: 'Taquería Sprint 2 B',
          slug: slugB,
          nombreCompleto: 'Admin Tenant B',
          username: 'admin_b',
          password: 'Password123!',
        });
      expect(regB.status).toBe(201);
      adminBCookie = extractCookieHeader(regB);
      tenantBId = regB.body.tenant.id;

      const statusRes = await request(app.getHttpServer())
        .get('/billing/status')
        .set('Cookie', adminACookie);
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.plan).toBe('PRO');
      expect(statusRes.body.estado).toBe('TRIALING');
      expect(statusRes.body.estadoEfectivo).toBe('TRIALING');
      expect(statusRes.body.diasRestantesTrial).toBeGreaterThanOrEqual(13);
      expect(statusRes.body.diasRestantesTrial).toBeLessThanOrEqual(15);
    });

    it('2. Verifica límites del plan (maxUsuarios + 1 -> 402 LIMITE_DEL_PLAN) y bloqueo de función (ESENCIAL -> 402 FUNCION_NO_INCLUIDA)', async () => {
      // Cambiamos Tenant A temporalmente a ESENCIAL (maxUsuarios = 5, inventario = false)
      await prisma.runAsTenant(tenantAId, async (tx) => {
        await tx.tenant.update({
          where: { id: tenantAId },
          data: { plan: 'ESENCIAL', maxPersonal: 5, maxMesas: 10 },
        });
        await tx.subscription.updateMany({
          data: { plan: 'ESENCIAL' },
        });
      });

      // En ESENCIAL, llamar a /inventario/insumos devuelve 402 FUNCION_NO_INCLUIDA
      const invBloqueado = await request(app.getHttpServer())
        .get('/inventario/insumos')
        .set('Cookie', adminACookie);
      expect(invBloqueado.status).toBe(402);
      expect(invBloqueado.body.code).toBe('FUNCION_NO_INCLUIDA');
      expect(invBloqueado.body.funcion).toBe('inventario');
      expect(invBloqueado.body.planRequerido).toBe('PRO');

      const rolesRes = await request(app.getHttpServer())
        .get('/configuracion/roles')
        .set('Cookie', adminACookie);
      expect(rolesRes.status).toBe(200);
      const roles: Array<{ id: number; nombre: string }> = rolesRes.body;
      rolGerenteAId = roles.find((r) => r.nombre === 'gerente')!.id;
      rolMeseroAId = roles.find((r) => r.nombre === 'mesero')!.id;

      // Ya existe 1 usuario (admin_a). Creamos 4 más para llegar al tope de 5 en ESENCIAL.
      await request(app.getHttpServer())
        .post('/configuracion/personal')
        .set('Cookie', adminACookie)
        .send({
          nombreCompleto: 'Gerente A',
          username: 'gerente_a',
          password: 'Password123!',
          pin: '9999',
          rolId: rolGerenteAId,
        })
        .expect(201);

      for (let i = 1; i <= 3; i++) {
        await request(app.getHttpServer())
          .post('/configuracion/personal')
          .set('Cookie', adminACookie)
          .send({
            nombreCompleto: `Mesero ${i}`,
            username: `mesero_${i}`,
            password: 'Password123!',
            pin: `111${i}`,
            rolId: rolMeseroAId,
          })
          .expect(201);
      }

      // Intentar crear el usuario #6 en ESENCIAL -> 402 LIMITE_DEL_PLAN
      const sextoUsuario = await request(app.getHttpServer())
        .post('/configuracion/personal')
        .set('Cookie', adminACookie)
        .send({
          nombreCompleto: 'Mesero Excedente',
          username: 'mesero_excedente',
          password: 'Password123!',
          rolId: rolMeseroAId,
        });
      expect(sextoUsuario.status).toBe(402);
      expect(sextoUsuario.body.code).toBe('LIMITE_DEL_PLAN');
      expect(sextoUsuario.body.recurso).toBe('usuarios');
      expect(sextoUsuario.body.actual).toBe(5);
      expect(sextoUsuario.body.maximo).toBe(5);
    });

    it('3. Webhook firmado checkout.session.completed activa plan PRO anual y es idempotente al reenviar el mismo event.id', async () => {
      const customerId = `cus_e2e_${Date.now()}`;
      const subscriptionId = `sub_e2e_${Date.now()}`;
      const eventId = `evt_checkout_${Date.now()}`;

      await prisma.runAsTenant(tenantAId, async (tx) => {
        await tx.subscription.updateMany({
          data: { stripeCustomerId: customerId },
        });
      });

      const now = new Date();
      mockSubscriptionSnapshot = {
        subscriptionId,
        customerId,
        status: 'active',
        priceId: process.env.STRIPE_PRICE_PRO_ANUAL || 'price_pro_anual_dummy',
        metadata: {
          tenantId: tenantAId,
          plan: 'PRO',
          intervalo: 'anual',
        },
        trialEnd: null,
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 365 * 86_400_000),
        cancelAtPeriodEnd: false,
      };

      const payloadString = JSON.stringify({
        id: eventId,
        object: 'event',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: `cs_test_${Date.now()}`,
            object: 'checkout.session',
            customer: customerId,
            subscription: subscriptionId,
            client_reference_id: tenantAId,
            metadata: {
              tenantId: tenantAId,
              plan: 'PRO',
              intervalo: 'anual',
            },
          },
        },
      });

      const signature = stripeSdk.webhooks.generateTestHeaderString({
        payload: payloadString,
        secret:
          process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_sprint2_dummy_webhook_secret',
      });

      const whRes1 = await request(app.getHttpServer())
        .post('/billing/webhook')
        .set('Stripe-Signature', signature)
        .set('Content-Type', 'application/json')
        .send(payloadString);
      expect(whRes1.status).toBe(200);
      expect(whRes1.body).toEqual({
        received: true,
        duplicate: false,
        estado: 'ACTIVE',
        plan: 'PRO',
      });

      // Reenviar el mismo event.id -> 200 idempotente (duplicate: true)
      const whRes2 = await request(app.getHttpServer())
        .post('/billing/webhook')
        .set('Stripe-Signature', signature)
        .set('Content-Type', 'application/json')
        .send(payloadString);
      expect(whRes2.status).toBe(200);
      expect(whRes2.body).toEqual({
        received: true,
        duplicate: true,
      });

      // Verificar /billing/status actualizado a ACTIVE + PRO + anual
      const statusAfter = await request(app.getHttpServer())
        .get('/billing/status')
        .set('Cookie', adminACookie);
      expect(statusAfter.status).toBe(200);
      expect(statusAfter.body.plan).toBe('PRO');
      expect(statusAfter.body.estado).toBe('ACTIVE');
      expect(statusAfter.body.estadoEfectivo).toBe('ACTIVE');
      expect(statusAfter.body.intervalo).toBe('anual');
    });

    it('4. Prepara operación activa (zona, mesa, producto, turno y orden abierta) y valida suspensión segura: bloquea nuevas órdenes pero permite cobrar/cerrar la orden abierta y cerrar turno', async () => {
      // Crear zona y mesa
      const zonaRes = await request(app.getHttpServer())
        .post('/configuracion/zonas')
        .set('Cookie', adminACookie)
        .send({ nombre: 'Salón Principal' })
        .expect(201);
      zonaAId = zonaRes.body.id;

      const mesaRes = await request(app.getHttpServer())
        .post('/configuracion/mesas')
        .set('Cookie', adminACookie)
        .send({ numeroMesa: 'M-01', zonaId: zonaAId, capacidad: 4 })
        .expect(201);
      mesaAId = mesaRes.body.id;

      // Crear categoría y producto ($116.00 IVA incluido -> $100.00 sin IVA)
      const catRes = await request(app.getHttpServer())
        .post('/catalogo/categorias')
        .set('Cookie', adminACookie)
        .send({ nombre: 'Tacos', orden: 1 })
        .expect(201);
      categoriaAId = catRes.body.id;

      const prodRes = await request(app.getHttpServer())
        .post('/catalogo/productos')
        .set('Cookie', adminACookie)
        .send({
          nombre: 'Orden de Tacos al Pastor',
          precio: 116,
          categoriaId: categoriaAId,
          disponible: true,
        })
        .expect(201);
      productoTacoId = prodRes.body.id;

      // Abrir turno
      const turnoRes = await request(app.getHttpServer())
        .post('/configuracion/turnos/abrir')
        .set('Cookie', adminACookie)
        .send({ montoApertura: 1000 })
        .expect(201);
      turnoAId = turnoRes.body.id;

      // Abrir una orden mientras el restaurante está ACTIVE
      const ordenRes = await request(app.getHttpServer())
        .post('/operaciones/ordenes')
        .set('Cookie', adminACookie)
        .send({
          mesaId: mesaAId,
          numComensales: 2,
          detalles: [{ productoId: productoTacoId, cantidad: 1 }],
        })
        .expect(201);
      ordenAbiertaAntesDeSuspensionId = ordenRes.body.id;

      // Simular invoice.payment_failed por webhook -> PAST_DUE con gracia
      const subRow = await prisma.runAsTenant(tenantAId, (tx) =>
        tx.subscription.findFirst({ orderBy: { createdAt: 'desc' } }),
      );
      const customerId = subRow!.stripeCustomerId!;
      const subscriptionId = subRow!.stripeSubscriptionId!;

      mockSubscriptionSnapshot = {
        ...mockSubscriptionSnapshot,
        customerId,
        subscriptionId,
        status: 'past_due',
      };

      const failedPayload = JSON.stringify({
        id: `evt_failed_${Date.now()}`,
        object: 'event',
        type: 'invoice.payment_failed',
        data: {
          object: {
            id: `in_failed_${Date.now()}`,
            object: 'invoice',
            customer: customerId,
            parent: {
              subscription_details: {
                subscription: subscriptionId,
                metadata: { tenantId: tenantAId, plan: 'PRO', intervalo: 'anual' },
              },
            },
          },
        },
      });
      const failedSig = stripeSdk.webhooks.generateTestHeaderString({
        payload: failedPayload,
        secret:
          process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_sprint2_dummy_webhook_secret',
      });

      const failedWh = await request(app.getHttpServer())
        .post('/billing/webhook')
        .set('Stripe-Signature', failedSig)
        .set('Content-Type', 'application/json')
        .send(failedPayload);
      expect(failedWh.status).toBe(200);
      expect(failedWh.body.estado).toBe('PAST_DUE');

      // Vencer el periodo de gracia -> estadoEfectivo pasa a SUSPENDED
      await prisma.runAsTenant(tenantAId, async (tx) => {
        await tx.subscription.updateMany({
          data: {
            graceUntil: new Date(Date.now() - 86_400_000),
          },
        });
      });

      // Intentar abrir una NUEVA orden estando SUSPENDED -> 402 SUSCRIPCION_VENCIDA
      const nuevaOrdenBloqueada = await request(app.getHttpServer())
        .post('/operaciones/ordenes')
        .set('Cookie', adminACookie)
        .send({
          mesaId: mesaAId,
          numComensales: 2,
          detalles: [{ productoId: productoTacoId, cantidad: 1 }],
        });
      expect(nuevaOrdenBloqueada.status).toBe(402);
      expect(nuevaOrdenBloqueada.body.code).toBe('SUSCRIPCION_VENCIDA');
      expect(nuevaOrdenBloqueada.body.estadoEfectivo).toBe('SUSPENDED');

      // PERO cobrar y cerrar la orden que YA estaba abierta en salón SÍ se permite (@AllowWhenSuspended)
      const pagoEnSuspension = await request(app.getHttpServer())
        .post('/operaciones/pagos')
        .set('Cookie', adminACookie)
        .send({
          ordenId: Number(ordenAbiertaAntesDeSuspensionId),
          monto: 116,
          metodoPago: 'efectivo',
          propinaMonto: 15,
        });
      expect(pagoEnSuspension.status).toBe(201);

      const cierreOrdenEnSuspension = await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenAbiertaAntesDeSuspensionId}/cerrar`)
        .set('Cookie', adminACookie);
      expect(cierreOrdenEnSuspension.status).toBe(201);

      // Cerrar el turno actual también se permite (@AllowWhenSuspended)
      const cierreTurnoEnSuspension = await request(app.getHttpServer())
        .post(`/configuracion/turnos/${turnoAId}/cerrar`)
        .set('Cookie', adminACookie)
        .send({ efectivoFisico: 1131 });
      expect(cierreTurnoEnSuspension.status).toBe(201);

      // Reactivar la suscripción a ACTIVE y abrir un nuevo turno para las pruebas de inventario
      await prisma.runAsTenant(tenantAId, async (tx) => {
        await tx.subscription.updateMany({
          data: {
            estado: 'ACTIVE',
            status: 'active',
            graceUntil: new Date(Date.now() + 7 * 86_400_000),
          },
        });
      });

      await request(app.getHttpServer())
        .patch(`/operaciones/mesas/${mesaAId}`)
        .set('Cookie', adminACookie)
        .send({ estado: 'disponible' })
        .expect(200);

      const nuevoTurno = await request(app.getHttpServer())
        .post('/configuracion/turnos/abrir')
        .set('Cookie', adminACookie)
        .send({ montoApertura: 500 })
        .expect(201);
      turnoAId = nuevoTurno.body.id;

      // Verificar /onboarding/status (5/5 completado = 100%)
      const onbRes = await request(app.getHttpServer())
        .get('/onboarding/status')
        .set('Cookie', adminACookie)
        .expect(200);
      expect(onbRes.body.completadoPct).toBe(100);
    });
  });

  describe('Parte B — Inventario, Recetas, Costos y Aislamiento RLS', () => {
    it('5. Crea insumos (incluyendo importación CSV con rechazo de fórmulas), proveedor y registra Compra #1 y Compra #2 verificando CPP', async () => {
      // Rechazo de CSV injection (=cmd)
      const csvMalicioso = await request(app.getHttpServer())
        .post('/inventario/insumos/import-csv')
        .set('Cookie', adminACookie)
        .send({
          csvContent: 'nombre,unidadMedida\n=cmd|"/c calc"!A0,kg',
          aplicar: true,
        });
      expect(csvMalicioso.status).toBe(400);
      expect(csvMalicioso.body.code).toBe('CSV_FORMULA_PELIGROSA');

      // Crear insumo Carne al Pastor (stockInicial = 0, stockMinimo = 9.9500 kg)
      const carneRes = await request(app.getHttpServer())
        .post('/inventario/insumos')
        .set('Cookie', adminACookie)
        .send({
          nombre: 'Carne al Pastor',
          unidadMedida: 'kg',
          stockMinimo: '9.9500',
          stockInicial: '0.0000',
          costoUnitario: '0.0000',
        })
        .expect(201);
      insumoCarneId = carneRes.body.id;

      // Crear insumo Tortilla por import-csv (stockInicial = 100 pza, costoUnitario = 1.0000)
      const csvOk = await request(app.getHttpServer())
        .post('/inventario/insumos/import-csv')
        .set('Cookie', adminACookie)
        .send({
          csvContent:
            'nombre,unidadMedida,stockMinimo,costoUnitario,stockInicial\nTortilla Taquera,pza,20.0000,1.0000,100.0000',
          aplicar: true,
        })
        .expect(201);
      expect(csvOk.body.insertados).toBe(1);

      const listaInsumos = await request(app.getHttpServer())
        .get('/inventario/insumos')
        .set('Cookie', adminACookie)
        .expect(200);
      insumoTortillaId = (listaInsumos.body as Array<{ id: number; nombre: string }>).find(
        (i) => i.nombre === 'Tortilla Taquera',
      )!.id;

      // Crear proveedor
      const provRes = await request(app.getHttpServer())
        .post('/inventario/proveedores')
        .set('Cookie', adminACookie)
        .send({
          nombre: 'Carnes Selectas del Norte',
          rfc: 'CSN010101AAA',
          telefono: '5512345678',
        })
        .expect(201);
      proveedorAId = provRes.body.id;

      // Compra #1: 5 kg de Carne a $100.0000 -> stock = 5.0000, CPP = 100.0000
      await request(app.getHttpServer())
        .post('/inventario/compras')
        .set('Cookie', adminACookie)
        .send({
          proveedorId: proveedorAId,
          folioFactura: 'FAC-001',
          detalles: [
            {
              insumoId: insumoCarneId,
              cantidad: '5.0000',
              costoUnitario: '100.0000',
            },
          ],
        })
        .expect(201);

      // Compra #2: 5 kg de Carne a $200.0000 -> stock = 10.0000, CPP = (5*100 + 5*200)/10 = 150.0000
      await request(app.getHttpServer())
        .post('/inventario/compras')
        .set('Cookie', adminACookie)
        .send({
          proveedorId: proveedorAId,
          folioFactura: 'FAC-002',
          detalles: [
            {
              insumoId: insumoCarneId,
              cantidad: '5.0000',
              costoUnitario: '200.0000',
            },
          ],
        })
        .expect(201);

      const insumosRes = await request(app.getHttpServer())
        .get('/inventario/insumos')
        .set('Cookie', adminACookie)
        .expect(200);
      const carne = (insumosRes.body as Array<{ id: number; stockActual: string; costoPromedio: string }>).find(
        (i) => i.id === insumoCarneId,
      )!;
      expect(carne.stockActual).toBe('10.0000');
      expect(carne.costoPromedio).toBe('150.0000');
    });

    it('6. Configura receta con mermaEsperadaPct, descuenta stock al enviar a cocina (CONSUMO_VENTA) y alerta bajo stock sin bloquear la venta', async () => {
      // Configurar receta de Orden de Tacos al Pastor:
      // - 0.1000 kg Carne con 10% merma -> cantidadEfectiva = 0.1100 kg * $150 = $16.50
      // - 5.0000 pza Tortilla con 0% merma -> cantidadEfectiva = 5.0000 pza * $1 = $5.00
      // Costo total receta = $21.50; Precio sin IVA = $100.00 -> Food Cost % = 21.50%
      const recetaRes = await request(app.getHttpServer())
        .put(`/inventario/recetas/producto/${productoTacoId}`)
        .set('Cookie', adminACookie)
        .send({
          ingredientes: [
            {
              insumoId: insumoCarneId,
              cantidadRequerida: '0.1000',
              mermaEsperadaPct: '10.00',
            },
            {
              insumoId: insumoTortillaId,
              cantidadRequerida: '5.0000',
              mermaEsperadaPct: '0.00',
            },
          ],
        })
        .expect(200);

      expect(recetaRes.body.costoReceta).toBe('21.50');
      expect(recetaRes.body.foodCostPct).toBe('21.50');

      // Crear orden con 1 Orden de Tacos al Pastor y enviarla a cocina
      const ordenVenta = await request(app.getHttpServer())
        .post('/operaciones/ordenes')
        .set('Cookie', adminACookie)
        .send({
          mesaId: mesaAId,
          numComensales: 2,
          detalles: [{ productoId: productoTacoId, cantidad: 1 }],
        })
        .expect(201);

      const ordenVentaId = ordenVenta.body.id;

      await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenVentaId}/enviar-cocina`)
        .set('Cookie', adminACookie)
        .expect(201);

      // Verificar que Carne bajó a 9.8900 kg y aparece en soloStockBajo=true
      const bajoStockRes = await request(app.getHttpServer())
        .get('/inventario/insumos?soloStockBajo=true')
        .set('Cookie', adminACookie)
        .expect(200);
      const carneBajo = (bajoStockRes.body as Array<{ id: number; stockActual: string; bajoStock: boolean }>).find(
        (i) => i.id === insumoCarneId,
      )!;
      expect(carneBajo).toBeDefined();
      expect(carneBajo.stockActual).toBe('9.8900');
      expect(carneBajo.bajoStock).toBe(true);

      // Cobrar y cerrar esta orden para que aparezca en el reporte de Food Cost
      await request(app.getHttpServer())
        .post('/operaciones/pagos')
        .set('Cookie', adminACookie)
        .send({
          ordenId: Number(ordenVentaId),
          monto: 116,
          metodoPago: 'efectivo',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenVentaId}/cerrar`)
        .set('Cookie', adminACookie)
        .expect(201);

      await request(app.getHttpServer())
        .patch(`/operaciones/mesas/${mesaAId}`)
        .set('Cookie', adminACookie)
        .send({ estado: 'disponible' })
        .expect(200);
    });

    it('7. Cancelación antes de PREPARANDO genera REVERSA (restaura stock); cancelación en PREPARANDO genera MERMA (no restaura stock)', async () => {
      // Caso 1: Orden enviada a cocina y cancelada en estado PENDIENTE (antes de PREPARANDO) -> restaura stock a 9.8900
      const ordenPendiente = await request(app.getHttpServer())
        .post('/operaciones/ordenes')
        .set('Cookie', adminACookie)
        .send({
          mesaId: mesaAId,
          numComensales: 1,
          detalles: [{ productoId: productoTacoId, cantidad: 1 }],
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenPendiente.body.id}/enviar-cocina`)
        .set('Cookie', adminACookie)
        .expect(201);

      await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenPendiente.body.id}/cancelar`)
        .set('Cookie', adminACookie)
        .send({ motivo: 'Cliente cambió de opinión antes de preparar', pinSupervisor: '9999' })
        .expect(201);

      const insumosTrasReversa = await request(app.getHttpServer())
        .get('/inventario/insumos')
        .set('Cookie', adminACookie)
        .expect(200);
      const carneTrasReversa = (insumosTrasReversa.body as Array<{ id: number; stockActual: string }>).find(
        (i) => i.id === insumoCarneId,
      )!;
      expect(carneTrasReversa.stockActual).toBe('9.8900');

      // Caso 2: Orden enviada a cocina, pasa a PREPARANDO y luego se cancela -> genera REVERSA + MERMA (stock queda en 9.7800)
      const ordenEnCocina = await request(app.getHttpServer())
        .post('/operaciones/ordenes')
        .set('Cookie', adminACookie)
        .send({
          mesaId: mesaAId,
          numComensales: 1,
          detalles: [{ productoId: productoTacoId, cantidad: 1 }],
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenEnCocina.body.id}/enviar-cocina`)
        .set('Cookie', adminACookie)
        .expect(201);

      const detalleId = ordenEnCocina.body.detalles[0].id;
      await request(app.getHttpServer())
        .patch(`/cocina/detalles/${detalleId}/estado`)
        .set('Cookie', adminACookie)
        .send({ estado: 'PREPARANDO' })
        .expect(200);

      await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenEnCocina.body.id}/cancelar`)
        .set('Cookie', adminACookie)
        .send({ motivo: 'Cancelada ya en plancha', pinSupervisor: '9999' })
        .expect(201);

      const insumosTrasMerma = await request(app.getHttpServer())
        .get('/inventario/insumos')
        .set('Cookie', adminACookie)
        .expect(200);
      const carneTrasMerma = (insumosTrasMerma.body as Array<{ id: number; stockActual: string }>).find(
        (i) => i.id === insumoCarneId,
      )!;
      expect(carneTrasMerma.stockActual).toBe('9.7800');
    });

    it('8. Ejecuta conteo físico con diferencia -> genera AJUSTE y cuadra reporte de inventario y Food Cost', async () => {
      // Carne tiene 9.7800 kg; contamos físicamente 9.5000 kg (diferencia = -0.2800 kg)
      const conteoRes = await request(app.getHttpServer())
        .post('/inventario/conteo-fisico')
        .set('Cookie', adminACookie)
        .send({
          motivo: 'Conteo semanal E2E',
          items: [
            {
              insumoId: insumoCarneId,
              stockContado: '9.5000',
            },
          ],
        })
        .expect(201);

      expect(conteoRes.body.ajustesAplicados).toBe(1);
      expect(conteoRes.body.movimientos[0].delta).toBe('-0.2800');

      // Consultar /inventario/reportes
      const repRes = await request(app.getHttpServer())
        .get('/inventario/reportes')
        .set('Cookie', adminACookie)
        .expect(200);

      // Valor inventario:
      // Carne: 9.5000 * $150 = $1425.00
      // Tortilla: (100 - 5 consumidas en venta #2 - 5 merma cocina) = 90.0000 * $1 = $90.00
      // Total = $1515.00
      expect(repRes.body.valorTotalInventario).toBe('1515.00');
      expect(repRes.body.mermasPorMotivo.length).toBeGreaterThanOrEqual(1);
      expect(repRes.body.variacionesConteo.length).toBe(1);
      expect(repRes.body.variacionesConteo[0].diferenciaCantidad).toBe('-0.2800');
      expect(repRes.body.foodCost.porProducto.length).toBe(1);
      expect(repRes.body.foodCost.porProducto[0].foodCostPct).toBe('21.50');
    });

    it('9. Aislamiento RLS estricto e inmutabilidad de movimientos_inventario a nivel PostgreSQL', async () => {
      // Tenant B consulta /inventario/insumos -> vacío (no ve los insumos de Tenant A)
      const insumosB = await request(app.getHttpServer())
        .get('/inventario/insumos')
        .set('Cookie', adminBCookie)
        .expect(200);
      expect(insumosB.body).toEqual([]);

      // Tenant B consulta /inventario/proveedores y /inventario/compras -> vacío
      const provsB = await request(app.getHttpServer())
        .get('/inventario/proveedores')
        .set('Cookie', adminBCookie)
        .expect(200);
      expect(provsB.body).toEqual([]);

      const comprasB = await request(app.getHttpServer())
        .get('/inventario/compras')
        .set('Cookie', adminBCookie)
        .expect(200);
      expect(comprasB.body).toEqual([]);

      // Intento de UPDATE o DELETE directo en movimientos_inventario con rol app_user debe fallar en PostgreSQL
      await expect(
        prisma.runAsTenant(tenantAId, (tx) =>
          tx.$executeRawUnsafe(
            `DELETE FROM movimientos_inventario WHERE tenant_id = '${tenantAId}'::uuid`,
          ),
        ),
      ).rejects.toThrow();

      await expect(
        prisma.runAsTenant(tenantAId, (tx) =>
          tx.$executeRawUnsafe(
            `UPDATE movimientos_inventario SET motivo = 'alterado' WHERE tenant_id = '${tenantAId}'::uuid`,
          ),
        ),
      ).rejects.toThrow();
    });
  });
});
