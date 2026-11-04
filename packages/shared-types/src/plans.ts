export type PlanId = 'ESENCIAL' | 'PRO' | 'ENTERPRISE';
export type BillingInterval = 'mensual' | 'anual';
export type FeatureKey = 'inventario' | 'reportes_avanzados';
export type TenantSubscriptionState = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELED';

export interface PlanLimits {
  maxUsuarios: number;
  maxMesas: number;
}

export interface PlanFeatures {
  inventario: boolean;
  reportes_avanzados: boolean;
}

export interface PlanDefinition {
  id: PlanId;
  nombre: string;
  descripcion: string;
  autoservicio: boolean;
  limites: PlanLimits;
  features: PlanFeatures;
  priceEnvKeys: {
    mensual: string;
    anual: string;
  } | null;
}

export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 7;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  ESENCIAL: {
    id: 'ESENCIAL',
    nombre: 'Esencial',
    descripcion:
      'Operación completa de punto de venta, comandero, KDS y corte de caja para restaurantes pequeños.',
    autoservicio: true,
    limites: {
      maxUsuarios: 5,
      maxMesas: 10,
    },
    features: {
      inventario: false,
      reportes_avanzados: false,
    },
    priceEnvKeys: {
      mensual: 'STRIPE_PRICE_ESENCIAL_MENSUAL',
      anual: 'STRIPE_PRICE_ESENCIAL_ANUAL',
    },
  },
  PRO: {
    id: 'PRO',
    nombre: 'Pro',
    descripcion:
      'Control total con inventario, recetas, costo promedio ponderado y reportes de food cost.',
    autoservicio: true,
    limites: {
      maxUsuarios: 15,
      maxMesas: 30,
    },
    features: {
      inventario: true,
      reportes_avanzados: true,
    },
    priceEnvKeys: {
      mensual: 'STRIPE_PRICE_PRO_MENSUAL',
      anual: 'STRIPE_PRICE_PRO_ANUAL',
    },
  },
  ENTERPRISE: {
    id: 'ENTERPRISE',
    nombre: 'Enterprise',
    descripcion:
      'Operación a medida con soporte dedicado y límites extendidos. Contactar a ventas.',
    autoservicio: false,
    limites: {
      maxUsuarios: 999,
      maxMesas: 999,
    },
    features: {
      inventario: true,
      reportes_avanzados: true,
    },
    priceEnvKeys: null,
  },
};

export function resolvePlanDefinition(rawPlan: string | null | undefined): PlanDefinition {
  const normalized = (rawPlan || '').toUpperCase();
  if (normalized === 'ESENCIAL' || normalized === 'STARTER') {
    return PLAN_CATALOG.ESENCIAL;
  }
  if (normalized === 'ENTERPRISE') {
    return PLAN_CATALOG.ENTERPRISE;
  }
  // Por defecto en trial o PRO se habilitan las capacidades de PRO para evaluación completa
  return PLAN_CATALOG.PRO;
}

export interface SubscriptionSnapshotInput {
  estado?: string | null;
  status?: string | null;
  plan?: string | null;
  intervalo?: string | null;
  trialEndsAt?: Date | string | null;
  currentPeriodEnd?: Date | string | null;
  periodEnd?: Date | string | null;
  cancelAtPeriodEnd?: boolean | null;
  graceUntil?: Date | string | null;
}

export interface EffectiveSubscriptionResult {
  estadoEfectivo: TenantSubscriptionState;
  plan: PlanId;
  enGracia: boolean;
  diasRestantesTrial: number;
  diasRestantesGracia: number;
  trialEndsAt: Date | null;
  graceUntil: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  limites: PlanLimits;
  features: PlanFeatures;
}

function toDateOrNull(val: Date | string | null | undefined): Date | null {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * MS_PER_DAY);
}

function diffDaysRemaining(target: Date, now: Date): number {
  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / MS_PER_DAY);
}

function normalizeRawState(sub: SubscriptionSnapshotInput): TenantSubscriptionState {
  const raw = (sub.estado || sub.status || 'TRIALING').toUpperCase();
  if (raw === 'ACTIVE') return 'ACTIVE';
  if (raw === 'PAST_DUE') return 'PAST_DUE';
  if (raw === 'SUSPENDED') return 'SUSPENDED';
  if (raw === 'CANCELED' || raw === 'CANCELLED') return 'CANCELED';
  return 'TRIALING';
}

/**
 * Función pura que determina el estado efectivo de la suscripción a partir de las fechas,
 * sin depender de jobs ni tareas programadas.
 * - Trial vencido tiene 7 días de gracia (opera como PAST_DUE en gracia) y luego pasa a SUSPENDED.
 * - Suscripción en PAST_DUE tiene 7 días de gracia (graceUntil o currentPeriodEnd + 7d) y luego pasa a SUSPENDED.
 */
export function estadoEfectivo(
  subscription: SubscriptionSnapshotInput,
  ahora: Date = new Date(),
): EffectiveSubscriptionResult {
  const rawState = normalizeRawState(subscription);
  const planDef = resolvePlanDefinition(subscription.plan);
  const trialEndsAt = toDateOrNull(subscription.trialEndsAt);
  const currentPeriodEnd =
    toDateOrNull(subscription.currentPeriodEnd) ?? toDateOrNull(subscription.periodEnd);
  const explicitGraceUntil = toDateOrNull(subscription.graceUntil);
  const cancelAtPeriodEnd = Boolean(subscription.cancelAtPeriodEnd);

  if (rawState === 'SUSPENDED') {
    return {
      estadoEfectivo: 'SUSPENDED',
      plan: planDef.id,
      enGracia: false,
      diasRestantesTrial: 0,
      diasRestantesGracia: 0,
      trialEndsAt,
      graceUntil: explicitGraceUntil,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      limites: planDef.limites,
      features: planDef.features,
    };
  }

  if (rawState === 'CANCELED') {
    if (currentPeriodEnd && ahora.getTime() < currentPeriodEnd.getTime()) {
      return {
        estadoEfectivo: 'ACTIVE',
        plan: planDef.id,
        enGracia: false,
        diasRestantesTrial: 0,
        diasRestantesGracia: 0,
        trialEndsAt,
        graceUntil: explicitGraceUntil,
        currentPeriodEnd,
        cancelAtPeriodEnd: true,
        limites: planDef.limites,
        features: planDef.features,
      };
    }
    return {
      estadoEfectivo: 'CANCELED',
      plan: planDef.id,
      enGracia: false,
      diasRestantesTrial: 0,
      diasRestantesGracia: 0,
      trialEndsAt,
      graceUntil: explicitGraceUntil,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      limites: planDef.limites,
      features: planDef.features,
    };
  }

  if (rawState === 'TRIALING') {
    if (!trialEndsAt) {
      return {
        estadoEfectivo: 'TRIALING',
        plan: planDef.id,
        enGracia: false,
        diasRestantesTrial: TRIAL_DAYS,
        diasRestantesGracia: 0,
        trialEndsAt: null,
        graceUntil: explicitGraceUntil,
        currentPeriodEnd,
        cancelAtPeriodEnd,
        limites: planDef.limites,
        features: planDef.features,
      };
    }

    if (ahora.getTime() < trialEndsAt.getTime()) {
      return {
        estadoEfectivo: 'TRIALING',
        plan: planDef.id,
        enGracia: false,
        diasRestantesTrial: diffDaysRemaining(trialEndsAt, ahora),
        diasRestantesGracia: 0,
        trialEndsAt,
        graceUntil: explicitGraceUntil ?? addDays(trialEndsAt, GRACE_DAYS),
        currentPeriodEnd,
        cancelAtPeriodEnd,
        limites: planDef.limites,
        features: planDef.features,
      };
    }

    const trialGraceEnd = explicitGraceUntil ?? addDays(trialEndsAt, GRACE_DAYS);
    if (ahora.getTime() < trialGraceEnd.getTime()) {
      return {
        estadoEfectivo: 'PAST_DUE',
        plan: planDef.id,
        enGracia: true,
        diasRestantesTrial: 0,
        diasRestantesGracia: diffDaysRemaining(trialGraceEnd, ahora),
        trialEndsAt,
        graceUntil: trialGraceEnd,
        currentPeriodEnd,
        cancelAtPeriodEnd,
        limites: planDef.limites,
        features: planDef.features,
      };
    }

    return {
      estadoEfectivo: 'SUSPENDED',
      plan: planDef.id,
      enGracia: false,
      diasRestantesTrial: 0,
      diasRestantesGracia: 0,
      trialEndsAt,
      graceUntil: trialGraceEnd,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      limites: planDef.limites,
      features: planDef.features,
    };
  }

  if (rawState === 'PAST_DUE') {
    const baseForGrace = currentPeriodEnd ?? trialEndsAt ?? ahora;
    const pastDueGraceEnd = explicitGraceUntil ?? addDays(baseForGrace, GRACE_DAYS);
    if (ahora.getTime() < pastDueGraceEnd.getTime()) {
      return {
        estadoEfectivo: 'PAST_DUE',
        plan: planDef.id,
        enGracia: true,
        diasRestantesTrial: 0,
        diasRestantesGracia: diffDaysRemaining(pastDueGraceEnd, ahora),
        trialEndsAt,
        graceUntil: pastDueGraceEnd,
        currentPeriodEnd,
        cancelAtPeriodEnd,
        limites: planDef.limites,
        features: planDef.features,
      };
    }

    return {
      estadoEfectivo: 'SUSPENDED',
      plan: planDef.id,
      enGracia: false,
      diasRestantesTrial: 0,
      diasRestantesGracia: 0,
      trialEndsAt,
      graceUntil: pastDueGraceEnd,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      limites: planDef.limites,
      features: planDef.features,
    };
  }

  // rawState === 'ACTIVE'
  if (currentPeriodEnd && ahora.getTime() >= currentPeriodEnd.getTime()) {
    const activeGraceEnd = explicitGraceUntil ?? addDays(currentPeriodEnd, GRACE_DAYS);
    if (ahora.getTime() < activeGraceEnd.getTime()) {
      return {
        estadoEfectivo: 'PAST_DUE',
        plan: planDef.id,
        enGracia: true,
        diasRestantesTrial: 0,
        diasRestantesGracia: diffDaysRemaining(activeGraceEnd, ahora),
        trialEndsAt,
        graceUntil: activeGraceEnd,
        currentPeriodEnd,
        cancelAtPeriodEnd,
        limites: planDef.limites,
        features: planDef.features,
      };
    }
    return {
      estadoEfectivo: 'SUSPENDED',
      plan: planDef.id,
      enGracia: false,
      diasRestantesTrial: 0,
      diasRestantesGracia: 0,
      trialEndsAt,
      graceUntil: activeGraceEnd,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      limites: planDef.limites,
      features: planDef.features,
    };
  }

  return {
    estadoEfectivo: 'ACTIVE',
    plan: planDef.id,
    enGracia: false,
    diasRestantesTrial: 0,
    diasRestantesGracia: 0,
    trialEndsAt,
    graceUntil: explicitGraceUntil,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    limites: planDef.limites,
    features: planDef.features,
  };
}
