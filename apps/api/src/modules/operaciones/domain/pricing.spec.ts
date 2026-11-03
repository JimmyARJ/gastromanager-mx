import {
  calcularOrden,
  PricingOrden,
  verificarPrecioOfflineReproducible,
} from './pricing';

describe('Motor de Precios: calcularOrden (Funciones Puras)', () => {
  it('1. Calcula correctamente sin IVA (el IVA se suma al final)', () => {
    const orden: PricingOrden = {
      ivaIncluido: false,
      ivaTasa: 0.16,
      items: [
        { precioOriginal: 100, cantidad: 2 }, // 200 base
      ],
    };

    const res = calcularOrden(orden);
    expect(res.subtotal.toNumber()).toBe(200.0);
    expect(res.impuestos.toNumber()).toBe(32.0); // 200 * 0.16
    expect(res.total.toNumber()).toBe(232.0); // 200 + 32
  });

  it('2. Calcula correctamente con IVA incluido (desglose)', () => {
    const orden: PricingOrden = {
      ivaIncluido: true,
      ivaTasa: 0.16,
      items: [
        { precioOriginal: 116, cantidad: 1 }, // 116 total
      ],
    };

    const res = calcularOrden(orden);
    expect(res.subtotal.toNumber()).toBe(100.0); // 116 / 1.16
    expect(res.impuestos.toNumber()).toBe(16.0); // 116 - 100
    expect(res.total.toNumber()).toBe(116.0);
  });

  it('3. Suma el costo extra de los modificadores', () => {
    const orden: PricingOrden = {
      ivaIncluido: false,
      ivaTasa: 0.16,
      items: [
        {
          precioOriginal: 100,
          cantidad: 1,
          modificadores: [
            { nombre: 'Extra Queso', precioExtra: 15 },
            { nombre: 'Sin Cebolla', precioExtra: 0 },
          ],
        },
      ],
    };
    // Base = 115
    const res = calcularOrden(orden);
    expect(res.subtotal.toNumber()).toBe(115.0);
    expect(res.impuestos.toNumber()).toBe(18.4); // 115 * 0.16
    expect(res.total.toNumber()).toBe(133.4);
  });

  it('4. Maneja la franja fronteriza (IVA al 8%)', () => {
    const orden: PricingOrden = {
      ivaIncluido: true,
      ivaTasa: 0.08,
      items: [
        { precioOriginal: 108, cantidad: 1 }, // Base debería ser 100
      ],
    };

    const res = calcularOrden(orden);
    expect(res.subtotal.toNumber()).toBe(100.0);
    expect(res.impuestos.toNumber()).toBe(8.0);
    expect(res.total.toNumber()).toBe(108.0);
  });

  it('5. Propiedad matemática: total == subtotal + impuestos SIEMPRE', () => {
    for (let i = 0; i < 50; i++) {
      const ivaIncluido = Math.random() > 0.5;
      const ivaTasa = Math.random() > 0.5 ? 0.16 : 0.08;

      const orden: PricingOrden = {
        ivaIncluido,
        ivaTasa,
        items: [
          {
            precioOriginal: Math.random() * 500,
            cantidad: Math.floor(Math.random() * 5) + 1,
            modificadores: [{ nombre: 'M', precioExtra: Math.random() * 50 }],
          },
        ],
      };

      const res = calcularOrden(orden);
      const sumaManual = res.subtotal.plus(res.impuestos);

      // Identidad contable estricta al centavo: subtotal + impuestos === total
      expect(sumaManual.equals(res.total)).toBe(true);
    }
  });

  it('6. Aplica descuentos por porcentaje y monto fijo recalculando subtotal, impuestos y total', () => {
    const ordenPorcentaje: PricingOrden = {
      ivaIncluido: true,
      ivaTasa: 0.16,
      items: [{ precioOriginal: 116, cantidad: 2 }], // 232 bruto
      descuentos: [{ tipo: 'porcentaje', valor: 50 }], // -116
    };
    const resPct = calcularOrden(ordenPorcentaje);
    expect(resPct.descuento.toNumber()).toBe(116.0);
    expect(resPct.total.toNumber()).toBe(116.0);
    expect(resPct.subtotal.toNumber()).toBe(100.0);
    expect(resPct.impuestos.toNumber()).toBe(16.0);

    const ordenMonto: PricingOrden = {
      ivaIncluido: true,
      ivaTasa: 0.16,
      items: [{ precioOriginal: 116, cantidad: 1 }],
      descuentos: [{ tipo: 'monto', valor: 200 }], // excede el total, se topa en 116
    };
    const resMonto = calcularOrden(ordenMonto);
    expect(resMonto.descuento.toNumber()).toBe(116.0);
    expect(resMonto.total.toNumber()).toBe(0.0);
    expect(resMonto.subtotal.toNumber()).toBe(0.0);
    expect(resMonto.impuestos.toNumber()).toBe(0.0);
  });

  it('7. Reproduce precios cobrados offline mediante catálogo actual o historial de versiones', () => {
    const okActual = verificarPrecioOfflineReproducible({
      precioCobrado: '85.00',
      precioActualCatalogo: '85.00',
      historial: [],
    });
    expect(okActual.reproducible).toBe(true);
    expect(okActual.fuente).toBe('CATALOGO_ACTUAL');

    const okHistorial = verificarPrecioOfflineReproducible({
      precioCobrado: '75.00',
      precioActualCatalogo: '85.00',
      catalogoVersionOrden: 2,
      historial: [
        {
          precio: '75.00',
          catalogoVersion: 2,
          vigenteDesde: '2026-10-01T00:00:00Z',
          vigenteHasta: '2026-10-20T00:00:00Z',
        },
      ],
    });
    expect(okHistorial.reproducible).toBe(true);
    expect(okHistorial.fuente).toBe('HISTORIAL_VERSION');

    const noReproducible = verificarPrecioOfflineReproducible({
      precioCobrado: '49.99',
      precioActualCatalogo: '85.00',
      catalogoVersionOrden: 3,
      historial: [
        {
          precio: '75.00',
          catalogoVersion: 2,
          vigenteDesde: '2026-10-01T00:00:00Z',
          vigenteHasta: '2026-10-20T00:00:00Z',
        },
      ],
    });
    expect(noReproducible.reproducible).toBe(false);
    expect(noReproducible.fuente).toBe('NO_REPRODUCIBLE');
  });
});
