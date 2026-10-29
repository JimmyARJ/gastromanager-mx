import {
  encodeCp858,
  decodeCp858,
  getColumnsForWidth,
  wrapText,
  formatColumns,
  renderComandaCocina,
  renderTicketCuenta,
  renderCorteZ,
  renderPaginaPrueba,
  renderAperturaCajon,
  bytesToHex,
} from './index';

describe('@gastromanager/print — Renderer ESC/POS puro', () => {
  describe('Codificación CP858 (acentos, ñ y símbolos en español)', () => {
    it('codifica y decodifica exactamente "Piña colada", "Jalapeño" y "Cuenta N.º 1" en CP858', () => {
      const pina = encodeCp858('Piña colada');
      // 'ñ' en CP858 es 0xA4 (164)
      expect(Array.from(pina)).toContain(0xa4);
      expect(decodeCp858(pina)).toBe('Piña colada');

      const jalapeno = encodeCp858('Jalapeño');
      expect(Array.from(jalapeno)).toContain(0xa4);
      expect(decodeCp858(jalapeno)).toBe('Jalapeño');

      const cuenta = encodeCp858('Cuenta N.º 1');
      // 'º' en CP858 es 0xA7 (167)
      expect(Array.from(cuenta)).toContain(0xa7);
      expect(decodeCp858(cuenta)).toBe('Cuenta N.º 1');
    });

    it('mapea todas las vocales acentuadas, diéresis y signos de apertura', () => {
      const sample = '¡Árbol, Éxito, Ídolo, Órdenes, Útil, Niño, Ñandú, Pingüino! ¿Listo?';
      const encoded = encodeCp858(sample);
      expect(encoded.length).toBe(sample.length);
      expect(decodeCp858(encoded)).toBe(sample);
    });
  });

  describe('Ajuste de líneas para papel de 58 mm (32 cols) y 80 mm (48 cols)', () => {
    it('retorna 32 columnas para 58 mm y 48 columnas para 80 mm', () => {
      expect(getColumnsForWidth(58)).toBe(32);
      expect(getColumnsForWidth(80)).toBe(48);
    });

    it('envuelve líneas largas sin exceder el límite de columnas en 58 mm y 80 mm', () => {
      const texto = 'Orden especial de tacos de suadero bien dorados con cebolla y cilantro aparte';
      const lines58 = wrapText(texto, 32);
      for (const line of lines58) {
        expect(line.length).toBeLessThanOrEqual(32);
      }

      const lines80 = wrapText(texto, 48);
      for (const line of lines80) {
        expect(line.length).toBeLessThanOrEqual(48);
      }
    });

    it('alinea columnas izquierda y derecha exactamente al ancho objetivo', () => {
      const row80 = formatColumns('2x Taco al Pastor', '$50.00', 48);
      expect(row80.length).toBe(48);
      expect(row80.startsWith('2x Taco al Pastor')).toBe(true);
      expect(row80.endsWith('$50.00')).toBe(true);

      const row58 = formatColumns('1x Piña colada', '$85.00', 32);
      expect(row58.length).toBe(32);
      expect(row58.startsWith('1x Piña colada')).toBe(true);
      expect(row58.endsWith('$85.00')).toBe(true);
    });
  });

  describe('Plantillas ESC/POS y Snapshots Deterministas', () => {
    const fechaFija = '2026-10-21 14:30:00';

    it('1. Comanda de cocina por ronda (80 mm y 58 mm, con notas, modificadores y marca de reimpresión)', () => {
      const comanda80 = renderComandaCocina({
        restaurante: 'Tacos El Patrón',
        estacion: 'Cocina Caliente',
        folio: 'ORD-000125',
        mesa: 'T-04',
        mesero: 'Pedro Martínez',
        ronda: 2,
        fechaHora: fechaFija,
        anchoMm: 80,
        esReimpresion: true,
        items: [
          {
            cantidad: 3,
            nombre: 'Taco al Pastor',
            modificadores: ['Queso extra', 'Tortilla hecha a mano'],
            notas: 'Sin piña, salsa de jalapeño aparte',
          },
          {
            cantidad: 1,
            nombre: 'Piña colada',
            modificadores: [],
            notas: null,
          },
        ],
      });

      expect(comanda80.columnas).toBe(48);
      expect(comanda80.previewText).toContain('*** REIMPRESIÓN ***');
      expect(comanda80.previewText).toContain('RONDA #2');
      expect(comanda80.previewText).toContain('Mesa: T-04');
      expect(comanda80.previewText).toContain('Mesero: Pedro Martínez');
      expect(comanda80.previewText).toContain('+ Queso extra');
      expect(comanda80.previewText).toContain('>> NOTA: Sin piña, salsa de jalapeño aparte');

      const hex80 = bytesToHex(comanda80.bytes);
      // Debe iniciar con ESC @ (1b 40) y selección CP858 (1b 74 13)
      expect(hex80.startsWith('1b 40 1b 74 13')).toBe(true);
      // Debe terminar con corte parcial/total GS V (1d 56)
      expect(hex80.endsWith('1d 56 41 00')).toBe(true);

      // Snapshot determinista de vista previa y firma hexadecimal
      expect(comanda80.previewText).toMatchInlineSnapshot(`
"================================================
              *** REIMPRESIÓN ***               
                COCINA CALIENTE                 
                    RONDA #2                    
================================================
Mesa: T-04                     Folio: ORD-000125
Mesero: Pedro Martínez
Hora: 2026-10-21 14:30:00
------------------------------------------------
3x Taco al Pastor
   + Queso extra
   + Tortilla hecha a mano
   >> NOTA: Sin piña, salsa de jalapeño aparte
1x Piña colada
================================================"
`);

      expect(hex80).toMatchInlineSnapshot(
        `"1b 40 1b 74 13 1b 61 01 1d 42 01 1b 45 01 2a 2a 2a 20 52 45 49 4d 50 52 45 53 49 e0 4e 20 2a 2a 2a 0a 1d 42 00 1d 21 11 43 4f 43 49 4e 41 20 43 41 4c 49 45 4e 54 45 0a 52 4f 4e 44 41 20 23 32 0a 1d 21 00 1b 45 00 1b 61 00 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 0a 4d 65 73 61 3a 20 54 2d 30 34 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 46 6f 6c 69 6f 3a 20 4f 52 44 2d 30 30 30 31 32 35 0a 4d 65 73 65 72 6f 3a 20 50 65 64 72 6f 20 4d 61 72 74 a1 6e 65 7a 0a 48 6f 72 61 3a 20 32 30 32 36 2d 31 30 2d 32 31 20 31 34 3a 33 30 3a 30 30 0a 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 0a 1b 45 01 1d 21 01 33 78 20 54 61 63 6f 20 61 6c 20 50 61 73 74 6f 72 0a 1d 21 00 1b 45 00 1b 45 01 20 20 20 2b 20 51 75 65 73 6f 20 65 78 74 72 61 0a 20 20 20 2b 20 54 6f 72 74 69 6c 6c 61 20 68 65 63 68 61 20 61 20 6d 61 6e 6f 0a 1d 42 01 20 20 20 3e 3e 20 4e 4f 54 41 3a 20 53 69 6e 20 70 69 a4 61 2c 20 73 61 6c 73 61 20 64 65 20 6a 61 6c 61 70 65 a4 6f 20 61 70 61 72 74 65 0a 1d 42 00 1b 45 00 1b 45 01 1d 21 01 31 78 20 50 69 a4 61 20 63 6f 6c 61 64 61 0a 1d 21 00 1b 45 00 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 3d 0a 1b 64 03 1d 56 41 00"`,
      );

      // Verificación en 58 mm (32 columnas)
      const comanda58 = renderComandaCocina({
        restaurante: 'Tacos El Patrón',
        estacion: 'Barra',
        folio: 'ORD-000125',
        mesa: 'T-04',
        mesero: 'Pedro Martínez',
        ronda: 1,
        fechaHora: fechaFija,
        anchoMm: 58,
        items: [
          {
            cantidad: 2,
            nombre: 'Piña colada con crema de coco',
            modificadores: ['Con jalapeño escarchado'],
            notas: 'Cuenta N.º 1',
          },
        ],
      });
      expect(comanda58.columnas).toBe(32);
      for (const line of comanda58.previewText.split('\n')) {
        expect(line.length).toBeLessThanOrEqual(32);
      }
      expect(comanda58.previewText).toMatchInlineSnapshot(`
"================================
             BARRA              
            RONDA #1            
================================
Mesa: T-04     Folio: ORD-000125
Mesero: Pedro Martínez
Hora: 2026-10-21 14:30:00
--------------------------------
2x Piña colada con crema de coco
   + Con jalapeño escarchado
   >> NOTA: Cuenta N.º 1
================================"
`);
    });

    it('2. Ticket de cuenta con espacio para QR, acentos y soporte de folio provisional offline', () => {
      const ticket = renderTicketCuenta({
        restaurante: 'Tacos El Patrón',
        direccion: 'Av. Insurgentes Sur 1234, CDMX',
        rfc: 'TEP260101AAA',
        folio: 'ORD-000001',
        cuentaLabel: 'Cuenta N.º 1',
        mesa: 'T-01',
        mesero: 'Pedro Martínez',
        fechaHora: fechaFija,
        anchoMm: 80,
        subtotal: '193.97',
        descuento: '0.00',
        impuestos: '31.03',
        propina: '25.00',
        total: '225.00',
        qrFacturacionUrl: 'https://facturacion.gastromanager.mx/tacos-el-patron/ORD-000001',
        items: [
          {
            cantidad: 2,
            nombre: 'Piña colada',
            precioUnitario: '70.00',
            importe: '140.00',
          },
          {
            cantidad: 1,
            nombre: 'Guacamole con Jalapeño',
            precioUnitario: '85.00',
            importe: '85.00',
          },
        ],
        pagos: [{ metodoPago: 'efectivo', monto: '225.00' }],
      });

      expect(ticket.previewText).toContain('Cuenta N.º 1');
      expect(ticket.previewText).toContain('Piña colada');
      expect(ticket.previewText).toContain('Guacamole con Jalapeño');
      expect(ticket.previewText).toContain('[ QR FACTURACIÓN / VERIFICACIÓN ]');
      expect(ticket.previewText.replace(/\n/g, '')).toContain(
        'https://facturacion.gastromanager.mx/tacos-el-patron/ORD-000001',
      );

      expect(ticket.previewText).toMatchInlineSnapshot(`
"                TACOS EL PATRÓN                 
         Av. Insurgentes Sur 1234, CDMX         
               RFC: TEP260101AAA                
------------------------------------------------
Cuenta N.º 1                   Folio: ORD-000001
Mesa: T-01                Mesero: Pedro Martínez
Fecha: 2026-10-21 14:30:00
------------------------------------------------
CANT DESCRIPCIÓN                         IMPORTE
------------------------------------------------
2    Piña colada                         $140.00
1    Guacamole con Jalapeño               $85.00
------------------------------------------------
SUBTOTAL                                 $193.97
IVA (16%)                                 $31.03
PROPINA                                   $25.00
================================================
TOTAL                                    $225.00
================================================
PAGO (EFECTIVO)                          $225.00
------------------------------------------------
       [ QR FACTURACIÓN / VERIFICACIÓN ]        
https://facturacion.gastromanager.mx/tacos-el-pa
tron/ORD-000001
------------------------------------------------
         *** GRACIAS POR SU VISITA ***          
        ESTE NO ES UN COMPROBANTE FISCAL        "
`);
    });

    it('3. Corte Z de caja con arqueo ciego y diferencia', () => {
      const corte = renderCorteZ({
        restaurante: 'Tacos El Patrón',
        turnoId: 12,
        responsable: 'Laura Cajera',
        fechaApertura: '2026-10-21 08:00:00',
        fechaCierre: '2026-10-21 20:00:00',
        anchoMm: 80,
        apertura: '1000.00',
        ventasEfectivo: '4500.50',
        ventasOtros: '2300.00',
        ingresos: '200.00',
        retiros: '500.00',
        esperado: '5200.50',
        fisico: '5200.50',
        diferencia: '0.00',
      });

      expect(corte.previewText).toContain('CORTE DE CAJA (Z)');
      expect(corte.previewText).toContain('Turno #12');
      expect(corte.previewText).toContain('$5200.50');
      expect(bytesToHex(corte.bytes).startsWith('1b 40 1b 74 13')).toBe(true);
      expect(corte.previewText).toMatchInlineSnapshot(`
"================================================
               CORTE DE CAJA (Z)                
          Tacos El Patrón - Turno #12           
================================================
Responsable:                        Laura Cajera
Apertura:                    2026-10-21 08:00:00
Cierre:                      2026-10-21 20:00:00
------------------------------------------------
Fondo Inicial:                          $1000.00
(+) Ventas Efectivo:                    $4500.50
(+) Entradas Caja:                       $200.00
(-) Salidas Caja:                        $500.00
------------------------------------------------
EFECTIVO ESPERADO:                      $5200.50
EFECTIVO CONTADO:                       $5200.50
DIFERENCIA:                                $0.00
------------------------------------------------
Ventas Tarjeta/Transf:                  $2300.00
================================================
          Firma Responsable / Gerente           "
`);
    });

    it('4. Página de prueba con "Piña colada", "Jalapeño" y "Cuenta N.º 1"', () => {
      const prueba = renderPaginaPrueba({
        restaurante: 'Tacos El Patrón',
        impresoraNombre: 'Cocina Principal',
        tipo: 'cocina',
        conexion: 'red',
        ipAddress: '192.168.1.50',
        puerto: 9100,
        anchoMm: 80,
        fechaHora: fechaFija,
      });

      expect(prueba.previewText).toContain('Piña colada');
      expect(prueba.previewText).toContain('Jalapeño');
      expect(prueba.previewText).toContain('Cuenta N.º 1');
      expect(decodeCp858(prueba.bytes)).toContain('Piña colada');
      expect(decodeCp858(prueba.bytes)).toContain('Jalapeño');
      expect(decodeCp858(prueba.bytes)).toContain('Cuenta N.º 1');
      expect(prueba.previewText).toMatchInlineSnapshot(`
"================================================
          PRUEBA DE IMPRESORA ESC/POS           
                Tacos El Patrón                 
================================================
Impresora:                      Cocina Principal
Estación:                                 COCINA
Conexión:                red (192.168.1.50:9100)
Ancho Papel:                     80 mm (48 cols)
Fecha:                       2026-10-21 14:30:00
------------------------------------------------
Regla de columnas:
123456789012345678901234567890123456789012345678
------------------------------------------------
Prueba CP858 (Español / México):
  * Piña colada
  * Jalapeño
  * Cuenta N.º 1
  * ¡Árbol, Éxito, Ídolo, Órdenes, Útil!
================================================"
`);
    });

    it('5. Apertura de cajón de dinero genera comando de pulso ESC p', () => {
      const cajon = renderAperturaCajon();
      expect(bytesToHex(cajon.bytes)).toBe('1b 40 1b 70 00 19 fa');
      expect(cajon.previewText).toBe('[APERTURA DE CAJÓN DE DINERO]');
    });
  });
});
