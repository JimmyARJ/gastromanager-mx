'use client';

import { useAuth } from '@/lib/auth-context';
import { api, OrdenResponse, DetalleOrdenItem } from '@/lib/api';
import { useEffect, useState, useCallback } from 'react';
import { Clock, RefreshCw, ChefHat, AlertCircle, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const NEXT_ESTADO: Record<string, string> = {
  pendiente: 'preparando',
  preparando: 'listo',
  listo: 'entregado',
};

const ESTADO_LABELS: Record<string, string> = {
  pendiente: 'Iniciar',
  preparando: 'Marcar Listo',
  listo: 'Entregar',
};

export default function CocinaPage() {
  const { user } = useAuth();
  const [ordenes, setOrdenes] = useState<OrdenResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(new Date());

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const pendientes = await api.cocina.pendientes();
      setOrdenes(pendientes);
      setLastUpdate(new Date());
    } catch {
      toast.error('Error al sincronizar con cocina');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const initTimer = setTimeout(() => { void loadData(); }, 0);
    const interval = setInterval(() => {
      void loadData();
    }, 10000);

    let es: EventSource | null = null;
    if (typeof window !== 'undefined' && user) {
      es = new EventSource('/api/realtime/stream', { withCredentials: true });
      es.onmessage = () => {
        void loadData();
      };
    }

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      es?.close();
    };
  }, [loadData, user]);

  const handleBumpItem = async (detalle: DetalleOrdenItem) => {
    const nextEstado = NEXT_ESTADO[detalle.estadoCocina];
    if (!nextEstado) return;
    try {
      await api.cocina.actualizarEstado(detalle.id, nextEstado);
      toast.success(`Platillo actualizado a ${nextEstado}`);
      await loadData();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'No se pudo actualizar el platillo';
      toast.error(message);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen flex-col bg-[#09090b] p-6">
        <div className="mb-8 flex items-center justify-between">
          <div className="h-10 w-48 animate-pulse rounded-lg bg-white/5" />
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl bg-white/5" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#050505] p-4 sm:p-6 lg:p-8">
      <div className="mb-8 flex items-center justify-between rounded-2xl bg-white/5 p-4 ring-1 ring-white/10 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-500/20 text-orange-500 ring-1 ring-orange-500/50">
            <ChefHat size={28} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Vista KDS</h1>
            <p className="text-sm font-medium text-muted-foreground">
              Sincronizado: <span className="text-white">{lastUpdate.toLocaleTimeString('es-MX')}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          className="touch-action flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white hover:bg-white/20"
          onClick={() => void loadData()}
        >
          <RefreshCw size={18} />
          <span>Sincronizar</span>
        </button>
      </div>

      {ordenes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center text-center opacity-40">
          <ChefHat size={80} className="mb-6 text-white" strokeWidth={1} />
          <h2 className="text-3xl font-bold text-white">Cocina Limpia</h2>
          <p className="mt-2 text-lg text-muted-foreground">Esperando nuevas órdenes...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {ordenes.map((orden) => {
            const minutos = Math.max(
              0,
              Math.round((lastUpdate.getTime() - new Date(orden.createdAt).getTime()) / 60000),
            );
            const esUrgente = minutos >= 15;
            const esMedio = minutos >= 10 && minutos < 15;

            return (
              <div
                key={String(orden.id)}
                className={cn(
                  'flex flex-col overflow-hidden rounded-2xl border bg-[#111111] transition-colors',
                  esUrgente
                    ? 'border-red-500/50 shadow-[0_0_30px_rgba(239,68,68,0.15)] ring-1 ring-red-500/50'
                    : esMedio
                      ? 'border-orange-500/50 ring-1 ring-orange-500/30'
                      : 'border-white/10',
                )}
              >
                <div
                  className={cn(
                    'flex items-center justify-between border-b px-5 py-4',
                    esUrgente ? 'border-red-500/30 bg-red-500/10' : 'border-white/10 bg-white/5',
                  )}
                >
                  <div className="text-3xl font-black tracking-tighter text-white">
                    Mesa {orden.mesa?.numeroMesa || 'Mostrador'}
                  </div>
                  <div
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-1.5 text-lg font-bold',
                      esUrgente ? 'bg-red-500 text-white animate-pulse' : 'bg-black/50 text-white',
                    )}
                  >
                    {esUrgente ? <AlertCircle size={20} /> : <Clock size={20} />}
                    {minutos} min
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5">
                  <ul className="space-y-4">
                    {orden.detalles?.map((d) => {
                      const nextLabel = ESTADO_LABELS[d.estadoCocina];
                      return (
                        <li key={d.id} className="flex flex-col gap-2 border-b border-white/5 pb-3 last:border-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-xl font-black text-black">
                                {d.cantidad}
                              </span>
                              <div>
                                <span className="text-xl font-bold leading-tight text-white block">
                                  {d.producto?.nombre || `Item #${d.productoId}`}
                                </span>
                                <span className="text-xs uppercase tracking-wider text-orange-400 font-semibold">
                                  {d.estadoCocina}
                                </span>
                              </div>
                            </div>
                            {nextLabel && (
                              <button
                                type="button"
                                onClick={() => void handleBumpItem(d)}
                                className="touch-action flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-bold text-white transition-colors"
                              >
                                <Check size={14} />
                                {nextLabel}
                              </button>
                            )}
                          </div>
                          {d.notas && (
                            <div className="ml-12 rounded-md bg-yellow-500/10 px-3 py-2 text-sm font-semibold italic text-yellow-500 border border-yellow-500/20">
                              &ldquo;{d.notas}&rdquo;
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="border-t border-white/10 bg-black/40 px-5 py-3 text-xs font-mono text-muted-foreground flex justify-between items-center">
                  <span>Ticket: {orden.folio}</span>
                  <span>
                    {new Date(orden.createdAt).toLocaleTimeString('es-MX', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
