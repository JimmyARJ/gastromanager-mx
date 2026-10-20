import { BadRequestException } from '@nestjs/common';
import Stripe = require('stripe');
import { BillingService } from './billing.service';
import {
  BillingProvider,
  ProviderSubscriptionSnapshot,
} from './ports/billing-provider.port';
import { STRIPE_API_VERSION } from './providers/stripe-billing.provider';

describe('BillingService & Webhook Idempotente (Paso 2)', () => {
  const webhookSecret = 'whsec_test_secret_for_unit_spec';
  const stripeHelper = new Stripe('sk_test_mock_unit', {
    apiVersion: STRIPE_API_VERSION,
  });

  const tenantId = '11111111-2222-3333-4444-555555555555';
  const customerId = 'cus_restaurante_1';
  const subscriptionId = 'sub_restaurante_1';

  let processedEvents: Set<string>;
  let currentSubRecord: {
    id: string;
    tenantId: string;
    plan: string;
    intervalo: string | null;
    status: string;
    estado: string;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
    periodStart: Date;
    periodEnd: Date;
    cancelAtPeriodEnd: boolean;
    graceUntil: Date | null;
  };
  let providerSnapshot: ProviderSubscriptionSnapshot;
  let auditRecords: Array<{ accion: string; detalles?: Record<string, unknown> }>;
  let billingService: BillingService;

  beforeEach(() => {
    process.env.STRIPE_PRICE_ESENCIAL_MENSUAL = 'price_esencial_mensual';
    process.env.STRIPE_PRICE_ESENCIAL_ANUAL = 'price_esencial_anual';
    process.env.STRIPE_PRICE_PRO_MENSUAL = 'price_pro_mensual';
    process.env.STRIPE_PRICE_PRO_ANUAL = 'price_pro_anual';

    processedEvents = new Set<string>();
    auditRecords = [];
    const now = new Date();
    currentSubRecord = {
      id: 'sub-db-uuid-1',
      tenantId,
      plan: 'PRO',
      intervalo: null,
      status: 'trialing',
      estado: 'TRIALING',
      stripeCustomerId: customerId,
      stripeSubscriptionId: null,
      trialEndsAt: new Date(now.getTime() + 10 * 86400000),
      currentPeriodEnd: null,
      periodStart: now,
      periodEnd: new Date(now.getTime() + 10 * 86400000),
      cancelAtPeriodEnd: false,
      graceUntil: new Date(now.getTime() + 17 * 86400000),
    };

    providerSnapshot = {
      subscriptionId,
      customerId,
      status: 'active',
      priceId: 'price_pro_mensual',
      metadata: { tenantId, plan: 'PRO', intervalo: 'mensual' },
      trialEnd: null,
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 30 * 86400000),
      cancelAtPeriodEnd: false,
    };

    const mockPrisma = {
      stripeEvent: {
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
          processedEvents.has(where.id) ? { id: where.id } : null,
        ),
        create: jest.fn(async ({ data }: { data: { id: string; tipo: string } }) => {
          processedEvents.add(data.id);
          return data;
        }),
      },
      $queryRaw: jest.fn(async () => {
        if (currentSubRecord.stripeCustomerId === customerId) {
          return [{ tenant_id: tenantId }];
        }
        return [];
      }),
      runAsTenant: jest.fn(
        async <T>(_tid: string, fn: (tx: Record<string, unknown>) => Promise<T>): Promise<T> => {
          const tx = {
            subscription: {
              findFirst: jest.fn(async () => currentSubRecord),
              update: jest.fn(async ({ data }: { data: Partial<typeof currentSubRecord> }) => {
                currentSubRecord = { ...currentSubRecord, ...data };
                return currentSubRecord;
              }),
            },
            tenant: {
              update: jest.fn(async () => ({ id: tenantId })),
            },
          };
          return fn(tx);
        },
      ),
    };

    const mockAudit = {
      record: jest.fn(async (_actor: number | null, accion: string) => {
        auditRecords.push({ accion });
      }),
    };

    const mockProvider: BillingProvider = {
      ensureCustomer: jest.fn(async () => ({ customerId })),
      createCheckoutSession: jest.fn(async () => ({
        url: 'https://checkout.stripe.com/c/pay/cs_test_1',
        sessionId: 'cs_test_1',
      })),
      createPortalSession: jest.fn(async () => ({
        url: 'https://billing.stripe.com/p/session/test_1',
      })),
      constructWebhookEvent: (rawBody: Buffer, signature: string) => {
        try {
          const ev = stripeHelper.webhooks.constructEvent(rawBody, signature, webhookSecret);
          const rawObj: object = ev.data.object;
          const obj: Record<string, unknown> = { ...rawObj };
          return {
            id: ev.id,
            type: ev.type,
            data: {
              customerId: typeof obj.customer === 'string' ? obj.customer : customerId,
              subscriptionId:
                typeof obj.subscription === 'string'
                  ? obj.subscription
                  : typeof obj.id === 'string'
                    ? obj.id
                    : subscriptionId,
              clientReferenceId:
                typeof obj.client_reference_id === 'string' ? obj.client_reference_id : null,
              metadata: (obj.metadata as Record<string, string | undefined>) ?? {},
            },
          };
        } catch {
          throw new BadRequestException({
            codigo: 'FIRMA_WEBHOOK_INVALIDA',
            mensaje: 'Firma inválida',
          });
        }
      },
      retrieveSubscription: jest.fn(async () => providerSnapshot),
    };

    billingService = new BillingService(
      mockPrisma as never,
      mockAudit as never,
      mockProvider,
    );
  });

  function signPayload(payloadObj: Record<string, unknown>) {
    const payloadStr = JSON.stringify(payloadObj);
    const signature = stripeHelper.webhooks.generateTestHeaderString({
      payload: payloadStr,
      secret: webhookSecret,
    });
    return { rawBody: Buffer.from(payloadStr, 'utf8'), signature };
  }

  it('1. Rechaza con 400 FIRMA_WEBHOOK_INVALIDA cuando la firma es inválida', async () => {
    const rawBody = Buffer.from(JSON.stringify({ id: 'evt_bad', type: 'invoice.paid' }), 'utf8');
    await expect(
      billingService.handleWebhook(rawBody, 't=123,v1=firma_falsa'),
    ).rejects.toThrow(BadRequestException);
  });

  it('2. Procesa evento válido e ignora duplicados de forma idempotente (200 duplicate: true)', async () => {
    const { rawBody, signature } = signPayload({
      id: 'evt_checkout_1',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_1',
          customer: customerId,
          subscription: subscriptionId,
          client_reference_id: tenantId,
          metadata: { tenantId, plan: 'PRO', intervalo: 'mensual' },
        },
      },
    });

    const first = await billingService.handleWebhook(rawBody, signature);
    expect(first.duplicate).toBe(false);
    expect(first.estado).toBe('ACTIVE');
    expect(currentSubRecord.estado).toBe('ACTIVE');

    const second = await billingService.handleWebhook(rawBody, signature);
    expect(second.duplicate).toBe(true);
    expect(auditRecords).toHaveLength(1);
  });

  it('3. Maneja eventos fuera de orden sincronizando siempre el estado actual desde retrieveSubscription', async () => {
    // Aunque llegue un evento viejo customer.subscription.created, el estado actual en Stripe ya es past_due
    providerSnapshot.status = 'past_due';

    const { rawBody, signature } = signPayload({
      id: 'evt_out_of_order_1',
      object: 'event',
      type: 'customer.subscription.created',
      data: {
        object: {
          id: subscriptionId,
          customer: customerId,
          status: 'trialing',
          metadata: { tenantId },
        },
      },
    });

    const res = await billingService.handleWebhook(rawBody, signature);
    expect(res.estado).toBe('PAST_DUE');
    expect(currentSubRecord.estado).toBe('PAST_DUE');
    expect(currentSubRecord.graceUntil).toBeInstanceOf(Date);
  });

  it('4. Rechaza cuando el metadata.tenantId no coincide con el tenant del customer en BD', async () => {
    providerSnapshot.metadata = { tenantId: '99999999-9999-9999-9999-999999999999' };

    const { rawBody, signature } = signPayload({
      id: 'evt_wrong_tenant',
      object: 'event',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: subscriptionId,
          customer: customerId,
          metadata: { tenantId: '99999999-9999-9999-9999-999999999999' },
        },
      },
    });

    await expect(billingService.handleWebhook(rawBody, signature)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('5. Transiciona TRIALING -> ACTIVE -> PAST_DUE -> ACTIVE y soporta cancelAtPeriodEnd', async () => {
    // 1) TRIALING -> ACTIVE
    providerSnapshot.status = 'active';
    const ev1 = signPayload({
      id: 'evt_t1',
      object: 'event',
      type: 'customer.subscription.updated',
      data: { object: { id: subscriptionId, customer: customerId, metadata: { tenantId } } },
    });
    await billingService.handleWebhook(ev1.rawBody, ev1.signature);
    expect(currentSubRecord.estado).toBe('ACTIVE');

    // 2) ACTIVE -> PAST_DUE
    providerSnapshot.status = 'past_due';
    const ev2 = signPayload({
      id: 'evt_t2',
      object: 'event',
      type: 'invoice.payment_failed',
      data: { object: { id: 'in_1', customer: customerId, subscription: subscriptionId } },
    });
    await billingService.handleWebhook(ev2.rawBody, ev2.signature);
    expect(currentSubRecord.estado).toBe('PAST_DUE');

    // 3) PAST_DUE -> ACTIVE con cancelAtPeriodEnd = true
    providerSnapshot.status = 'active';
    providerSnapshot.cancelAtPeriodEnd = true;
    const ev3 = signPayload({
      id: 'evt_t3',
      object: 'event',
      type: 'invoice.paid',
      data: { object: { id: 'in_1', customer: customerId, subscription: subscriptionId } },
    });
    await billingService.handleWebhook(ev3.rawBody, ev3.signature);
    expect(currentSubRecord.estado).toBe('ACTIVE');
    expect(currentSubRecord.cancelAtPeriodEnd).toBe(true);
  });
});
