import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  estadoEfectivo,
  PLAN_CATALOG,
  EffectiveSubscriptionResult,
  PlanDefinition,
  PlanId,
  BillingInterval,
  TenantSubscriptionState,
  resolvePlanDefinition,
  GRACE_DAYS,
  MS_PER_DAY,
} from './domain/estado-efectivo';
import {
  BILLING_PROVIDER,
  BillingProvider,
  ProviderSubscriptionSnapshot,
} from './ports/billing-provider.port';
import { CreateCheckoutDto } from './dto/create-checkout.dto';

export interface BillingStatusResponse extends EffectiveSubscriptionResult {
  estado: TenantSubscriptionState;
  intervalo: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  uso: {
    usuariosActivos: number;
    mesasActivas: number;
  };
  catalogoPlanes: PlanDefinition[];
}

export interface OnboardingStatusResponse {
  menuConfigurado: boolean;
  mesasConfiguradas: boolean;
  personalConfigurado: boolean;
  primerTurnoAbierto: boolean;
  primerCobroRegistrado: boolean;
  conteos: {
    categorias: number;
    productos: number;
    mesas: number;
    personal: number;
    turnos: number;
    pagos: number;
  };
  completadoPct: number;
}

const SUPPORTED_WEBHOOK_EVENTS = new Set<string>([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
  'customer.subscription.trial_will_end',
]);

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(BILLING_PROVIDER) private readonly billingProvider: BillingProvider,
  ) {}

  async getStatus(ahora: Date = new Date()): Promise<BillingStatusResponse> {
    return this.prisma.withTenant(async (tx) => {
      const [subscription, tenant, usuariosActivos, mesasActivas] = await Promise.all([
        tx.subscription.findFirst({
          orderBy: { createdAt: 'desc' },
        }),
        tx.tenant.findFirst(),
        tx.personal.count({
          where: { activo: true, deletedAt: null },
        }),
        tx.mesa.count({
          where: { deletedAt: null },
        }),
      ]);

      if (!tenant && !subscription) {
        throw new NotFoundException('TENANT_NO_ENCONTRADO');
      }

      const trialEndsAt = subscription?.trialEndsAt ?? tenant?.trialEndsAt ?? null;
      const computed = estadoEfectivo(
        {
          estado: subscription?.estado ?? 'TRIALING',
          status: subscription?.status ?? 'trialing',
          plan: subscription?.plan ?? tenant?.plan ?? 'PRO',
          intervalo: subscription?.intervalo ?? null,
          trialEndsAt,
          currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
          periodEnd: subscription?.periodEnd ?? null,
          cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd ?? false,
          graceUntil: subscription?.graceUntil ?? null,
        },
        ahora,
      );

      return {
        ...computed,
        estado: computed.estadoEfectivo,
        intervalo: subscription?.intervalo ?? null,
        stripeCustomerId: subscription?.stripeCustomerId ?? null,
        stripeSubscriptionId: subscription?.stripeSubscriptionId ?? null,
        uso: {
          usuariosActivos,
          mesasActivas,
        },
        catalogoPlanes: Object.values(PLAN_CATALOG),
      };
    });
  }

  async getOnboardingStatus(): Promise<OnboardingStatusResponse> {
    return this.prisma.withTenant(async (tx) => {
      const [categorias, productos, mesas, personal, turnos, pagos] = await Promise.all([
        tx.categoria.count({ where: { deletedAt: null } }),
        tx.producto.count({ where: { deletedAt: null } }),
        tx.mesa.count({ where: { deletedAt: null } }),
        tx.personal.count({ where: { activo: true, deletedAt: null } }),
        tx.turno.count(),
        tx.pago.count(),
      ]);

      const menuConfigurado = categorias >= 1 && productos >= 1;
      const mesasConfiguradas = mesas >= 1;
      const personalConfigurado = personal >= 2;
      const primerTurnoAbierto = turnos >= 1;
      const primerCobroRegistrado = pagos >= 1;

      const flags = [
        menuConfigurado,
        mesasConfiguradas,
        personalConfigurado,
        primerTurnoAbierto,
        primerCobroRegistrado,
      ];
      const completados = flags.filter(Boolean).length;
      const completadoPct = Math.round((completados / flags.length) * 100);

      return {
        menuConfigurado,
        mesasConfiguradas,
        personalConfigurado,
        primerTurnoAbierto,
        primerCobroRegistrado,
        conteos: {
          categorias,
          productos,
          mesas,
          personal,
          turnos,
          pagos,
        },
        completadoPct,
      };
    });
  }

  private resolvePriceId(plan: PlanId, intervalo: BillingInterval): string {
    const planDef = PLAN_CATALOG[plan];
    if (!planDef.autoservicio || !planDef.priceEnvKeys) {
      throw new BadRequestException({
        codigo: 'PLAN_REQUIERE_VENTAS',
        mensaje: 'El plan Enterprise no admite autoservicio; contacta a ventas.',
      });
    }
    const envKey = planDef.priceEnvKeys[intervalo];
    const priceId = process.env[envKey];
    if (!priceId) {
      throw new BadRequestException({
        codigo: 'PRICE_ID_NO_CONFIGURADO',
        mensaje: `El identificador de precio (${envKey}) no está configurado.`,
      });
    }
    return priceId;
  }

  private inferPlanFromSnapshot(snapshot: ProviderSubscriptionSnapshot): {
    plan: PlanId;
    intervalo: BillingInterval;
  } {
    const priceId = snapshot.priceId;
    if (priceId) {
      if (priceId === process.env.STRIPE_PRICE_ESENCIAL_MENSUAL) {
        return { plan: 'ESENCIAL', intervalo: 'mensual' };
      }
      if (priceId === process.env.STRIPE_PRICE_ESENCIAL_ANUAL) {
        return { plan: 'ESENCIAL', intervalo: 'anual' };
      }
      if (priceId === process.env.STRIPE_PRICE_PRO_MENSUAL) {
        return { plan: 'PRO', intervalo: 'mensual' };
      }
      if (priceId === process.env.STRIPE_PRICE_PRO_ANUAL) {
        return { plan: 'PRO', intervalo: 'anual' };
      }
    }

    const metaPlan = resolvePlanDefinition(snapshot.metadata.plan).id;
    const metaIntervalo: BillingInterval =
      snapshot.metadata.intervalo === 'anual' ? 'anual' : 'mensual';
    return { plan: metaPlan, intervalo: metaIntervalo };
  }

  private mapProviderStatus(
    status: string,
  ): TenantSubscriptionState {
    switch (status) {
      case 'trialing':
        return 'TRIALING';
      case 'active':
        return 'ACTIVE';
      case 'past_due':
      case 'unpaid':
      case 'incomplete':
        return 'PAST_DUE';
      case 'paused':
        return 'SUSPENDED';
      case 'canceled':
      case 'incomplete_expired':
      default:
        return 'CANCELED';
    }
  }

  async createCheckoutSession(dto: CreateCheckoutDto, personalId: number) {
    if (dto.plan === 'ENTERPRISE') {
      throw new BadRequestException({
        codigo: 'PLAN_REQUIERE_VENTAS',
        mensaje: 'El plan Enterprise requiere contactar a ventas.',
      });
    }

    const priceId = this.resolvePriceId(dto.plan, dto.intervalo);
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

    const contextData = await this.prisma.withTenant(async (tx) => {
      const tenant = await tx.tenant.findFirst();
      if (!tenant) {
        throw new NotFoundException('TENANT_NO_ENCONTRADO');
      }
      let subscription = await tx.subscription.findFirst({
        orderBy: { createdAt: 'desc' },
      });

      const { customerId } = await this.billingProvider.ensureCustomer({
        tenantId: tenant.id,
        nombre: tenant.nombre,
        slug: tenant.slug,
        existingCustomerId: subscription?.stripeCustomerId ?? null,
      });

      if (!subscription) {
        const now = new Date();
        const trialEndsAt = tenant.trialEndsAt ?? new Date(now.getTime() + 14 * MS_PER_DAY);
        subscription = await tx.subscription.create({
          data: {
            tenantId: tenant.id,
            plan: dto.plan,
            status: 'trialing',
            estado: 'TRIALING',
            stripeCustomerId: customerId,
            trialEndsAt,
            graceUntil: new Date(trialEndsAt.getTime() + GRACE_DAYS * MS_PER_DAY),
          },
        });
      } else if (subscription.stripeCustomerId !== customerId) {
        subscription = await tx.subscription.update({
          where: { id: subscription.id },
          data: { stripeCustomerId: customerId },
        });
      }

      return { tenant, subscription, customerId };
    });

    const trialEndsAt =
      contextData.subscription.trialEndsAt ?? contextData.tenant.trialEndsAt ?? null;
    let trialEndUnix: number | undefined;
    if (
      contextData.subscription.estado === 'TRIALING' &&
      trialEndsAt &&
      trialEndsAt.getTime() - Date.now() > FORTY_EIGHT_HOURS_MS
    ) {
      trialEndUnix = Math.floor(trialEndsAt.getTime() / 1000);
    }

    const session = await this.billingProvider.createCheckoutSession({
      customerId: contextData.customerId,
      tenantId: contextData.tenant.id,
      plan: dto.plan,
      intervalo: dto.intervalo,
      priceId,
      successUrl: `${frontendUrl}/configuracion?tab=billing&billing=success`,
      cancelUrl: `${frontendUrl}/configuracion?tab=billing&billing=canceled`,
      trialEndUnix,
    });

    await this.audit.record(
      personalId,
      'BILLING_CHECKOUT_CREATED',
      'subscriptions',
      contextData.subscription.id,
      null,
      {
        plan: dto.plan,
        intervalo: dto.intervalo,
        sessionId: session.sessionId,
      },
      contextData.tenant.id,
    );

    return session;
  }

  async createPortalSession(personalId: number) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

    const { tenantId, subscriptionId, customerId } = await this.prisma.withTenant(async (tx) => {
      const subscription = await tx.subscription.findFirst({
        orderBy: { createdAt: 'desc' },
      });
      if (!subscription?.stripeCustomerId) {
        throw new BadRequestException({
          codigo: 'SIN_CLIENTE_STRIPE',
          mensaje: 'El restaurante aún no tiene una suscripción activa en Stripe.',
        });
      }
      return {
        tenantId: subscription.tenantId,
        subscriptionId: subscription.id,
        customerId: subscription.stripeCustomerId,
      };
    });

    const portal = await this.billingProvider.createPortalSession({
      customerId,
      returnUrl: `${frontendUrl}/configuracion?tab=billing`,
    });

    await this.audit.record(
      personalId,
      'BILLING_PORTAL_OPENED',
      'subscriptions',
      subscriptionId,
      null,
      { action: 'customer_portal' },
      tenantId,
    );

    return portal;
  }

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    if (!rawBody || !signature) {
      throw new BadRequestException({
        codigo: 'FIRMA_WEBHOOK_INVALIDA',
        mensaje: 'Falta la cabecera Stripe-Signature o el cuerpo crudo de la petición.',
      });
    }

    const event = this.billingProvider.constructWebhookEvent(rawBody, signature);

    const alreadyProcessed = await this.prisma.stripeEvent.findUnique({
      where: { id: event.id },
    });
    if (alreadyProcessed) {
      return { received: true, duplicate: true };
    }

    if (!SUPPORTED_WEBHOOK_EVENTS.has(event.type)) {
      await this.recordStripeEventIdempotent(event.id, event.type);
      return { received: true, ignored: true };
    }

    const customerId = event.data.customerId;
    const subscriptionId = event.data.subscriptionId;
    if (!customerId || !subscriptionId) {
      throw new BadRequestException({
        codigo: 'EVENTO_STRIPE_INCOMPLETO',
        mensaje: 'El evento de Stripe no contiene customerId o subscriptionId.',
      });
    }

    // Siempre sincronizamos consultando la suscripcion actual en el proveedor (maneja eventos fuera de orden)
    const snapshot = await this.billingProvider.retrieveSubscription(subscriptionId);

    const rows = await this.prisma.$queryRaw<Array<{ tenant_id: string }>>`
      SELECT tenant_id FROM app_find_tenant_by_stripe_customer(${customerId})
    `;

    const resolvedTenantId = rows[0]?.tenant_id ?? null;
    const expectedTenantId =
      snapshot.metadata.tenantId ??
      event.data.metadata.tenantId ??
      event.data.clientReferenceId ??
      null;

    if (!resolvedTenantId || (expectedTenantId && resolvedTenantId !== expectedTenantId)) {
      throw new BadRequestException({
        codigo: 'TENANT_WEBHOOK_INVALIDO',
        mensaje: 'No fue posible verificar la correspondencia del restaurante para este webhook.',
      });
    }

    const nuevoEstado = this.mapProviderStatus(snapshot.status);
    const { plan, intervalo } = this.inferPlanFromSnapshot(snapshot);
    const planDef = resolvePlanDefinition(plan);

    const syncResult = await this.prisma.runAsTenant(resolvedTenantId, async (tx) => {
      const currentSub = await tx.subscription.findFirst({
        orderBy: { createdAt: 'desc' },
      });

      const estadoPrevio = currentSub?.estado ?? 'TRIALING';
      const now = new Date();
      const graceUntil =
        nuevoEstado === 'PAST_DUE'
          ? new Date(now.getTime() + GRACE_DAYS * MS_PER_DAY)
          : currentSub?.graceUntil ?? null;

      const updatedSub = currentSub
        ? await tx.subscription.update({
            where: { id: currentSub.id },
            data: {
              plan,
              intervalo,
              status: snapshot.status,
              estado: nuevoEstado,
              stripeCustomerId: customerId,
              stripeSubscriptionId: snapshot.subscriptionId,
              trialEndsAt: snapshot.trialEnd ?? currentSub.trialEndsAt,
              currentPeriodEnd: snapshot.currentPeriodEnd ?? currentSub.currentPeriodEnd,
              periodStart: snapshot.currentPeriodStart ?? currentSub.periodStart,
              periodEnd: snapshot.currentPeriodEnd ?? currentSub.periodEnd,
              cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
              graceUntil,
            },
          })
        : await tx.subscription.create({
            data: {
              tenantId: resolvedTenantId,
              plan,
              intervalo,
              status: snapshot.status,
              estado: nuevoEstado,
              stripeCustomerId: customerId,
              stripeSubscriptionId: snapshot.subscriptionId,
              trialEndsAt: snapshot.trialEnd,
              currentPeriodEnd: snapshot.currentPeriodEnd,
              periodStart: snapshot.currentPeriodStart ?? now,
              periodEnd: snapshot.currentPeriodEnd ?? now,
              cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
              graceUntil,
            },
          });

      await tx.tenant.update({
        where: { id: resolvedTenantId },
        data: {
          plan,
          maxPersonal: planDef.limites.maxUsuarios,
          maxMesas: planDef.limites.maxMesas,
        },
      });

      return {
        subscriptionId: updatedSub.id,
        estadoPrevio,
        estadoNuevo: nuevoEstado,
      };
    });

    await this.audit.record(
      null,
      'BILLING_WEBHOOK_SYNC',
      'subscriptions',
      syncResult.subscriptionId,
      { estado: syncResult.estadoPrevio },
      {
        eventId: event.id,
        eventType: event.type,
        estadoNuevo: syncResult.estadoNuevo,
        plan,
        intervalo,
        cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
      },
      resolvedTenantId,
    );

    await this.recordStripeEventIdempotent(event.id, event.type);

    return {
      received: true,
      duplicate: false,
      estado: syncResult.estadoNuevo,
      plan,
    };
  }

  private async recordStripeEventIdempotent(id: string, tipo: string): Promise<void> {
    try {
      await this.prisma.stripeEvent.create({
        data: { id, tipo },
      });
    } catch (err: unknown) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        return;
      }
      throw err;
    }
  }
}
