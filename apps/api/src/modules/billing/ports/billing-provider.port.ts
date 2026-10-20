import { BillingInterval, PlanId } from '@gastromanager/shared-types';

export const BILLING_PROVIDER = Symbol('BILLING_PROVIDER');

export interface ProviderSubscriptionSnapshot {
  subscriptionId: string;
  customerId: string;
  status: string;
  priceId: string | null;
  metadata: Record<string, string | undefined>;
  trialEnd: Date | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
}

export interface BillingWebhookEventData {
  customerId: string | null;
  subscriptionId: string | null;
  clientReferenceId: string | null;
  metadata: Record<string, string | undefined>;
}

export interface BillingWebhookEvent {
  id: string;
  type: string;
  data: BillingWebhookEventData;
}

export interface BillingProvider {
  ensureCustomer(params: {
    tenantId: string;
    nombre: string;
    slug: string;
    existingCustomerId?: string | null;
  }): Promise<{ customerId: string }>;

  createCheckoutSession(params: {
    customerId: string;
    tenantId: string;
    plan: PlanId;
    intervalo: BillingInterval;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
    trialEndUnix?: number;
  }): Promise<{ url: string; sessionId: string }>;

  createPortalSession(params: {
    customerId: string;
    returnUrl: string;
  }): Promise<{ url: string }>;

  constructWebhookEvent(rawBody: Buffer, signature: string): BillingWebhookEvent;

  retrieveSubscription(subscriptionId: string): Promise<ProviderSubscriptionSnapshot>;
}
