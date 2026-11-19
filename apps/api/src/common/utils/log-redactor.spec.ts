import { redactSensitiveData, redactSensitiveString } from './log-redactor';

describe('Control Técnico: Redactor de PII, Credenciales y Secretos en Logs (log-redactor)', () => {
  it('enmascara JWTs, tokens de agente de impresión y llaves de Stripe en cadenas de texto', () => {
    const rawJwt =
      'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOjEsInRlbmFudElkIjoidC0xIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const rawAgent = 'Token de agente gmpa_9876543210abcdef1234567890 en cabecera';
    const rawStripe = 'Error con llave sk_live_51Nabc1234567890XYZ y whsec_abc123def456ghi789';

    expect(redactSensitiveString(rawJwt)).toBe('Bearer eyJ...[REDACTED_JWT]');
    expect(redactSensitiveString(rawAgent)).toBe('Token de agente gmpa_[REDACTED] en cabecera');
    expect(redactSensitiveString(rawStripe)).toBe(
      'Error con llave sk_live_[REDACTED] y whsec_[REDACTED]',
    );
  });

  it('enmascara números de tarjeta (PAN 13-19 dígitos) y RFC mexicanos en cadenas de texto', () => {
    const conTarjeta = 'Intento de cobro a tarjeta 4111-1111-1111-1234 rechazado';
    const conRfcFisica = 'Receptor fiscal GOMJ850101AB1 registrado en CFDI';
    const conRfcMoral = 'Emisor EKU9003173C9 validado';

    expect(redactSensitiveString(conTarjeta)).toBe(
      'Intento de cobro a tarjeta [REDACTED_PAN] rechazado',
    );
    expect(redactSensitiveString(conRfcFisica)).toBe(
      'Receptor fiscal GOMJ******AB1 registrado en CFDI',
    );
    expect(redactSensitiveString(conRfcMoral)).toBe('Emisor EKU******3C9 validado');
  });

  it('enmascara recursivamente campos sensibles (pin, password, token, authorization, cookie) en objetos y arreglos', () => {
    const payload = {
      tenantId: '00000000-0000-0000-0000-000000000001',
      requestId: 'req-123',
      pin: '1234',
      pinAcceso: '9876',
      password: 'SuperSecretPassword!',
      accessToken: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjF9.sig123',
      nested: {
        authorization: 'Bearer secret',
        cookie: 'access_token=abc; refresh_token=xyz',
        mensaje: 'Fallo al validar RFC GOMJ850101AB1 con token gmpa_1234567890abcdef',
      },
      items: ['texto normal', 'jwt: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjJ9.sig456'],
      count: 42,
      active: true,
      empty: null,
    };

    const redacted = redactSensitiveData(payload);

    expect(redacted).toEqual({
      tenantId: '00000000-0000-0000-0000-000000000001',
      requestId: 'req-123',
      pin: '[REDACTED]',
      pinAcceso: '[REDACTED]',
      password: '[REDACTED]',
      accessToken: '[REDACTED]',
      nested: {
        authorization: '[REDACTED]',
        cookie: '[REDACTED]',
        mensaje: 'Fallo al validar RFC GOMJ******AB1 con token gmpa_[REDACTED]',
      },
      items: ['texto normal', 'jwt: eyJ...[REDACTED_JWT]'],
      count: 42,
      active: true,
      empty: null,
    });
  });
});
