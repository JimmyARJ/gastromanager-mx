import { validateBillingEnv } from './env.validation';

describe('validateBillingEnv (validación de claves de Stripe por entorno)', () => {
  const validDevEnv = {
    NODE_ENV: 'development',
    STRIPE_SECRET_KEY: 'sk_test_123456',
    STRIPE_WEBHOOK_SECRET: 'whsec_123456',
    STRIPE_PRICE_ESENCIAL_MENSUAL: 'price_es_m',
    STRIPE_PRICE_ESENCIAL_ANUAL: 'price_es_a',
    STRIPE_PRICE_PRO_MENSUAL: 'price_pro_m',
    STRIPE_PRICE_PRO_ANUAL: 'price_pro_a',
  };

  it('Permite arrancar en desarrollo con clave sk_test_', () => {
    expect(() => validateBillingEnv(validDevEnv)).not.toThrow();
  });

  it('Impide arrancar en desarrollo si detecta una clave sk_live_', () => {
    expect(() =>
      validateBillingEnv({
        ...validDevEnv,
        STRIPE_SECRET_KEY: 'sk_live_peligro',
      }),
    ).toThrow(/Prohibido usar STRIPE_SECRET_KEY de producción/);
  });

  it('Impide arrancar en producción si detecta una clave sk_test_', () => {
    expect(() =>
      validateBillingEnv({
        ...validDevEnv,
        NODE_ENV: 'production',
        STRIPE_SECRET_KEY: 'sk_test_no_apto_prod',
      }),
    ).toThrow(/Prohibido usar STRIPE_SECRET_KEY de prueba/);
  });
});
