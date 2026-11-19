import {
  SlidingWindowRateLimiter,
  isWithinAutofacturaDeadline,
  signAutofacturaToken,
  signDownloadToken,
  verifyAutofacturaToken,
  verifyDownloadToken,
} from './autofactura-token';

describe('Autofactura Pública: Tokens HMAC, Plazos y Rate Limit (Paso 4)', () => {
  const secret = 'test-hmac-secret-sprint-4-cfdi-autofactura-0123456789abcdef';
  const tenantId = '00000000-0000-0000-0000-000000000010';

  it('firma y verifica token HMAC de QR y rechaza cualquier token alterado', () => {
    const token = signAutofacturaToken({ tenantId, ordenId: 42n }, secret);
    const verified = verifyAutofacturaToken(token, secret);
    expect(verified).toEqual({ tenantId, ordenId: 42n });

    // Alteración de firma o payload
    const [body, sig] = token.split('.');
    const tamperedSig = `${body}.${sig.slice(0, -2)}AA`;
    expect(verifyAutofacturaToken(tamperedSig, secret)).toBeNull();
    expect(verifyAutofacturaToken('token-malformado', secret)).toBeNull();
  });

  it('valida token temporal de descarga de XML/PDF y rechaza expirados', () => {
    const now = Date.parse('2026-11-19T10:00:00Z');
    const dlToken = signDownloadToken({ tenantId, cfdiId: 'cfdi-1', ttlSeconds: 60 }, secret, now);

    expect(verifyDownloadToken(dlToken, secret, now + 30_000)).toEqual({
      tenantId,
      cfdiId: 'cfdi-1',
    });
    expect(verifyDownloadToken(dlToken, secret, now + 61_000)).toBeNull();
  });

  it('evalúa plazo FIN_MES y DIAS_NATURALES correctamente', () => {
    const venta = new Date('2026-11-15T18:00:00Z');
    expect(
      isWithinAutofacturaDeadline(venta, 'FIN_MES', null, new Date('2026-11-30T23:00:00Z')),
    ).toBe(true);
    expect(
      isWithinAutofacturaDeadline(venta, 'FIN_MES', null, new Date('2026-12-01T00:01:00Z')),
    ).toBe(false);
    expect(
      isWithinAutofacturaDeadline(venta, 'DIAS_NATURALES', 5, new Date('2026-11-20T17:00:00Z')),
    ).toBe(true);
    expect(
      isWithinAutofacturaDeadline(venta, 'DIAS_NATURALES', 5, new Date('2026-11-21T00:00:00Z')),
    ).toBe(false);
  });

  it('aplica rate limit por IP y por token dentro de la ventana deslizante', () => {
    const limiter = new SlidingWindowRateLimiter();
    const t0 = 1_000_000;
    expect(limiter.consume('ip:1.2.3.4', 2, 60_000, t0)).toBe(true);
    expect(limiter.consume('ip:1.2.3.4', 2, 60_000, t0 + 1000)).toBe(true);
    expect(limiter.consume('ip:1.2.3.4', 2, 60_000, t0 + 2000)).toBe(false);
    // Pasada la ventana vuelve a permitir
    expect(limiter.consume('ip:1.2.3.4', 2, 60_000, t0 + 61_000)).toBe(true);
  });
});
