import { ExactDecimal, calcularOrdenCompartida } from '@gastromanager/shared-types';
import {
  buildCfdiGlobalPayload,
  buildCfdiIndividualPayload,
  resolverFormaPagoMixta,
} from './cfdi-builder';

const EMISOR_BASE = {
  rfc: 'EKU9003173C9',
  razonSocial: 'ESCUELA KEMPER URGATE',
  regimenFiscal: '601',
  codigoPostal: '42501',
  serie: 'A',
  serieGlobal: 'G',
};

const RECEPTOR_BASE = {
  rfc: 'GOMJ850101AB1',
  nombre: 'JUAN GOMEZ',
  domicilioFiscalReceptor: '06600',
  regimenFiscalReceptor: '612',
  usoCfdi: 'G03',
};

describe('Constructor Puro CFDI 4.0 — Individual (16%, 8%, descuentos y propina)', () => {
  it('cuadra al centavo un ticket IVA 16% con renglones impares y propina fuera del CFDI', () => {
    const items = [
      {
        nombre: 'Taco al Pastor',
        cantidad: 3,
        precioUnitario: '33.33',
        claveProdServ: '90101501',
        claveUnidad: 'H87',
        objetoImp: '02' as const,
      },
      {
        nombre: 'Agua Horchata',
        cantidad: 2,
        precioUnitario: '47.50',
        claveProdServ: '90101501',
        claveUnidad: 'H87',
        objetoImp: '02' as const,
      },
      {
        nombre: 'Flan',
        cantidad: 1,
        precioUnitario: '19.99',
        claveProdServ: '90101501',
        claveUnidad: 'H87',
        objetoImp: '02' as const,
      },
    ];
    const pricing = calcularOrdenCompartida({
      items: items.map((i) => ({ precioOriginal: i.precioUnitario, cantidad: i.cantidad })),
      ivaIncluido: true,
      ivaTasa: '0.16',
    });

    const payload = buildCfdiIndividualPayload({
      referenciaIdempotencia: 'cfdi:test:1',
      emisor: EMISOR_BASE,
      receptor: RECEPTOR_BASE,
      folioFiscal: 1,
      fecha: '2026-11-19T10:00:00',
      ivaIncluido: true,
      ivaTasa: '0.16',
      ordenTotalTicket: pricing.total.toFixed(2),
      ordenDescuentoTicket: pricing.descuento.toFixed(2),
      propinaExcluida: '45.00',
      pagos: [
        { metodoPago: 'efectivo', monto: '100.00' },
        { metodoPago: 'tarjeta_credito', monto: '114.98' },
      ],
      conceptos: items,
    });

    expect(payload.total).toBe(pricing.total.toFixed(2));
    expect(payload.formaPago).toBe('04');
    const sumImp = payload.conceptos.reduce((a, c) => a.plus(c.importe), new ExactDecimal(0));
    const sumIva = payload.conceptos.reduce(
      (a, c) => a.plus(c.traslados[0]?.importe ?? 0),
      new ExactDecimal(0),
    );
    expect(sumImp.plus(sumIva).toFixed(2)).toBe(payload.total);
  });
});

describe('Constructor Puro CFDI 4.0 — Descuentos y Tasa Fronteriza 8%', () => {
  it('cuadra al centavo con descuentos a nivel orden y tasa fronteriza 8%', () => {
    const items = [
      {
        nombre: 'Arrachera',
        cantidad: 2,
        precioUnitario: '245.50',
        claveProdServ: '90101501',
        claveUnidad: 'E48',
        objetoImp: '02' as const,
      },
      {
        nombre: 'Limonada',
        cantidad: 3,
        precioUnitario: '41.33',
        claveProdServ: '90101501',
        claveUnidad: 'H87',
        objetoImp: '02' as const,
      },
    ];
    const pricing = calcularOrdenCompartida({
      items: items.map((i) => ({ precioOriginal: i.precioUnitario, cantidad: i.cantidad })),
      ivaIncluido: true,
      ivaTasa: '0.08',
      descuentos: [{ tipo: 'porcentaje', valor: '15' }],
    });

    const payload = buildCfdiIndividualPayload({
      referenciaIdempotencia: 'cfdi:test:2',
      emisor: { ...EMISOR_BASE, codigoPostal: '22000' },
      receptor: RECEPTOR_BASE,
      folioFiscal: 2,
      fecha: '2026-11-19T11:00:00',
      ivaIncluido: true,
      ivaTasa: '0.08',
      ordenTotalTicket: pricing.total.toFixed(2),
      ordenDescuentoTicket: pricing.descuento.toFixed(2),
      pagos: [
        { metodoPago: 'efectivo', monto: '261.37' },
        { metodoPago: 'tarjeta_debito', monto: '261.37' },
      ],
      conceptos: items,
    });

    expect(payload.formaPago).toBe('28');
    expect(payload.total).toBe(pricing.total.toFixed(2));
    expect(payload.conceptos[0].traslados[0].tasaOCuota).toBe('0.080000');
    const calcTotal = new ExactDecimal(payload.subTotal)
      .minus(payload.descuento ?? '0.00')
      .plus(payload.totalImpuestosTrasladados);
    expect(calcTotal.toFixed(2)).toBe(payload.total);
  });
});

describe('Constructor Puro CFDI 4.0 — Bloqueo de Claves, Global y Pagos Mixtos', () => {
  it('bloquea la construcción si falta claveProdServ, claveUnidad u objetoImp', () => {
    expect(() =>
      buildCfdiIndividualPayload({
        referenciaIdempotencia: 'cfdi:test:missing',
        emisor: EMISOR_BASE,
        receptor: RECEPTOR_BASE,
        folioFiscal: 3,
        fecha: '2026-11-19T12:00:00',
        ivaIncluido: true,
        ivaTasa: '0.16',
        ordenTotalTicket: '100.00',
        pagos: [{ metodoPago: 'efectivo', monto: '100.00' }],
        conceptos: [
          {
            nombre: 'Sin clave',
            cantidad: 1,
            precioUnitario: '100.00',
            claveProdServ: null,
            claveUnidad: 'E48',
            objetoImp: '02',
          },
        ],
      }),
    ).toThrow('PRODUCTO_SIN_DATOS_FISCALES');
  });

  it('construye Factura Global 4.0 con XAXX010101000 e InformacionGlobal', () => {
    const payload = buildCfdiGlobalPayload({
      referenciaIdempotencia: 'cfdi:global:1',
      emisor: EMISOR_BASE,
      folioFiscal: 1,
      fecha: '2026-11-30T23:55:00',
      periodicidad: '04',
      meses: '11',
      anio: 2026,
      ivaTasa: '0.16',
      ordenes: [
        {
          folio: 'ORD-0001',
          subtotal: '86.21',
          descuento: '0.00',
          impuestos: '13.79',
          total: '100.00',
          pagos: [{ metodoPago: 'efectivo', monto: '100.00' }],
        },
        {
          folio: 'ORD-0002',
          subtotal: '215.52',
          descuento: '0.00',
          impuestos: '34.48',
          total: '250.00',
          pagos: [{ metodoPago: 'tarjeta_debito', monto: '250.00' }],
        },
      ],
    });

    expect(payload.receptor.rfc).toBe('XAXX010101000');
    expect(payload.informacionGlobal).toEqual({ periodicidad: '04', meses: '11', anio: 2026 });
    expect(payload.formaPago).toBe('28');
    expect(payload.total).toBe('350.00');
    expect(resolverFormaPagoMixta([{ metodoPago: 'transferencia', monto: '200' }])).toBe('03');
  });
});
