// ─────────────────────────────────────────────────
// Tipos compartidos entre frontend (Next.js) y backend (NestJS).
// Importar desde cualquier app: import { TipMode } from '@gastromanager/shared-types';
// ─────────────────────────────────────────────────

/** Modos de cálculo de propinas configurables por tenant */
export type TipMode = 'mesero_100' | 'porcentaje_dividido' | 'pool';

/** Configuración de propinas almacenada en tenant.config_propinas (JSONB) */
export interface TipConfig {
  modo: TipMode;
  /** Solo para 'porcentaje_dividido': fracción que retiene el restaurante (ej: 0.06 = 6%) */
  retencion_restaurante?: number;
  /** Solo para 'pool': criterio de reparto */
  pool_distribucion?: 'equitativo' | 'por_horas';
}

/** Estados posibles de una mesa */
export type EstadoMesa = 'disponible' | 'ocupada' | 'reservada' | 'sucia';

/** Estados posibles de una orden */
export type EstatusOrden = 'abierta' | 'cerrada' | 'cancelada';

/** Estados de un item dentro de una orden */
export type EstadoDetalleOrden =
  | 'pendiente'
  | 'preparando'
  | 'listo'
  | 'entregado'
  | 'cancelado';

/** Tipos de orden */
export type TipoOrden = 'dine_in' | 'to_go' | 'delivery';

/** Métodos de pago aceptados */
export type MetodoPago =
  | 'efectivo'
  | 'tarjeta_debito'
  | 'tarjeta_credito'
  | 'transferencia';

/** Planes de suscripción del SaaS */
export type Plan = 'trial' | 'starter' | 'pro' | 'enterprise';

/** Estados de suscripción */
export type SubscriptionStatus = 'active' | 'past_due' | 'cancelled';
