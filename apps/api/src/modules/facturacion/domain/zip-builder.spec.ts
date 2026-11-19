import { buildZipBuffer, crc32 } from './zip-builder';

describe('Empaquetador ZIP Mensual para Contador (Paso 8)', () => {
  it('genera un buffer PKZIP válido con CRC32 estándar y nombres de archivo intactos', () => {
    expect(crc32(Buffer.from('123456789', 'utf8'))).toBe(0xcbf43926);

    const zip = buildZipBuffer([
      { name: 'resumen-2026-11.csv', content: 'serie,folio,total\nA,1,100.00\n' },
      { name: 'xml/A-1.xml', content: '<cfdi:Comprobante Version="4.0"/>' },
    ]);

    // Cabecera local PK\x03\x04 y directorio final PK\x05\x06
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.includes(Buffer.from('resumen-2026-11.csv', 'utf8'))).toBe(true);
    expect(zip.includes(Buffer.from('xml/A-1.xml', 'utf8'))).toBe(true);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
  });
});
