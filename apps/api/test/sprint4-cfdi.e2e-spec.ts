import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { bootstrapE2EApp } from './helpers';

function extractCookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((c: string) => c.split(';')[0]).join('; ');
}

function getCurrentMonthRange() {
  const now = new Date();
  const anio = now.getUTCFullYear();
  const mesNum = now.getUTCMonth() + 1;
  const mes = String(mesNum).padStart(2, '0');
  const lastDay = new Date(Date.UTC(anio, mesNum, 0)).getUTCDate();
  return {
    anio,
    mes,
    fechaInicio: `${anio}-${mes}-01T00:00:00.000Z`,
    fechaFin: `${anio}-${mes}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`,
  };
}

describe('Sprint 4 — Facturación CFDI 4.0 (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString();
  let tenantAId = '';
  let adminACookie = '';
  let meseroACookie = '';
  let adminBCookie = '';

  let mesaAId = 0;
  let productoId = 0;
  let ordenQrId = '';
  let ordenGlobalId = '';
  let ordenCanceladaId = '';
  let ordenExpiradaId = '';

  let cfdiIndividualId = '';
  let cfdiGlobalId = '';

  beforeAll(async () => {
    const boot = await bootstrapE2EApp();
    app = boot.app;
    prisma = boot.prisma;
  });

  afterAll(async () => {
    await app.close();
  });

  async function crearYPagarOrden(cantidad: number, propina = 0): Promise<string> {
    const ordRes = await request(app.getHttpServer())
      .post('/operaciones/ordenes')
      .set('Cookie', adminACookie)
      .send({
        mesaId: mesaAId,
        numComensales: 2,
        detalles: [{ productoId, cantidad }],
      })
      .expect(201);

    const ordenId = String(ordRes.body.id);
    const total = Number(ordRes.body.total);

    await request(app.getHttpServer())
      .post('/operaciones/pagos')
      .set('Cookie', adminACookie)
      .send({
        ordenId: Number(ordenId),
        monto: total,
        metodoPago: 'tarjeta',
        propinaMonto: propina,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/operaciones/ordenes/${ordenId}/cerrar`)
      .set('Cookie', adminACookie)
      .expect(201);

    return ordenId;
  }

  it('1. Registra Tenant A (admin + mesero) y Tenant B, y verifica catálogos SAT públicos', async () => {
    const regA = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        nombreRestaurante: 'Restaurante Fiscal A',
        slug: `cfdi-a-${suffix}`,
        nombreCompleto: 'Admin Fiscal A',
        username: 'admin_fa',
        password: 'Password123!',
        aceptaTerminos: true,
      })
      .expect(201);
    adminACookie = extractCookieHeader(regA);
    tenantAId = regA.body.tenant.id;

    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        nombreRestaurante: 'Restaurante Fiscal B',
        slug: `cfdi-b-${suffix}`,
        nombreCompleto: 'Admin Fiscal B',
        username: 'admin_fb',
        password: 'Password123!',
        aceptaTerminos: true,
      })
      .expect(201);
    adminBCookie = extractCookieHeader(regB);

    const rolesRes = await request(app.getHttpServer())
      .get('/configuracion/roles')
      .set('Cookie', adminACookie)
      .expect(200);
    const rolMesero = rolesRes.body.find((r: { nombre: string }) => r.nombre === 'mesero');

    await request(app.getHttpServer())
      .post('/configuracion/personal')
      .set('Cookie', adminACookie)
      .send({
        nombreCompleto: 'Mesero Fiscal',
        username: 'mesero_fa',
        password: 'Password123!',
        pin: '4321',
        rolId: rolMesero.id,
      })
      .expect(201);

    const loginMesero = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ slug: `cfdi-a-${suffix}`, username: 'mesero_fa', password: 'Password123!' })
      .expect(201);
    meseroACookie = extractCookieHeader(loginMesero);

    await request(app.getHttpServer())
      .post('/legal/aceptar')
      .set('Cookie', meseroACookie)
      .send({ tipos: ['TERMINOS', 'PRIVACIDAD'] });

    const catRes = await request(app.getHttpServer())
      .get('/facturacion/catalogos?catalogo=c_RegimenFiscal')
      .expect(200);
    expect(catRes.body.some((c: { clave: string }) => c.clave === '601')).toBe(true);
  });

  it('2. Configura emisor fiscal y carga CSD (solo admin; mesero recibe 403; sin fuga de secretos)', async () => {
    const emisorDto = {
      rfc: 'EKU9003173C9',
      razonSocial: 'ESCUELA KEMPER URGATE',
      regimenFiscal: '601',
      codigoPostal: '06600',
      serie: 'GM',
      serieGlobal: 'GLB',
      periodicidadGlobal: '04',
      plazoAutofacturaModo: 'FIN_MES',
    };

    await request(app.getHttpServer())
      .put('/facturacion/emisor')
      .set('Cookie', meseroACookie)
      .send(emisorDto)
      .expect(403);

    const saved = await request(app.getHttpServer())
      .put('/facturacion/emisor')
      .set('Cookie', adminACookie)
      .send(emisorDto)
      .expect(200);
    expect(saved.body.rfc).toBe('EKU9003173C9');

    const csdSecret = 'SUPER-SECRET-CSD-PASS-999';
    const csdRes = await request(app.getHttpServer())
      .post('/facturacion/emisor/csd')
      .set('Cookie', adminACookie)
      .send({
        cerBase64: Buffer.from('CERT-X509-DEMO-TEST-PAYLOAD').toString('base64'),
        keyBase64: Buffer.from('PRIVATE-KEY-DEMO-TEST-PAYLOAD').toString('base64'),
        csdPassword: csdSecret,
      })
      .expect(201);

    const serialized = JSON.stringify(csdRes.body);
    expect(csdRes.body.csdCargado).toBe(true);
    expect(serialized).not.toContain(csdSecret);
    expect(serialized).not.toContain('PRIVATE-KEY-DEMO');
  });

  it('3. Prepara órdenes pagadas, cancelada y fuera de plazo para flujos CFDI', async () => {
    const zona = await request(app.getHttpServer())
      .post('/configuracion/zonas')
      .set('Cookie', adminACookie)
      .send({ nombre: 'Salón CFDI' })
      .expect(201);

    const mesa = await request(app.getHttpServer())
      .post('/configuracion/mesas')
      .set('Cookie', adminACookie)
      .send({ numeroMesa: 'F-01', zonaId: zona.body.id, capacidad: 4 })
      .expect(201);
    mesaAId = mesa.body.id;

    const cat = await request(app.getHttpServer())
      .post('/catalogo/categorias')
      .set('Cookie', adminACookie)
      .send({ nombre: 'Platillos', orden: 1 })
      .expect(201);

    const prod = await request(app.getHttpServer())
      .post('/catalogo/productos')
      .set('Cookie', adminACookie)
      .send({
        nombre: 'Tacos Especiales',
        precio: 116,
        categoriaId: cat.body.id,
        disponible: true,
      })
      .expect(201);
    productoId = prod.body.id;

    await request(app.getHttpServer())
      .patch('/facturacion/productos/datos-fiscales/masivo')
      .set('Cookie', adminACookie)
      .send({
        items: [
          {
            productoId,
            claveProdServ: '90101501',
            claveUnidad: 'E48',
            objetoImp: '02',
          },
        ],
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/configuracion/turnos/abrir')
      .set('Cookie', adminACookie)
      .send({ montoApertura: 500 })
      .expect(201);

    ordenQrId = await crearYPagarOrden(1, 20);
    ordenGlobalId = await crearYPagarOrden(2, 0);
    ordenExpiradaId = await crearYPagarOrden(1, 0);

    const ordCancel = await request(app.getHttpServer())
      .post('/operaciones/ordenes')
      .set('Cookie', adminACookie)
      .send({
        mesaId: mesaAId,
        numComensales: 1,
        detalles: [{ productoId, cantidad: 1 }],
      })
      .expect(201);
    ordenCanceladaId = String(ordCancel.body.id);

    await prisma.runAsTenant(tenantAId, async (tx) => {
      await tx.orden.update({
        where: { id: BigInt(ordenCanceladaId) },
        data: { estatus: 'cancelada' },
      });
      await tx.orden.update({
        where: { id: BigInt(ordenExpiradaId) },
        data: { fechaCierre: new Date('2025-01-10T12:00:00Z') },
      });
    });
  });

  it('4. Autofactura pública por QR: valida token, timbra sin propina, idempotencia, descarga XML/PDF y anti-enumeración', async () => {
    const qrRes = await request(app.getHttpServer())
      .get(`/facturacion/ordenes/${ordenQrId}/qr-token`)
      .set('Cookie', adminACookie)
      .expect(200);
    const token: string = qrRes.body.token;
    expect(qrRes.body.url).toContain(`/autofactura/${token}`);

    // Token adulterado -> 404 uniforme
    const badRes = await request(app.getHttpServer())
      .get('/facturacion/publico/autofactura/token-invalido-123')
      .set('x-forwarded-for', '10.10.0.1');
    expect(badRes.status).toBe(404);
    expect(badRes.body.code).toBe('TICKET_NO_DISPONIBLE');

    // Consulta pública del ticket (propina de $20 excluida -> total $116.00)
    const infoRes = await request(app.getHttpServer())
      .get(`/facturacion/publico/autofactura/${token}`)
      .set('x-forwarded-for', '10.10.0.2')
      .expect(200);
    expect(infoRes.body.estadoTicket).toBe('DISPONIBLE');
    expect(infoRes.body.total).toBe('116.00');

    const receptor = {
      rfc: 'URE180429TM6',
      nombre: 'UNIVERSIDAD ROBOTICA ESPAÑOLA',
      codigoPostal: '86991',
      regimenFiscal: '601',
      usoCfdi: 'G03',
    };

    const emit1 = await request(app.getHttpServer())
      .post(`/facturacion/publico/autofactura/${token}/emitir`)
      .set('x-forwarded-for', '10.10.0.3')
      .send(receptor)
      .expect(201);
    expect(emit1.body.estado).toBe('TIMBRADO');
    expect(emit1.body.total).toBe('116.00');
    expect(emit1.body.idempotente).toBe(false);
    cfdiIndividualId = emit1.body.id;

    // Doble clic idempotente devuelve el mismo UUID sin duplicar CFDI
    const emit2 = await request(app.getHttpServer())
      .post(`/facturacion/publico/autofactura/${token}/emitir`)
      .set('x-forwarded-for', '10.10.0.4')
      .send(receptor)
      .expect(201);
    expect(emit2.body.id).toBe(cfdiIndividualId);
    expect(emit2.body.uuidFiscal).toBe(emit1.body.uuidFiscal);
    expect(emit2.body.idempotente).toBe(true);

    // Descarga pública firmada de XML y PDF
    const xmlRes = await request(app.getHttpServer()).get(emit1.body.xmlPath).expect(200);
    expect(xmlRes.text).toContain(emit1.body.uuidFiscal);

    const pdfRes = await request(app.getHttpServer()).get(emit1.body.pdfPath).expect(200);
    expect(pdfRes.body.toString('utf8')).toContain('%PDF-');

    // Orden vencida fuera de plazo
    const qrExp = await request(app.getHttpServer())
      .get(`/facturacion/ordenes/${ordenExpiradaId}/qr-token`)
      .set('Cookie', adminACookie)
      .expect(200);
    const expInfo = await request(app.getHttpServer())
      .get(`/facturacion/publico/autofactura/${qrExp.body.token}`)
      .set('x-forwarded-for', '10.10.0.5')
      .expect(200);
    expect(expInfo.body.estadoTicket).toBe('FUERA_DE_PLAZO');
  });

  it('5. Factura global por periodo: concilia al centavo, excluye facturadas/canceladas y bloquea autofactura posterior', async () => {
    const { anio, mes, fechaInicio, fechaFin } = getCurrentMonthRange();

    const concRes = await request(app.getHttpServer())
      .get(`/facturacion/global/conciliacion?fechaInicio=${fechaInicio}&fechaFin=${fechaFin}`)
      .set('Cookie', adminACookie)
      .expect(200);
    expect(concRes.body.cuadreExacto).toBe(true);
    expect(concRes.body.ordenesPendientesCount).toBe(1);
    expect(concRes.body.totalPendienteGlobal).toBe('232.00');

    const globalRes = await request(app.getHttpServer())
      .post('/facturacion/global/emitir')
      .set('Cookie', adminACookie)
      .send({ periodicidad: '04', mes, anio, fechaInicio, fechaFin })
      .expect(201);
    expect(globalRes.body.cfdi.estado).toBe('TIMBRADO');
    expect(globalRes.body.cfdi.tipo).toBe('GLOBAL');
    expect(Number(globalRes.body.cfdi.total)).toBe(232);
    expect(globalRes.body.conciliacion.cuadreExacto).toBe(true);
    cfdiGlobalId = globalRes.body.cfdi.id;

    // QR de orden incluida en global reporta EN_FACTURA_GLOBAL
    const qrGlobal = await request(app.getHttpServer())
      .get(`/facturacion/ordenes/${ordenGlobalId}/qr-token`)
      .set('Cookie', adminACookie)
      .expect(200);
    const ticketGlobal = await request(app.getHttpServer())
      .get(`/facturacion/publico/autofactura/${qrGlobal.body.token}`)
      .set('x-forwarded-for', '10.10.0.6')
      .expect(200);
    expect(ticketGlobal.body.estadoTicket).toBe('EN_FACTURA_GLOBAL');
  });

  it('6. Cancelación CFDI: RBAC mesero=403, motivo 01 exige sustitución, motivo 04 libera global sin cancelar orden ni pago', async () => {
    await request(app.getHttpServer())
      .post(`/facturacion/cfdis/${cfdiGlobalId}/cancelar`)
      .set('Cookie', meseroACookie)
      .send({ motivo: '04' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/facturacion/cfdis/${cfdiIndividualId}/cancelar`)
      .set('Cookie', adminACookie)
      .send({ motivo: '01' })
      .expect(400);

    const cancelRes = await request(app.getHttpServer())
      .post(`/facturacion/cfdis/${cfdiGlobalId}/cancelar`)
      .set('Cookie', adminACookie)
      .send({ motivo: '04', notas: 'Cliente solicitó factura nominativa' })
      .expect(201);
    expect(cancelRes.body.cfdi.estado).toBe('CANCELADO');

    const satStatus = await request(app.getHttpServer())
      .get(`/facturacion/cfdis/${cfdiGlobalId}/estatus-sat`)
      .set('Cookie', adminACookie)
      .expect(200);
    expect(satStatus.body.sat.estado).toBe('Cancelado');

    // Verificar que la orden original y su pago siguen intactos y cfdi_ordenes quedó inactiva
    const checks = await prisma.runAsTenant(tenantAId, async (tx) => {
      const ord = await tx.orden.findUniqueOrThrow({ where: { id: BigInt(ordenGlobalId) } });
      const pagos = await tx.pago.findMany({ where: { ordenId: BigInt(ordenGlobalId) } });
      const linksActivos = await tx.cfdiOrden.count({
        where: { ordenId: BigInt(ordenGlobalId), activa: true },
      });
      return { estatus: ord.estatus, pagosCount: pagos.length, linksActivos };
    });
    expect(checks.estatus).toBe('cerrada');
    expect(checks.pagosCount).toBe(1);
    expect(checks.linksActivos).toBe(0);
  });

  it('7. Aislamiento RLS por tenant, inmutabilidad (DELETE bloqueado en app_user), exportación mensual ZIP y rate limit público', async () => {
    // Tenant B no ve CFDIs de Tenant A
    const listB = await request(app.getHttpServer())
      .get('/facturacion/cfdis')
      .set('Cookie', adminBCookie)
      .expect(200);
    expect(listB.body.length).toBe(0);

    // DELETE en cfdis desde app_user debe fallar (permission denied)
    await expect(
      prisma.runAsTenant(tenantAId, (tx) =>
        tx.$executeRawUnsafe(`DELETE FROM cfdis WHERE id = '${cfdiIndividualId}'`),
      ),
    ).rejects.toThrow(/permission denied/i);

    // Exportación mensual ZIP válida (PKZIP + CSV + XML + PDF + acuse)
    const { anio, mes } = getCurrentMonthRange();
    const zipRes = await request(app.getHttpServer())
      .get(`/facturacion/exportacion/mensual?anio=${anio}&mes=${mes}`)
      .set('Cookie', adminACookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(zipRes.headers['content-type']).toContain('application/zip');
    const zipBuf: Buffer = zipRes.body;
    expect(zipBuf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
    const zipStr = zipBuf.toString('utf8');
    expect(zipStr).toContain(`resumen-${anio}-${mes}.csv`);
    expect(zipStr).toContain('xml/');
    expect(zipStr).toContain('pdf/');
    expect(zipStr).toContain('acuses/');

    // Rate limiting público en autofactura (>10 peticiones al mismo token -> 429)
    let got429 = false;
    for (let i = 0; i < 15; i++) {
      const rlRes = await request(app.getHttpServer())
        .get('/facturacion/publico/autofactura/token-rl-burst-test')
        .set('x-forwarded-for', '10.99.99.99');
      if (rlRes.status === 429) {
        got429 = true;
        expect(rlRes.body.code).toBe('LIMITE_SOLICITUDES_AUTOFACTURA');
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
