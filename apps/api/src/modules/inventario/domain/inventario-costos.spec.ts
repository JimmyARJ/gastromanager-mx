import { Prisma } from '@prisma/client';
import {
  calcularCostoPromedioPonderado,
  calcularConsumoEfectivoReceta,
  calcularFoodCostProducto,
  planificarConteoFisico,
} from './inventario-costos';

const Decimal = Prisma.Decimal;

describe('Dominio de Inventario y Costos (Paso 5 y 6)', () => {
  describe('1. Costo Promedio Ponderado (CPP)', () => {
    it('Calcula CPP ponderado cuando el stock previo es positivo', () => {
      // Stock previo: 10 kg a $100.0000/kg ($1,000) + Compra: 5 kg a $130.0000/kg ($650) = 15 kg -> $1,650 / 15 = $110.0000
      const cpp = calcularCostoPromedioPonderado(
        new Decimal('10.0000'),
        new Decimal('100.0000'),
        new Decimal('5.0000'),
        new Decimal('130.0000'),
      );
      expect(cpp.toFixed(4)).toBe('110.0000');
    });

    it('Si el stock previo es cero, el nuevo CPP es igual al costo de compra', () => {
      const cpp = calcularCostoPromedioPonderado(
        new Decimal('0.0000'),
        new Decimal('95.5000'),
        new Decimal('8.5000'),
        new Decimal('112.2500'),
      );
      expect(cpp.toFixed(4)).toBe('112.2500');
    });

    it('Si el stock previo es negativo, el nuevo CPP adopta el costo de la nueva compra', () => {
      const cpp = calcularCostoPromedioPonderado(
        new Decimal('-2.5000'),
        new Decimal('80.0000'),
        new Decimal('10.0000'),
        new Decimal('92.5000'),
      );
      expect(cpp.toFixed(4)).toBe('92.5000');
    });

    it('Maneja precisión de 4 decimales sin errores de punto flotante', () => {
      // 1.2500 kg a $45.3333 + 2.7500 kg a $51.6667 = (56.666625 + 142.083425) / 4 = 198.75005 / 4 = 49.6875
      const cpp = calcularCostoPromedioPonderado(
        new Decimal('1.2500'),
        new Decimal('45.3333'),
        new Decimal('2.7500'),
        new Decimal('51.6667'),
      );
      expect(cpp.toFixed(4)).toBe('49.6875');
    });
  });

  describe('2. Conteo físico por lotes', () => {
    it('Calcula deltas exactos por insumo e ignora insumos sin diferencia', () => {
      const actuales = [
        { insumoId: 1, stockActual: new Decimal('10.0000'), costoPromedio: new Decimal('50.0000') },
        { insumoId: 2, stockActual: new Decimal('5.5000'), costoPromedio: new Decimal('20.0000') },
        { insumoId: 3, stockActual: new Decimal('3.0000'), costoPromedio: new Decimal('15.0000') },
      ];
      const conteo = [
        { insumoId: 1, stockContado: new Decimal('8.2500') }, // -1.7500
        { insumoId: 2, stockContado: new Decimal('5.5000') }, // 0 -> sin movimiento
        { insumoId: 3, stockContado: new Decimal('4.1250') }, // +1.1250
      ];

      const ajustes = planificarConteoFisico(actuales, conteo);
      expect(ajustes).toHaveLength(2);
      expect(ajustes[0].insumoId).toBe(1);
      expect(ajustes[0].delta.toFixed(4)).toBe('-1.7500');
      expect(ajustes[0].stockResultante.toFixed(4)).toBe('8.2500');

      expect(ajustes[1].insumoId).toBe(3);
      expect(ajustes[1].delta.toFixed(4)).toBe('1.1250');
      expect(ajustes[1].stockResultante.toFixed(4)).toBe('4.1250');
    });
  });

  describe('3. Recetas: merma esperada y Food Cost teórico', () => {
    it('Calcula cantidad efectiva = cantidadRequerida * (1 + mermaEsperadaPct / 100)', () => {
      // 0.1500 kg con 10% de merma esperada -> 0.1650 kg por unidad; por 3 unidades -> 0.4950 kg
      const total = calcularConsumoEfectivoReceta(
        new Decimal('0.1500'),
        new Decimal('10.00'),
        3,
      );
      expect(total.toFixed(4)).toBe('0.4950');
    });

    it('Calcula costo teórico del platillo y % de food cost sobre precio sin IVA', () => {
      // Producto de $116.00 IVA incluido (16% IVA -> precio sin IVA = $100.00)
      // Insumo 1: 0.2000 kg + 10% merma (= 0.2200 kg) a $100/kg = $22.00
      // Insumo 2: 2 pza + 0% merma (= 2 pza) a $4.00/pza = $8.00
      // Costo receta = $30.00 -> Food Cost % sobre precio sin IVA ($100) = 30.00%
      const res = calcularFoodCostProducto({
        precioVenta: new Decimal('116.00'),
        ivaIncluido: true,
        ivaTasa: new Decimal('0.16'),
        ingredientes: [
          {
            cantidadRequerida: new Decimal('0.2000'),
            mermaEsperadaPct: new Decimal('10.00'),
            costoPromedio: new Decimal('100.0000'),
          },
          {
            cantidadRequerida: new Decimal('2.0000'),
            mermaEsperadaPct: new Decimal('0.00'),
            costoPromedio: new Decimal('4.0000'),
          },
        ],
      });

      expect(res.costoReceta.toFixed(2)).toBe('30.00');
      expect(res.precioSinIva.toFixed(2)).toBe('100.00');
      expect(res.foodCostPct.toFixed(2)).toBe('30.00');
    });
  });
});
