import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  estadoEfectivo,
  PLAN_CATALOG,
  EffectiveSubscriptionResult,
  PlanDefinition,
} from './domain/estado-efectivo';

export interface BillingStatusResponse extends EffectiveSubscriptionResult {
  intervalo: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  uso: {
    usuariosActivos: number;
    mesasActivas: number;
  };
  catalogoPlanes: PlanDefinition[];
}

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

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
}
