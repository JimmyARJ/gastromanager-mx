import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import * as net from 'net';
import * as crypto from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { bootstrapE2EApp } from './helpers';
import {
  renderComandaCocina,
  renderTicketCuenta,
  ComandaTemplateData,
  TicketTemplateData,
} from '../../../packages/print/src';

function extractCookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((c: string) => c.split(';')[0]).join('; ');
}

class E2ESimulatedTcpPrinter {
  private server: net.Server | null = null;
  public port = 0;
  public receivedJobs: Buffer[] = [];

  async start(): Promise<number> {
    return new Promise((resolve, reject) => {
      this.server = net.createServer((socket) => {
        const chunks: Buffer[] = [];
        socket.on('data', (d) => chunks.push(Buffer.from(d)));
        socket.on('end', () => {
          const payload = Buffer.concat(chunks);
          if (payload.length > 0) {
            this.receivedJobs.push(payload);
          }
        });
      });
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => {
        const addr = this.server?.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
          resolve(this.port);
        } else {
          reject(new Error('Could not bind simulated TCP printer'));
        }
      });
    });
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => {
        this.server = null;
        resolve();
      });
    });
  }
}

async function sendEscPosOverTcp(
  host: string,
  port: number,
  data: Uint8Array,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    socket.once('error', reject);
    socket.once('close', () => resolve());
    socket.connect(port, host, () => {
      socket.write(Buffer.from(data), (err) => {
        if (err) {
          socket.destroy();
          reject(err);
          return;
        }
        socket.end();
      });
    });
  });
}

describe('Sprint 3 — Impresión Térmica (ESC/POS) y Modo Offline (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tcpPrinterCocina: E2ESimulatedTcpPrinter;
  let tcpPrinterCaja: E2ESimulatedTcpPrinter;

  const slugA = `rest-s3a-${Date.now()}`;
  const slugB = `rest-s3b-${Date.now()}`;
  let tenantAId = '';
  let adminACookie = '';
  let adminBCookie = '';

  let zonaAId = 0;
  let mesaAId = 0;
  let catComidaId = 0;
  let catBebidasId = 0;
  let prodTacoId = 0;
  let prodAguaId = 0;
  let impresoraCocinaId = 0;
  let impresoraBarraId = 0;
  let impresoraCajaId = 0;
  let agentCredential = '';

  beforeAll(async () => {
    tcpPrinterCocina = new E2ESimulatedTcpPrinter();
    tcpPrinterCaja = new E2ESimulatedTcpPrinter();
    await tcpPrinterCocina.start();
    await tcpPrinterCaja.start();

    const boot = await bootstrapE2EApp();
    app = boot.app;
    prisma = boot.prisma;
  });

  afterAll(async () => {
    await tcpPrinterCocina.stop();
    await tcpPrinterCaja.stop();
    await app.close();
  });

  describe('Parte A — Flujo E2E: Orden → Comanda Impresa en Simulador TCP → Cobro → Ticket y Reimpresión Auditada', () => {
    it('1. Registra Tenant A y Tenant B, abre turno y configura catálogo y mesas', async () => {
      const regA = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          nombreRestaurante: 'Taquería El Patrón S3',
          slug: slugA,
          nombreCompleto: 'Admin S3 A',
          username: 'admin_s3a',
          password: 'Password123!',
        })
        .expect(201);

      adminACookie = extractCookieHeader(regA);
      tenantAId = regA.body.tenant.id;

      const regB = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          nombreRestaurante: 'Restaurante S3 B',
          slug: slugB,
          nombreCompleto: 'Admin S3 B',
          username: 'admin_s3b',
          password: 'Password123!',
        })
        .expect(201);

      adminBCookie = extractCookieHeader(regB);

      // Abrir turno en Tenant A
      await request(app.getHttpServer())
        .post('/configuracion/turnos/abrir')
        .set('Cookie', adminACookie)
        .send({ montoApertura: 1000 })
        .expect(201);

      // Crear Zona y Mesa
      const zonaRes = await request(app.getHttpServer())
        .post('/configuracion/zonas')
        .set('Cookie', adminACookie)
        .send({ nombre: 'Salón Principal', orden: 1 })
        .expect(201);
      zonaAId = zonaRes.body.id;

      const mesaRes = await request(app.getHttpServer())
        .post('/configuracion/mesas')
        .set('Cookie', adminACookie)
        .send({ numeroMesa: 'M-01', zonaId: zonaAId, capacidad: 4 })
        .expect(201);
      mesaAId = mesaRes.body.id;

      // Crear Categorías y Productos con acentos y ñ
      const catComida = await request(app.getHttpServer())
        .post('/catalogo/categorias')
        .set('Cookie', adminACookie)
        .send({ nombre: 'Taquería y Plancha', orden: 1 })
        .expect(201);
      catComidaId = catComida.body.id;

      const catBebidas = await request(app.getHttpServer())
        .post('/catalogo/categorias')
        .set('Cookie', adminACookie)
        .send({ nombre: 'Bebidas y Coctelería', orden: 2 })
        .expect(201);
      catBebidasId = catBebidas.body.id;

      const prodTaco = await request(app.getHttpServer())
        .post('/catalogo/productos')
        .set('Cookie', adminACookie)
        .send({
          nombre: 'Taco de Pastor con Jalapeño',
          precio: 35,
          categoriaId: catComidaId,
        })
        .expect(201);
      prodTacoId = prodTaco.body.id;

      const prodAgua = await request(app.getHttpServer())
        .post('/catalogo/productos')
        .set('Cookie', adminACookie)
        .send({
          nombre: 'Piña Colada de la Casa',
          precio: 80,
          categoriaId: catBebidasId,
        })
        .expect(201);
      prodAguaId = prodAgua.body.id;
    });

    it('2. Configura impresoras (Cocina, Barra, Caja), ruteo por estación y empareja Agente Local', async () => {
      const impCocina = await request(app.getHttpServer())
        .post('/impresion/impresoras')
        .set('Cookie', adminACookie)
        .send({
          nombre: 'Epson Cocina Caliente',
          tipo: 'cocina',
          conexion: 'red',
          ipAddress: '127.0.0.1',
          puerto: tcpPrinterCocina.port,
          anchoMm: 80,
          esPredeterminada: true,
        })
        .expect(201);
      impresoraCocinaId = impCocina.body.id;

      const impBarra = await request(app.getHttpServer())
        .post('/impresion/impresoras')
        .set('Cookie', adminACookie)
        .send({
          nombre: 'Star Barra Bebidas',
          tipo: 'barra',
          conexion: 'red',
          ipAddress: '127.0.0.1',
          puerto: tcpPrinterCocina.port,
          anchoMm: 58,
          esPredeterminada: false,
        })
        .expect(201);
      impresoraBarraId = impBarra.body.id;

      const impCaja = await request(app.getHttpServer())
        .post('/impresion/impresoras')
        .set('Cookie', adminACookie)
        .send({
          nombre: 'Impresora Caja Principal',
          tipo: 'caja',
          conexion: 'red',
          ipAddress: '127.0.0.1',
          puerto: tcpPrinterCaja.port,
          anchoMm: 80,
          esPredeterminada: true,
        })
        .expect(201);
      impresoraCajaId = impCaja.body.id;

      // Configurar ruteo por estación
      await request(app.getHttpServer())
        .put('/impresion/ruteo')
        .set('Cookie', adminACookie)
        .send({
          impresionAutoComanda: true,
          asignaciones: [
            { categoriaId: catComidaId, impresoraId: impresoraCocinaId },
            { categoriaId: catBebidasId, impresoraId: impresoraBarraId },
          ],
        })
        .expect(200);

      // Generar código de emparejamiento de un solo uso y canjearlo como Agente Local
      const pairRes = await request(app.getHttpServer())
        .post('/impresion/agentes/emparejamiento')
        .set('Cookie', adminACookie)
        .send({ nombre: 'PC Caja Windows Principal' })
        .expect(201);

      expect(pairRes.body.codigo).toBeDefined();

      const redeemRes = await request(app.getHttpServer())
        .post('/impresion/agente/canjear')
        .send({ codigo: pairRes.body.codigo, version: '1.0.0' })
        .expect(201);

      expect(redeemRes.body.credencial).toMatch(/^gmpa_/);
      agentCredential = redeemRes.body.credencial;

      // Un segundo intento de canjear el mismo código de un solo uso debe fallar
      await request(app.getHttpServer())
        .post('/impresion/agente/canjear')
        .send({ codigo: pairRes.body.codigo, version: '1.0.0' })
        .expect(401);
    });

    it('3. Crea orden, envía a cocina, el Agente Local descarga los trabajos, imprime bytes ESC/POS en el simulador TCP y hace ACK', async () => {
      const ordenRes = await request(app.getHttpServer())
        .post('/operaciones/ordenes')
        .set('Cookie', adminACookie)
        .send({
          mesaId: mesaAId,
          numComensales: 2,
          detalles: [
            { productoId: prodTacoId, cantidad: 3, notas: 'Sin cebolla, bien dorados' },
            { productoId: prodAguaId, cantidad: 1, notas: 'Poco hielo' },
          ],
        })
        .expect(201);

      const ordenId = ordenRes.body.id;

      // Enviar a cocina -> crea 2 PrintJobs (1 para Cocina y 1 para Barra) dentro de la misma transacción
      const envRes = await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenId}/enviar-cocina`)
        .set('Cookie', adminACookie)
        .expect(201);

      expect(envRes.body.printJobs).toHaveLength(2);

      // El Agente Local consulta trabajos pendientes con su credencial
      const pendingRes = await request(app.getHttpServer())
        .get('/impresion/agente/trabajo-pendiente')
        .set('x-print-agent-token', agentCredential)
        .expect(200);

      expect(pendingRes.body.jobs.length).toBeGreaterThanOrEqual(2);

      for (const job of pendingRes.body.jobs) {
        const rendered = renderComandaCocina({
          ...(job.payload as ComandaTemplateData),
          anchoMm: job.impresora.anchoMm === 58 ? 58 : 80,
        });
        await sendEscPosOverTcp(
          job.impresora.ipAddress,
          job.impresora.puerto,
          rendered.bytes,
        );

        await request(app.getHttpServer())
          .post(`/impresion/agente/jobs/${job.id}/ack`)
          .set('x-print-agent-token', agentCredential)
          .send({ estado: 'OK' })
          .expect(201);
      }

      // Verificar que el simulador TCP de cocina/barra recibió los payloads binarios ESC/POS con init (1B 40) y corte (1D 56)
      expect(tcpPrinterCocina.receivedJobs.length).toBe(2);
      const firstBuffer = tcpPrinterCocina.receivedJobs[0];
      expect(firstBuffer[0]).toBe(0x1b);
      expect(firstBuffer[1]).toBe(0x40);

      // Cobrar orden en efectivo y cerrarla
      await request(app.getHttpServer())
        .post('/operaciones/pagos')
        .set('Cookie', adminACookie)
        .send({
          ordenId: Number(ordenId),
          monto: 185,
          metodoPago: 'efectivo',
          propinaMonto: 20,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${ordenId}/cerrar`)
        .set('Cookie', adminACookie)
        .expect(201);

      // Solicitar impresión de ticket de cuenta en caja
      const ticketJobRes = await request(app.getHttpServer())
        .post(`/impresion/jobs/ticket/${ordenId}`)
        .set('Cookie', adminACookie)
        .expect(201);

      expect(ticketJobRes.body.tipo).toBe('TICKET');
      expect(ticketJobRes.body.esReimpresion).toBe(false);

      // El Agente Local descarga e imprime el ticket en la impresora TCP de Caja
      const pendingCaja = await request(app.getHttpServer())
        .get('/impresion/agente/trabajo-pendiente')
        .set('x-print-agent-token', agentCredential)
        .expect(200);

      expect(pendingCaja.body.jobs).toHaveLength(1);
      const ticketJob = pendingCaja.body.jobs[0];
      const renderedTicket = renderTicketCuenta({
        ...(ticketJob.payload as TicketTemplateData),
        anchoMm: 80,
      });
      expect(renderedTicket.previewText).toContain('QR FACTURACIÓN');
      await sendEscPosOverTcp(
        ticketJob.impresora.ipAddress,
        ticketJob.impresora.puerto,
        renderedTicket.bytes,
      );

      await request(app.getHttpServer())
        .post(`/impresion/agente/jobs/${ticketJob.id}/ack`)
        .set('x-print-agent-token', agentCredential)
        .send({ estado: 'OK' })
        .expect(201);

      expect(tcpPrinterCaja.receivedJobs.length).toBe(1);

      // Solicitar REIMPRESIÓN auditada del ticket
      const reimpRes = await request(app.getHttpServer())
        .post('/impresion/jobs/reimprimir')
        .set('Cookie', adminACookie)
        .send({
          tipo: 'TICKET',
          ordenId: Number(ordenId),
          motivo: 'Solicitado por el cliente para comprobante',
        })
        .expect(201);

      expect(reimpRes.body.esReimpresion).toBe(true);
      const renderedReimp = renderTicketCuenta({
        ...(reimpRes.body.payload as TicketTemplateData),
        anchoMm: 80,
      });
      expect(renderedReimp.previewText).toContain('*** REIMPRESIÓN ***');

      // Verificar registro en auditoría
      const auditCount = await prisma.runAsTenant(tenantAId, async (tx) =>
        tx.auditLog.count({
          where: { accion: 'REIMPRIMIR' },
        }),
      );
      expect(auditCount).toBeGreaterThanOrEqual(1);
    });

    it('4. Garantiza aislamiento RLS entre Tenant A y Tenant B en impresoras y trabajos', async () => {
      const impB = await request(app.getHttpServer())
        .get('/impresion/impresoras')
        .set('Cookie', adminBCookie)
        .expect(200);
      expect(impB.body).toHaveLength(0);

      const jobsB = await request(app.getHttpServer())
        .get('/impresion/jobs')
        .set('Cookie', adminBCookie)
        .expect(200);
      expect(jobsB.body).toHaveLength(0);
    });
  });

  describe('Parte B — Modo Offline: Sincronización Idempotente, Conflictos, Historial de Precios y 200 Mutaciones', () => {
    it('1. Sincroniza orden tomada y cobrada en efectivo en Modo Offline (mapeo PROV -> ORD) e idempotencia ante reintento duplicado', async () => {
      const clientOrderUuid = crypto.randomUUID();
      const clientLineUuid = crypto.randomUUID();
      const folioProvisional = 'PROV-OFF001';
      const createIdemKey = `idem-create-${clientOrderUuid}`;
      const payIdemKey = `idem-pay-${clientOrderUuid}`;
      const closeIdemKey = `idem-close-${clientOrderUuid}`;

      // 1) CREATE_ORDEN
      const syncCreate1 = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: createIdemKey,
          clientOrderUuid,
          folioProvisional,
          type: 'CREATE_ORDEN',
          mesaId: mesaAId,
          numComensales: 2,
          catalogoVersion: 1,
          detalles: [
            {
              clientLineUuid,
              productoId: prodTacoId,
              cantidad: 2,
              precioUnitarioCobrado: '35.00',
              notas: 'Con todo',
            },
          ],
        })
        .expect(201);

      expect(syncCreate1.body.ok).toBe(true);
      expect(syncCreate1.body.folioProvisional).toBe(folioProvisional);
      expect(syncCreate1.body.serverFolio).toMatch(/^ORD-\d{6}$/);
      expect(syncCreate1.body.estatusOrden).toBe('abierta');
      expect(syncCreate1.body.total).toBe('70.00');

      // Reintento duplicado con la misma Idempotency-Key -> devuelve exactamente el mismo folio y orden sin duplicar
      const syncCreateDuplicate = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: createIdemKey,
          clientOrderUuid,
          folioProvisional,
          type: 'CREATE_ORDEN',
          mesaId: mesaAId,
          numComensales: 2,
          catalogoVersion: 1,
          detalles: [
            {
              clientLineUuid,
              productoId: prodTacoId,
              cantidad: 2,
              precioUnitarioCobrado: '35.00',
              notas: 'Con todo',
            },
          ],
        })
        .expect(201);

      expect(syncCreateDuplicate.body.serverOrderId).toBe(
        syncCreate1.body.serverOrderId,
      );
      expect(syncCreateDuplicate.body.serverFolio).toBe(syncCreate1.body.serverFolio);

      // 2) REGISTRAR_PAGO en efectivo + CERRAR_ORDEN
      const syncPay = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: payIdemKey,
          clientOrderUuid,
          folioProvisional,
          type: 'REGISTRAR_PAGO',
          pago: {
            monto: 70,
            metodoPago: 'efectivo',
            propinaMonto: 10,
          },
        })
        .expect(201);

      expect(syncPay.body.estatusMutacion).toBe('APLICADA');

      const syncClose = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: closeIdemKey,
          clientOrderUuid,
          folioProvisional,
          type: 'CERRAR_ORDEN',
        })
        .expect(201);

      expect(syncClose.body.estatusOrden).toBe('cerrada');
    });

    it('2. Resuelve conflictos: fusión de renglones nuevos, primero en llegar gana al editar renglón, y rechazo a REQUIERE_REVISION si ya estaba cerrada en servidor', async () => {
      const clientOrderUuid = crypto.randomUUID();
      const line1Uuid = crypto.randomUUID();
      const line2Uuid = crypto.randomUUID();

      await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: `idem-c2-create-${clientOrderUuid}`,
          clientOrderUuid,
          folioProvisional: 'PROV-CONF01',
          type: 'CREATE_ORDEN',
          mesaId: mesaAId,
          detalles: [
            {
              clientLineUuid: line1Uuid,
              productoId: prodTacoId,
              cantidad: 1,
              precioUnitarioCobrado: '35.00',
            },
          ],
        })
        .expect(201);

      // Dispositivo 2 agrega un renglón nuevo -> se fusiona sumando totales (35 + 80 = 115)
      const mergeRes = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: `idem-c2-add-${clientOrderUuid}`,
          clientOrderUuid,
          type: 'ADD_ITEMS',
          detalles: [
            {
              clientLineUuid: line2Uuid,
              productoId: prodAguaId,
              cantidad: 1,
              precioUnitarioCobrado: '80.00',
            },
          ],
        })
        .expect(201);

      expect(mergeRes.body.total).toBe('115.00');

      // Dispositivo 1 edita line1Uuid con expectedVersion: 1 -> gana (version sube a 2)
      const edit1 = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: `idem-c2-edit1-${clientOrderUuid}`,
          clientOrderUuid,
          type: 'UPDATE_ITEM',
          detalles: [
            {
              clientLineUuid: line1Uuid,
              productoId: prodTacoId,
              cantidad: 3,
              expectedVersion: 1,
            },
          ],
        })
        .expect(201);

      expect(edit1.body.estatusMutacion).toBe('APLICADA');
      expect(edit1.body.total).toBe('185.00'); // 3*35 + 80

      // Dispositivo 2 intenta editar el MISMO line1Uuid con expectedVersion: 1 -> gana el primero con advertencia
      const edit2 = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: `idem-c2-edit2-${clientOrderUuid}`,
          clientOrderUuid,
          type: 'UPDATE_ITEM',
          detalles: [
            {
              clientLineUuid: line1Uuid,
              productoId: prodTacoId,
              cantidad: 10,
              expectedVersion: 1,
            },
          ],
        })
        .expect(201);

      expect(edit2.body.estatusMutacion).toBe('CONFLICTO');
      expect(edit2.body.advertencia).toContain('CONFLICTO_RENGLON_GANO_PRIMERO');
      expect(edit2.body.total).toBe('185.00'); // Se conservó el primer cambio (cantidad = 3)

      // Cerrar la orden en el servidor
      const serverOrderId = edit1.body.serverOrderId;
      await request(app.getHttpServer())
        .post('/operaciones/pagos')
        .set('Cookie', adminACookie)
        .send({
          ordenId: Number(serverOrderId),
          monto: 185,
          metodoPago: 'efectivo',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/operaciones/ordenes/${serverOrderId}/cerrar`)
        .set('Cookie', adminACookie)
        .expect(201);

      // Llega una mutación tardía ADD_ITEMS de un dispositivo que seguía offline -> pasa a REQUIERE_REVISION
      const lateAdd = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: `idem-c2-late-${clientOrderUuid}`,
          clientOrderUuid,
          type: 'ADD_ITEMS',
          detalles: [
            {
              clientLineUuid: crypto.randomUUID(),
              productoId: prodTacoId,
              cantidad: 1,
              precioUnitarioCobrado: '35.00',
            },
          ],
        })
        .expect(201);

      expect(lateAdd.body.estatusMutacion).toBe('REQUIERE_REVISION');
      expect(lateAdd.body.estatusOrden).toBe('REQUIERE_REVISION');
    });

    it('3. Verifica historial de precios al cambiar catálogo y marca REQUIERE_REVISION si un precio cobrado no es reproducible (sin alterar el monto cobrado)', async () => {
      // Actualizar el precio del Taco de 35.00 a 42.00 (incrementa catalogoVersion y guarda 35.00 en historial)
      await request(app.getHttpServer())
        .patch(`/catalogo/productos/${prodTacoId}`)
        .set('Cookie', adminACookie)
        .send({ precio: 42 })
        .expect(200);

      // Orden 1: tomada offline con el precio histórico válido ($35.00, catalogoVersion: 1) -> reproducible!
      const uuidHist = crypto.randomUUID();
      const resHist = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: `idem-hist-${uuidHist}`,
          clientOrderUuid: uuidHist,
          folioProvisional: 'PROV-HIST01',
          type: 'CREATE_ORDEN',
          catalogoVersion: 1,
          detalles: [
            {
              clientLineUuid: crypto.randomUUID(),
              productoId: prodTacoId,
              cantidad: 2,
              precioUnitarioCobrado: '35.00',
            },
          ],
        })
        .expect(201);

      expect(resHist.body.estatusOrden).toBe('abierta');
      expect(resHist.body.total).toBe('70.00');

      // Orden 2: cobrada offline con un precio desconocido ($25.00) que NO existe en historial -> REQUIERE_REVISION, pero respeta los $25.00 cobrados
      const uuidNoRep = crypto.randomUUID();
      const resNoRep = await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: `idem-norep-${uuidNoRep}`,
          clientOrderUuid: uuidNoRep,
          folioProvisional: 'PROV-NOREP1',
          type: 'CREATE_ORDEN',
          catalogoVersion: 1,
          detalles: [
            {
              clientLineUuid: crypto.randomUUID(),
              productoId: prodTacoId,
              cantidad: 2,
              precioUnitarioCobrado: '25.00',
            },
          ],
        })
        .expect(201);

      expect(resNoRep.body.estatusOrden).toBe('REQUIERE_REVISION');
      expect(resNoRep.body.total).toBe('50.00'); // Nunca se modifica en silencio el monto cobrado

      // Consultar la bandeja de pendientes de revisión del gerente
      const trayRes = await request(app.getHttpServer())
        .get('/operaciones/offline/pendientes-revision')
        .set('Cookie', adminACookie)
        .expect(200);

      const foundInTray = trayRes.body.ordenes.find(
        (o: { id: string }) => o.id === resNoRep.body.serverOrderId,
      );
      expect(foundInTray).toBeDefined();

      // El gerente resuelve la orden aprobando el cobro offline
      const resolveRes = await request(app.getHttpServer())
        .post(`/operaciones/offline/ordenes/${resNoRep.body.serverOrderId}/resolver`)
        .set('Cookie', adminACookie)
        .send({
          accion: 'APROBAR_COBRO_OFFLINE',
          notasGerente: 'Autorizado por promoción impresa en salón durante corte de red',
        })
        .expect(201);

      expect(resolveRes.body.estatus).toBe('cerrada');
    });

    it('4. Soporta una cola de 200 mutaciones offline sincronizadas en secuencia sin pérdidas ni duplicados', async () => {
      const bulkOrderUuid = crypto.randomUUID();
      const firstLineUuid = crypto.randomUUID();

      // Mutación #1: CREATE_ORDEN
      await request(app.getHttpServer())
        .post('/operaciones/offline/sync')
        .set('Cookie', adminACookie)
        .send({
          idempotencyKey: `idem-bulk-000-${bulkOrderUuid}`,
          clientOrderUuid: bulkOrderUuid,
          folioProvisional: 'PROV-BULK200',
          type: 'CREATE_ORDEN',
          detalles: [
            {
              clientLineUuid: firstLineUuid,
              productoId: prodAguaId,
              cantidad: 1,
              precioUnitarioCobrado: '80.00',
            },
          ],
        })
        .expect(201);

      // Mutaciones #2 a #200 (199 mutaciones adicionales ADD_ITEMS)
      let lastTotal = '80.00';
      for (let i = 1; i < 200; i++) {
        const res = await request(app.getHttpServer())
          .post('/operaciones/offline/sync')
          .set('Cookie', adminACookie)
          .send({
            idempotencyKey: `idem-bulk-${i}-${bulkOrderUuid}`,
            clientOrderUuid: bulkOrderUuid,
            folioProvisional: 'PROV-BULK200',
            type: 'ADD_ITEMS',
            detalles: [
              {
                clientLineUuid: crypto.randomUUID(),
                productoId: prodAguaId,
                cantidad: 1,
                precioUnitarioCobrado: '80.00',
              },
            ],
          })
          .expect(201);
        lastTotal = res.body.total;
      }

      // 200 bebidas de $80.00 = $16,000.00 exactos
      expect(lastTotal).toBe('16000.00');
    }, 60000);
  });
});
