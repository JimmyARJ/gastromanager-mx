export type TipMode = 'mesero_100' | 'porcentaje_dividido' | 'pool';

export interface TipConfig {
  modo: TipMode;
  retencion_restaurante?: number;
  pool_distribucion?: 'equitativo' | 'por_horas';
}

export type EstadoMesa = 'disponible' | 'ocupada' | 'reservada' | 'sucia';
export type EstatusOrden = 'abierta' | 'cerrada' | 'cancelada';
export type EstadoDetalleOrden =
  | 'pendiente'
  | 'preparando'
  | 'listo'
  | 'entregado'
  | 'cancelado';
export type TipoOrden = 'dine_in' | 'to_go' | 'delivery';
export type MetodoPago =
  | 'efectivo'
  | 'tarjeta_debito'
  | 'tarjeta_credito'
  | 'transferencia';
export type Plan = 'trial' | 'starter' | 'pro' | 'enterprise' | 'ESENCIAL' | 'PRO' | 'ENTERPRISE';
export type SubscriptionStatus =
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'SUSPENDED'
  | 'CANCELED';

export * from './plans';
export * from './permissions';
