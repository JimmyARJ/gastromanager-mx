import {
  ruteoPorEstacion,
  resolverImpresoraCaja,
  construirReferenciaJob,
  ImpresoraEstacion,
  RuteoItemInput,
} from './ruteo-estaciones';

describe('Ruteo por Estación e Idempotencia de Impresión (Dominio)', () => {
  const impresorasBase: ImpresoraEstacion[] = [
    {
      id: 1,
      nombre: 'Cocina Caliente',
      tipo: 'cocina',
      activa: true,
      esPredeterminada: true,
      anchoMm: 80,
    },
    {
      id: 2,
      nombre: 'Barra Bebidas',
      tipo: 'barra',
      activa: true,
      esPredeterminada: false,
      anchoMm: 58,
    },
    {
      id: 3,
      nombre: 'Caja Principal',
      tipo: 'caja',
      activa: true,
      esPredeterminada: true,
      anchoMm: 80,
    },
    {
      id: 4,
      nombre: 'Cocina Fría (Inactiva)',
      tipo: 'cocina',
      activa: false,
      esPredeterminada: false,
      anchoMm: 80,
    },
  ];

  it('agrupa renglones por la impresora configurada en su categoría (cocina vs barra)', () => {
    const items: RuteoItemInput[] = [
      {
        detalleId: '101',
        productoId: 10,
        nombreProducto: 'Taco al Pastor',
        cantidad: 3,
        notas: 'Con todo',
        modificadores: [{ nombre: 'Queso extra', precioExtra: '15.00' }],
        categoriaId: 1,
        categoriaNombre: 'Tacos',
        categoriaImpresoraId: 1,
      },
      {
        detalleId: '102',
        productoId: 20,
        nombreProducto: 'Piña Colada',
        cantidad: 2,
        notas: 'Sin popote',
        modificadores: [],
        categoriaId: 2,
        categoriaNombre: 'Bebidas',
        categoriaImpresoraId: 2,
      },
      {
        detalleId: '103',
        productoId: 11,
        nombreProducto: 'Gringa de Asada',
        cantidad: 1,
        notas: null,
        modificadores: [],
        categoriaId: 1,
        categoriaNombre: 'Tacos',
        categoriaImpresoraId: 1,
      },
    ];

    const lotes = ruteoPorEstacion(items, impresorasBase);
    expect(lotes).toHaveLength(2);

    const loteCocina = lotes.find((l) => l.impresora.id === 1);
    const loteBarra = lotes.find((l) => l.impresora.id === 2);

    expect(loteCocina).toBeDefined();
    expect(loteCocina?.items).toHaveLength(2);
    expect(loteCocina?.items.map((i) => i.nombreProducto)).toEqual([
      'Taco al Pastor',
      'Gringa de Asada',
    ]);

    expect(loteBarra).toBeDefined();
    expect(loteBarra?.items).toHaveLength(1);
    expect(loteBarra?.items[0].nombreProducto).toBe('Piña Colada');
  });

  it('usa la impresora de cocina predeterminada cuando la categoría no tiene impresora o su impresora está inactiva', () => {
    const items: RuteoItemInput[] = [
      {
        detalleId: '201',
        productoId: 30,
        nombreProducto: 'Guacamole con Totopos',
        cantidad: 1,
        categoriaId: 3,
        categoriaNombre: 'Entradas (Sin impresora)',
        categoriaImpresoraId: null,
      },
      {
        detalleId: '202',
        productoId: 31,
        nombreProducto: 'Ceviche',
        cantidad: 1,
        categoriaId: 4,
        categoriaNombre: 'Mariscos (Impresora inactiva)',
        categoriaImpresoraId: 4,
      },
    ];

    const lotes = ruteoPorEstacion(items, impresorasBase);
    expect(lotes).toHaveLength(1);
    expect(lotes[0].impresora.id).toBe(1);
    expect(lotes[0].items).toHaveLength(2);
  });

  it('retorna arreglo vacío si no existen impresoras activas de cocina o barra', () => {
    const soloCaja: ImpresoraEstacion[] = [
      {
        id: 3,
        nombre: 'Caja Principal',
        tipo: 'caja',
        activa: true,
        esPredeterminada: true,
        anchoMm: 80,
      },
    ];
    const items: RuteoItemInput[] = [
      {
        detalleId: '301',
        productoId: 10,
        nombreProducto: 'Taco al Pastor',
        cantidad: 2,
        categoriaId: 1,
        categoriaNombre: 'Tacos',
        categoriaImpresoraId: null,
      },
    ];

    expect(ruteoPorEstacion(items, soloCaja)).toEqual([]);
  });

  it('resuelve la impresora de caja activa predeterminada para tickets y cortes', () => {
    const caja = resolverImpresoraCaja(impresorasBase);
    expect(caja?.id).toBe(3);
  });

  it('construye referencias deterministas para idempotencia y distingue reimpresiones', () => {
    const refRonda1 = construirReferenciaJob('COMANDA', { ordenId: '50', ronda: 1 });
    const refRonda1Dup = construirReferenciaJob('COMANDA', { ordenId: '50', ronda: 1 });
    const refRonda2 = construirReferenciaJob('COMANDA', { ordenId: '50', ronda: 2 });

    expect(refRonda1).toBe('orden:50:ronda:1');
    expect(refRonda1).toBe(refRonda1Dup);
    expect(refRonda1).not.toBe(refRonda2);

    const refTicketOrig = construirReferenciaJob('TICKET', { ordenId: '50' });
    const refTicketReprint = construirReferenciaJob('TICKET', {
      ordenId: '50',
      esReimpresion: true,
      reimpresionToken: 'uuid-123',
    });

    expect(refTicketOrig).toBe('orden:50');
    expect(refTicketReprint).toBe('orden:50:reimpresion:uuid-123');
  });
});
