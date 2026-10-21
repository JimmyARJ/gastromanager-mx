'use client';

import { useAuth } from '@/lib/auth-context';
import { api, OrdenResponse, DetalleOrdenItem } from '@/lib/api';
import { useEffect, useState, useCallback } from 'react';
import {
  ChefHat,
  Clock,
  CheckCircle2,
  Flame,
  RefreshCw,
  AlertCircle,
  Loader2,
  MessageSquare,
  CheckCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const NEXT_ESTADO: Record<string, string> = {
  PENDIENTE: 'PREPARANDO',
  PREPARANDO: 'LISTO',
  LISTO: 'SERVIDO',
};

const ACTION_LABEL: Record<string, string> = {
  PENDIENTE: 'Iniciar preparación',
  PREPARANDO: 'Marcar Listo',
  LISTO: 'Entregar / Servido',
};

function getEstadoActual(d: DetalleOrdenItem): string {
  const raw = (d.estado || d.estadoCocina || 'PENDIENTE').toUpperCase();
  if (raw === 'ENTREGADO') return 'SERVIDO';
  return raw;
}

export default function CocinaPage() {
  const { user } = useAuth();
  const isMesero = user?.rol === 'mesero';
  const [ordenes, setOrdenes] = useState<OrdenResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorSync, setErrorSync] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [bumpingOrdenId, setBumpingOrdenId] = useState<string | null>(null);

  const cargarPendientes = useCallback(async () => {
    try {
      const data = await api.cocina.tickets();
      setOrdenes(data);
      setErrorSync(false);
    } catch {
      setErrorSync(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    const initTimer = setTimeout(() => {
      void cargarPendientes();
    }, 0);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/realtime/stream', { withCredentials: true });
      es.onmessage = () => {
        void cargarPendientes();
      };
    } catch {
      // Fallback a polling
    }

    const pollInterval = setInterval(() => {
      void cargarPendientes();
    }, 5000);
    const clockInterval = setInterval(() => setNow(Date.now()), 1000);

    return () => {
      clearTimeout(initTimer);
      if (es) es.close();
      clearInterval(pollInterval);
      clearInterval(clockInterval);
    };
  }, [user, cargarPendientes]);

  const avanzarEstado = async (detalleId: string, estadoActual: string) => {
    const siguiente = NEXT_ESTADO[estadoActual];
    if (!siguiente) return;
    setUpdatingId(detalleId);
    try {
      await api.cocina.actualizarEstado(detalleId, siguiente);
      await cargarPendientes();
      if (siguiente === 'SERVIDO') {
        toast.success('Platillo marcado como servido');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar el platillo';
      toast.error(msg);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleBumpOrden = async (orden: OrdenResponse) => {
    const rondasActivas = Array.from(
      new Set(
        orden.detalles
          .filter((d) => {
            const st = getEstadoActual(d);
            return st === 'PENDIENTE' || st === 'PREPARANDO';
          })
          .map((d) => d.ronda ?? 1),
      ),
    );

    if (rondasActivas.length === 0) return;
    setBumpingOrdenId(orden.id);
    try {
      for (const r of rondasActivas) {
        await api.cocina.bumpRonda(orden.id, r);
      }
      toast.success(`Comanda ${orden.folio} marcada como LISTA`);
      await cargarPendientes();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo avanzar la comanda';
      toast.error(msg);
    } finally {
      setBumpingOrdenId(null);
    }
  };

  const handleEntregarListosOrden = async (orden: OrdenResponse) => {
    const listos = orden.detalles.filter((d) => getEstadoActual(d) === 'LISTO');
    if (listos.length === 0) return;
    setUpdatingId(orden.id);
    try {
      for (const d of listos) {
        await api.cocina.actualizarEstado(d.id, 'SERVIDO');
      }
      toast.success(`Platillos de ${orden.folio} entregados a la mesa`);
      await cargarPendientes();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al entregar platillos';
      toast.error(msg);
    } finally {
      setUpdatingId(null);
    }
  };

  const getTiempoMinutos = (createdAt: string) => {
    const diff = now - new Date(createdAt).getTime();
    return Math.max(0, Math.floor(diff / 60000));
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background p-4 sm:p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500 ring-1 ring-amber-500/20">
            <ChefHat size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              {isMesero ? 'Estatus de Cocina y Entregas' : 'KDS — Pantalla de Cocina'}
            </h1>
            <p className="text-xs text-muted-foreground">
              {ordenes.length} {ordenes.length === 1 ? 'comanda activa' : 'comandas activas'} ·{' '}
              {isMesero
                ? 'Monitorea el estatus de tus órdenes y márcalas como entregadas al servirlas'
                : 'Toca cada platillo para avanzar su estado'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {errorSync && (
            <div className="flex items-center gap-1.5 rounded-full bg-red-500/10 px-3 py-1 text-xs font-medium text-red-400 ring-1 ring-red-500/20">
              <AlertCircle size={14} />
              Reintentando conexión...
            </div>
          )}
          <button
            type="button"
            onClick={() => void cargarPendientes()}
            className="touch-action flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-foreground hover:bg-white/10"
          >
            <RefreshCw size={14} />
            Actualizar KDS
          </button>
        </div>
      </div>

      {ordenes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-green-500/10 text-green-500">
            <CheckCircle2 size={40} strokeWidth={1.5} />
          </div>
          <h2 className="text-lg font-semibold text-foreground">Cocina al día</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            No hay comandas pendientes de preparar. Cuando un mesero envíe una orden desde el Comandero aparecerá aquí automáticamente.
          </p>
        </div>
      ) : (
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 content-start pb-8">
          {ordenes.map((orden) => {
            const mins = getTiempoMinutos(orden.createdAt);
            const isCritical = mins >= 15;
            const isWarning = mins >= 8 && mins < 15;
            const tieneEnProceso = orden.detalles.some((d) => {
              const st = getEstadoActual(d);
              return st === 'PENDIENTE' || st === 'PREPARANDO';
            });

            return (
              <div
                key={orden.id}
                className={cn(
                  'flex flex-col overflow-hidden rounded-2xl border bg-card shadow-glass transition-all',
                  isCritical
                    ? 'border-red-500/40 ring-1 ring-red-500/20'
                    : isWarning
                      ? 'border-amber-500/40 ring-1 ring-amber-500/20'
                      : 'border-white/10',
                )}
              >
                <div
                  className={cn(
                    'flex items-center justify-between border-b px-4 py-3',
                    isCritical
                      ? 'border-red-500/20 bg-red-500/10'
                      : isWarning
                        ? 'border-amber-500/20 bg-amber-500/10'
                        : 'border-white/10 bg-white/5',
                  )}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-foreground">
                        {orden.mesa ? `Mesa ${orden.mesa.numeroMesa}` : 'Para llevar'}
                      </span>
                      <span className="rounded-md bg-black/30 px-2 py-0.5 text-xs font-mono text-muted-foreground">
                        {orden.folio}
                      </span>
                    </div>
                  </div>

                  <div
                    className={cn(
                      'flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold',
                      isCritical
                        ? 'bg-red-500 text-white'
                        : isWarning
                          ? 'bg-amber-500 text-black'
                          : 'bg-emerald-500/20 text-emerald-400',
                    )}
                  >
                    {isCritical ? <Flame size={12} /> : <Clock size={12} />}
                    <span>{mins} min</span>
                  </div>
                </div>

                <div className="flex-1 divide-y divide-white/5 p-3 space-y-2">
                  {orden.detalles.map((detalle: DetalleOrdenItem) => {
                    const estado = getEstadoActual(detalle);
                    const isUpdating = updatingId === detalle.id;

                    return (
                      <div
                        key={detalle.id}
                        className="pt-2 first:pt-0 flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-xs font-bold text-foreground">
                              {detalle.cantidad}x
                            </span>
                            <div>
                              <p className="text-sm font-semibold text-foreground leading-snug">
                                {detalle.producto?.nombre || `Producto #${detalle.productoId}`}
                              </p>
                              {detalle.ronda && (
                                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                  Ronda {detalle.ronda}
                                </span>
                              )}
                              {detalle.notas && (
                                <div className="mt-1 flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
                                  <MessageSquare size={12} className="shrink-0" />
                                  <span>{detalle.notas}</span>
                                </div>
                              )}
                            </div>
                          </div>

                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                              estado === 'PENDIENTE' && 'bg-amber-500/20 text-amber-300',
                              estado === 'PREPARANDO' && 'bg-blue-500/20 text-blue-300',
                              estado === 'LISTO' && 'bg-green-500/20 text-green-300',
                            )}
                          >
                            {estado}
                          </span>
                        </div>

                        {isMesero ? (
                          <div className="pt-1">
                            {estado === 'PENDIENTE' && (
                              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 py-1.5 px-2 text-center text-xs text-amber-300 font-medium">
                                ⏳ En espera en cocina
                              </div>
                            )}
                            {estado === 'PREPARANDO' && (
                              <div className="rounded-lg bg-blue-500/10 border border-blue-500/20 py-1.5 px-2 text-center text-xs text-blue-300 font-medium animate-pulse">
                                🔥 Cocinando...
                              </div>
                            )}
                            {estado === 'LISTO' && (
                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() => void avanzarEstado(detalle.id, estado)}
                                className="touch-action flex w-full items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-black shadow-md shadow-emerald-500/20 transition-all"
                              >
                                {isUpdating && <Loader2 size={14} className="animate-spin" />}
                                <CheckCircle2 size={14} /> Marcar Entregado
                              </button>
                            )}
                            {estado === 'SERVIDO' && (
                              <div className="rounded-lg bg-white/5 py-1.5 px-2 text-center text-xs text-muted-foreground font-medium">
                                ✓ Entregado a comensal
                              </div>
                            )}
                          </div>
                        ) : (
                          NEXT_ESTADO[estado] && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => void avanzarEstado(detalle.id, estado)}
                              className={cn(
                                'touch-action flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-all disabled:opacity-50',
                                estado === 'PENDIENTE' &&
                                  'bg-blue-600 hover:bg-blue-500 text-white',
                                estado === 'PREPARANDO' &&
                                  'bg-emerald-600 hover:bg-emerald-500 text-white',
                                estado === 'LISTO' &&
                                  'bg-white/10 hover:bg-white/20 text-foreground',
                              )}
                            >
                              {isUpdating && <Loader2 size={14} className="animate-spin" />}
                              {ACTION_LABEL[estado]}
                            </button>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Botón inferior de acción rápida para toda la comanda */}
                {isMesero ? (
                  orden.detalles.some((d) => getEstadoActual(d) === 'LISTO') && (
                    <div className="border-t border-white/10 bg-emerald-950/30 p-3">
                      <button
                        type="button"
                        disabled={updatingId === orden.id}
                        onClick={() => void handleEntregarListosOrden(orden)}
                        className="touch-action flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 py-2.5 text-xs font-bold text-black shadow-lg shadow-emerald-500/20 transition-all"
                      >
                        {updatingId === orden.id ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <CheckCheck size={15} />
                        )}
                        Entregar todo lo listo a la mesa
                      </button>
                    </div>
                  )
                ) : (
                  tieneEnProceso && (
                    <div className="border-t border-white/10 bg-black/30 p-3">
                      <button
                        type="button"
                        disabled={bumpingOrdenId === orden.id}
                        onClick={() => void handleBumpOrden(orden)}
                        className="touch-action flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 py-2.5 text-xs font-bold text-emerald-300 transition-all"
                      >
                        {bumpingOrdenId === orden.id ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <CheckCheck size={15} />
                        )}
                        Marcar toda la comanda Lista
                      </button>
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
