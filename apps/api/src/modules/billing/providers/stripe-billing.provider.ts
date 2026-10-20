import { Injectable, BadRequestException } from '@nestjs/common';
import Stripe = require('stripe');
import { BillingInterval, PlanId } from '@gastromanager/shared-types';
import {
  BillingProvider,
  BillingWebhookEvent,
  ProviderSubscriptionSnapshot,
} from '../ports/billing-provider.port';
import { validateBillingEnv, ValidatedStripeEnv } from '../../../common/config/env.validation';

export const STRIPE_API_VERSION: Stripe.LatestApiVersion = '2026-09-30.endive';

function extractId(
  ref: string | { id: string } | null | undefined,
): string | null {
  if (!ref) return null;
  return typeof ref === 'string' ? ref : ref.id;
}

@Injectable()
export class StripeBillingProvider implements BillingProvider {
  private readonly stripe: Stripe;
  private readonly env: ValidatedStripeEnv;

  constructor() {
    this.env = validateBillingEnv(process.env);
    this.stripe = new Stripe(this.env.STRIPE_SECRET_KEY, {
      apiVersion: STRIPE_API_VERSION,
      typescript: true,
    });
  }

  async ensureCustomer(params: {
    tenantId: string;
    nombre: string;
    slug: string;
    existingCustomerId?: string | null;
  }): Promise<{ customerId: string }> {
    if (params.existingCustomerId) {
      return { customerId: params.existingCustomerId };
    }

    const customer = await this.stripe.customers.create({
      name: params.nombre,
      metadata: {
        tenantId: params.tenantId,
        slug: params.slug,
      },
    });

    return { customerId: customer.id };
  }

  async createCheckoutSession(params: {
    customerId: string;
    tenantId: string;
    plan: PlanId;
    intervalo: BillingInterval;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
    trialEndUnix?: number;
  }): Promise<{ url: string; sessionId: string }> {
    const metadata: Record<string, string> = {
      tenantId: params.tenantId,
      plan: params.plan,
      intervalo: params.intervalo,
    };

    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: params.customerId,
      client_reference_id: params.tenantId,
      metadata,
      line_items: [
        {
          price: params.priceId,
          quantity: 1,
        },
      ],
      subscription_data: {
        metadata,
        ...(params.trialEndUnix ? { trial_end: params.trialEndUnix } : {}),
      },
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
    });

    if (!session.url) {
      throw new BadRequestException({
        codigo: 'CHECKOUT_URL_NO_DISPONIBLE',
        mensaje: 'No fue posible generar la sesión de pago en Stripe.',
      });
    }

    return {
      url: session.url,
      sessionId: session.id,
    };
  }

  async createPortalSession(params: {
    customerId: string;
    returnUrl: string;
  }): Promise<{ url: string }> {
    const portal = await this.stripe.billingPortal.sessions.create({
      customer: params.customerId,
      return_url: params.returnUrl,
    });

    return { url: portal.url };
  }

  constructWebhookEvent(rawBody: Buffer, signature: string): BillingWebhookEvent {
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.env.STRIPE_WEBHOOK_SECRET,
      );
    } catch {
      throw new BadRequestException({
        codigo: 'FIRMA_WEBHOOK_INVALIDA',
        mensaje: 'La firma del webhook de Stripe no es válida.',
      });
    }

    let customerId: string | null = null;
    let subscriptionId: string | null = null;
    let clientReferenceId: string | null = null;
    let metadata: Record<string, string | undefined> = {};

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      customerId = extractId(session.customer);
      subscriptionId = extractId(session.subscription);
      clientReferenceId = session.client_reference_id;
      metadata = session.metadata ?? {};
    } else if (
      event.type === 'customer.subscription.created' ||
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.deleted' ||
      event.type === 'customer.subscription.trial_will_end'
    ) {
      const sub = event.data.object as Stripe.Subscription;
      customerId = extractId(sub.customer);
      subscriptionId = sub.id;
      metadata = sub.metadata ?? {};
    } else if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as Stripe.Invoice;
      customerId = extractId(invoice.customer);
      const subDetails = invoice.parent?.subscription_details;
      subscriptionId = extractId(subDetails?.subscription);
      metadata = subDetails?.metadata ?? invoice.metadata ?? {};
    }

    return {
      id: event.id,
      type: event.type,
      data: {
        customerId,
        subscriptionId,
        clientReferenceId,
        metadata,
      },
    };
  }

  async retrieveSubscription(subscriptionId: string): Promise<ProviderSubscriptionSnapshot> {
    const sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    const firstItem = sub.items.data[0];
    const customerId = extractId(sub.customer) ?? '';

    return {
      subscriptionId: sub.id,
      customerId,
      status: sub.status,
      priceId: firstItem?.price?.id ?? null,
      metadata: sub.metadata ?? {},
      trialEnd: sub.trial_end ? new Date(sub.trial_end * 1000) : null,
      currentPeriodStart: firstItem?.current_period_start
        ? new Date(firstItem.current_period_start * 1000)
        : null,
      currentPeriodEnd: firstItem?.current_period_end
        ? new Date(firstItem.current_period_end * 1000)
        : null,
      cancelAtPeriodEnd: sub.cancel_at_period_end,
    };
  }
}
