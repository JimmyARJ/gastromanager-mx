import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const CP_REGEX = /^\d{5}$/;

export function validarRfcMx(rfc: string): boolean {
  return RFC_REGEX.test(rfc.trim().toUpperCase());
}

export function validarCodigoPostalMx(cp: string): boolean {
  return CP_REGEX.test(cp.trim());
}

function deriveKeyBuffer(masterKeyHex: string): Buffer {
  const clean = masterKeyHex.trim();
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    return Buffer.from(clean, 'hex');
  }
  if (clean.length < 32) {
    throw new Error('FISCAL_CSD_MASTER_KEY_INVALIDA');
  }
  return createHash('sha256').update(clean, 'utf8').digest();
}

export function encryptCsdSecret(
  plaintext: string,
  tenantId: string,
  masterKeyHex: string,
  keyVersion = 'v1',
): string {
  const key = deriveKeyBuffer(masterKeyHex);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(tenantId, 'utf8'));

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${keyVersion}:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptCsdSecret(encoded: string, tenantId: string, masterKeyHex: string): string {
  const parts = encoded.split(':');
  if (parts.length !== 4) {
    throw new Error('CSD_DESCIFRADO_FALLIDO');
  }

  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = deriveKeyBuffer(masterKeyHex);
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAAD(Buffer.from(tenantId, 'utf8'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    throw new Error('CSD_DESCIFRADO_FALLIDO');
  }
}

export interface EmisorRawRecord {
  id: number;
  tenantId: string;
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  codigoPostal: string;
  serie: string;
  siguienteFolio: number;
  serieGlobal: string;
  siguienteFolioGlobal: number;
  periodicidadGlobal: string;
  plazoAutofacturaModo: string;
  plazoAutofacturaDias: number | null;
  claveProdServDefault: string;
  claveUnidadDefault: string;
  objetoImpDefault: string;
  csdModoCustodia: string;
  csdNoCertificado: string | null;
  csdVigenteDesde: Date | null;
  csdVigenteHasta: Date | null;
  csdPacRef: string | null;
  csdCerCifrado?: string | null;
  csdKeyCifrado?: string | null;
  csdPasswordCifrado?: string | null;
  csdKeyVersion?: string | null;
  activo: boolean;
}

export interface EmisorSafeView {
  id: number;
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  codigoPostal: string;
  serie: string;
  siguienteFolio: number;
  serieGlobal: string;
  siguienteFolioGlobal: number;
  periodicidadGlobal: string;
  plazoAutofacturaModo: string;
  plazoAutofacturaDias: number | null;
  claveProdServDefault: string;
  claveUnidadDefault: string;
  objetoImpDefault: string;
  csdModoCustodia: string;
  csdCargado: boolean;
  csdNoCertificado: string | null;
  csdVigenteDesde: Date | null;
  csdVigenteHasta: Date | null;
  activo: boolean;
}

export function sanitizeEmisorResponse(emisor: EmisorRawRecord): EmisorSafeView {
  return {
    id: emisor.id,
    rfc: emisor.rfc,
    razonSocial: emisor.razonSocial,
    regimenFiscal: emisor.regimenFiscal,
    codigoPostal: emisor.codigoPostal,
    serie: emisor.serie,
    siguienteFolio: emisor.siguienteFolio,
    serieGlobal: emisor.serieGlobal,
    siguienteFolioGlobal: emisor.siguienteFolioGlobal,
    periodicidadGlobal: emisor.periodicidadGlobal,
    plazoAutofacturaModo: emisor.plazoAutofacturaModo,
    plazoAutofacturaDias: emisor.plazoAutofacturaDias,
    claveProdServDefault: emisor.claveProdServDefault,
    claveUnidadDefault: emisor.claveUnidadDefault,
    objetoImpDefault: emisor.objetoImpDefault,
    csdModoCustodia: emisor.csdModoCustodia,
    csdCargado:
      emisor.csdModoCustodia === 'PAC_DELEGADO' || emisor.csdModoCustodia === 'AES_256_GCM_LOCAL',
    csdNoCertificado: emisor.csdNoCertificado,
    csdVigenteDesde: emisor.csdVigenteDesde,
    csdVigenteHasta: emisor.csdVigenteHasta,
    activo: emisor.activo,
  };
}
