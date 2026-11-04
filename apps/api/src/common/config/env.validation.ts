import { z } from 'zod';

const stripeEnvSchema = z
  .object({
    NODE_ENV: z.string().default('development'),
    STRIPE_SECRET_KEY: z.string().min(1, 'STRIPE_SECRET_KEY es obligatoria'),
    STRIPE_WEBHOOK_SECRET: z.string().min(1, 'STRIPE_WEBHOOK_SECRET es obligatoria'),
    STRIPE_PRICE_ESENCIAL_MENSUAL: z
      .string()
      .min(1, 'STRIPE_PRICE_ESENCIAL_MENSUAL es obligatoria'),
    STRIPE_PRICE_ESENCIAL_ANUAL: z.string().min(1, 'STRIPE_PRICE_ESENCIAL_ANUAL es obligatoria'),
    STRIPE_PRICE_PRO_MENSUAL: z.string().min(1, 'STRIPE_PRICE_PRO_MENSUAL es obligatoria'),
    STRIPE_PRICE_PRO_ANUAL: z.string().min(1, 'STRIPE_PRICE_PRO_ANUAL es obligatoria'),
  })
  .superRefine((env, ctx) => {
    const isProd = env.NODE_ENV === 'production';
    if (!isProd && env.STRIPE_SECRET_KEY.startsWith('sk_live_')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STRIPE_SECRET_KEY'],
        message:
          'CRITICAL: Prohibido usar STRIPE_SECRET_KEY de producción (sk_live_) en entorno de desarrollo/pruebas.',
      });
    }
    if (isProd && env.STRIPE_SECRET_KEY.startsWith('sk_test_')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STRIPE_SECRET_KEY'],
        message:
          'CRITICAL: Prohibido usar STRIPE_SECRET_KEY de prueba (sk_test_) en entorno de producción.',
      });
    }
    if (
      !env.STRIPE_SECRET_KEY.startsWith('sk_test_') &&
      !env.STRIPE_SECRET_KEY.startsWith('sk_live_')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STRIPE_SECRET_KEY'],
        message: 'STRIPE_SECRET_KEY debe iniciar con sk_test_ o sk_live_.',
      });
    }
  });

export type ValidatedStripeEnv = z.infer<typeof stripeEnvSchema>;

export function validateBillingEnv(rawEnv: Record<string, string | undefined>): ValidatedStripeEnv {
  const parsed = stripeEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`CONFIGURACION_STRIPE_INVALIDA: ${details}`);
  }
  return parsed.data;
}
