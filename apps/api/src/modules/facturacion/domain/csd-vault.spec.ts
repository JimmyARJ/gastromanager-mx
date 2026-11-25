import { redactSensitiveData } from '../../../common/utils/log-redactor';
import {
  decryptCsdSecret,
  encryptCsdSecret,
  sanitizeEmisorResponse,
  validarCodigoPostalMx,
  validarRfcMx,
} from './csd-vault';

describe('Custodia Segura de CSD y Validaciones Fiscales Base (Paso 2)', () => {
  const masterKeyHex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const tenantA = '00000000-0000-0000-0000-000000000001';
  const tenantB = '00000000-0000-0000-0000-000000000002';

  it('cifra y descifra secretos CSD con AES-256-GCM ligado al tenantId (AAD) y falla si otro tenant intenta descifrar', () => {
    const secret = 'MiClaveSuperSecretaCSD_2026!';
    const encrypted = encryptCsdSecret(secret, tenantA, masterKeyHex);

    expect(encrypted).not.toContain(secret);
    expect(decryptCsdSecret(encrypted, tenantA, masterKeyHex)).toBe(secret);
    expect(() => decryptCsdSecret(encrypted, tenantB, masterKeyHex)).toThrow(
      'CSD_DESCIFRADO_FALLIDO',
    );
  });

  it('valida formato estricto de RFC mexicano (persona física 13 y moral 12) y código postal (5 dígitos)', () => {
    expect(validarRfcMx('EKU9003173C9')).toBe(true);
    expect(validarRfcMx('GOMJ850101AB1')).toBe(true);
    expect(validarRfcMx('XAXX010101000')).toBe(true);
    expect(validarRfcMx('RFC_MALO')).toBe(false);
    expect(validarRfcMx('123456789012')).toBe(false);

    expect(validarCodigoPostalMx('06600')).toBe(true);
    expect(validarCodigoPostalMx('6600')).toBe(false);
    expect(validarCodigoPostalMx('ABCDE')).toBe(false);
  });

  it('garantiza que ningún secreto CSD aparezca en respuestas sanitizadas ni en logs redactados', () => {
    const rawEmisor = {
      id: 1,
      tenantId: tenantA,
      rfc: 'EKU9003173C9',
      razonSocial: 'ESCUELA KEMPER URGATE',
      regimenFiscal: '601',
      codigoPostal: '42501',
      serie: 'A',
      siguienteFolio: 1,
      serieGlobal: 'G',
      siguienteFolioGlobal: 1,
      periodicidadGlobal: '04',
      plazoAutofacturaModo: 'FIN_MES',
      plazoAutofacturaDias: null,
      claveProdServDefault: '90101501',
      claveUnidadDefault: 'E48',
      objetoImpDefault: '02',
      csdModoCustodia: 'AES_256_GCM_LOCAL',
      csdNoCertificado: '30001000000500003416',
      csdVigenteDesde: new Date('2025-01-01T00:00:00Z'),
      csdVigenteHasta: new Date('2029-01-01T00:00:00Z'),
      csdPacRef: null,
      csdCerCifrado: 'v1:aaa:bbb:ccc',
      csdKeyCifrado: 'v1:ddd:eee:fff',
      csdPasswordCifrado: 'v1:ggg:hhh:iii',
      csdKeyVersion: 'v1',
      activo: true,
    };

    const safe = sanitizeEmisorResponse(rawEmisor);
    const json = JSON.stringify(safe);
    expect(json).not.toContain('csdCerCifrado');
    expect(json).not.toContain('csdKeyCifrado');
    expect(json).not.toContain('csdPasswordCifrado');
    expect(json).not.toContain('v1:ddd:eee:fff');
    expect(safe.csdCargado).toBe(true);

    const syntheticPem = [
      '-----BEGIN ',
      'PRIVATE KEY-----\nSECRET_BODY\n-----END ',
      'PRIVATE KEY-----',
    ].join('');
    const logPayload = redactSensitiveData({
      csdPassword: 'SecretCsdPassword123',
      keyBase64: 'MIIEvgIBADANBg...',
      pemText: syntheticPem,
    }) as Record<string, unknown>;

    expect(logPayload.csdPassword).toBe('[REDACTED]');
    expect(logPayload.keyBase64).toBe('[REDACTED]');
    expect(logPayload.pemText).toBe('[REDACTED_PEM]');
  });
});
