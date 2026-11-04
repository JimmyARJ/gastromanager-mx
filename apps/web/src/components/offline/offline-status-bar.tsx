'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  X,
  ShieldAlert,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth-context';
import { api, OrdenRevisionItem } from '@/lib/api';
import { listOutboxMutations, OutboxMutationRecord, removeOutboxMutation } from '@/lib/offline-db';
import { syncOutboxPendingMutations } from '@/lib/offline-sync';
import { formatMXN } from '@/lib/utils';

export function OfflineStatusBar() {
  const { user, offlineSessionExpired, logout } = useAuth();
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [mutations, setMutations] = useState<OutboxMutationRecord[]>([]);
  const [ordenesRevision, setOrdenesRevision] = useState<OrdenRevisionItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [notasResolucion, setNotasResolucion] = useState<Record<string, string>>({});
  const [resolviendoId, setResolviendoId] = useState<string | null>(null);

  const isManager =
    user?.rol === 'admin' ||
    user?.rol === 'gerente' ||
    user?.rol?.toLowerCase().includes('gerente') ||
    user?.rol?.toLowerCase().includes('admin');

  const refreshLocalOutbox = useCallback(async () => {
    const list = await listOutboxMutations();
    setMutations(list);
  }, []);

  const refreshServerRevision = useCallback(async () => {
    if (!isOnline || !user) return;
    try {
      const res = await api.operaciones.pendientesRevision();
      setOrdenesRevision(res.ordenes ?? []);
    } catch {
      // Silencioso si no hay red o permiso
    }
  }, [isOnline, user]);

  const runSync = useCallback(
    async (manual = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) toast.error('Aún no hay conexión a internet para sincronizar');
        return;
      }
      setSyncing(true);
      try {
        const summary = await syncOutboxPendingMutations(manual);
        await refreshLocalOutbox();
        await refreshServerRevision();

        if (summary.succeeded > 0) {
          toast.success(
            `Sincronización completada: ${summary.succeeded} operación(es) aplicadas en el servidor.`,
          );
        }
        for (const warn of summary.warnings) {
          toast.warning(warn);
        }
        if (summary.failedPermanent > 0) {
          toast.error(
            `${summary.failedPermanent} operación(es) requieren revisión en la Bandeja de Problemas.`,
          );
        }
      } finally {
        setSyncing(false);
      }
    },
    [refreshLocalOutbox, refreshServerRevision],
  );

  useEffect(() => {
    const initTimer = setTimeout(() => {
      void refreshLocalOutbox();
      void refreshServerRevision();
    }, 0);

    const handleOnline = () => {
      setIsOnline(true);
      toast.info('Conexión restablecida. Sincronizando cola offline...');
      void runSync(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
      toast.warning(
        'Sin conexión a internet — Modo Offline activo (toma de órdenes y cobro en efectivo habilitados).',
      );
    };
    const handleOutboxUpdated = () => {
      void refreshLocalOutbox();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('offline:outbox-updated', handleOutboxUpdated);

    const interval = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        void runSync(false);
      }
    }, 8000);

    return () => {
      clearTimeout(initTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('offline:outbox-updated', handleOutboxUpdated);
      clearInterval(interval);
    };
  }, [refreshLocalOutbox, refreshServerRevision, runSync]);

  const pendingMutations = mutations.filter(
    (m) => m.status === 'PENDING' || m.status === 'SYNCING',
  );
  const problemMutations = mutations.filter(
    (m) => m.status === 'FAILED_PERMANENT' || m.status === 'CONFLICT',
  );
  const totalProblemas = problemMutations.length + ordenesRevision.length;

  const handleResolverOrden = async (
    ordenId: string,
    accion: 'APROBAR_COBRO_OFFLINE' | 'AJUSTAR_CATALOGO',
  ) => {
    const nota =
      (notasResolucion[ordenId] || '').trim() ||
      (accion === 'APROBAR_COBRO_OFFLINE'
        ? 'Cobro en efectivo offline validado y aprobado por gerencia'
        : 'Ajustado a precio vigente de catálogo por gerencia');
    setResolviendoId(ordenId);
    try {
      await api.operaciones.resolverRevision(ordenId, {
        accion,
        notasGerente: nota,
      });
      toast.success('Orden en revisión resuelta y cerrada en auditoría');
      await refreshServerRevision();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo resolver la orden';
      toast.error(msg);
    } finally {
      setResolviendoId(null);
    }
  };

  return (
    <>
      <div
        data-testid="offline-status-bar"
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2 text-xs transition-colors ${
          !isOnline
            ? 'border-amber-500/40 bg-amber-500/15 text-amber-100'
            : totalProblemas > 0
              ? 'border-red-500/40 bg-red-500/15 text-red-100'
              : pendingMutations.length > 0
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-100'
                : 'border-white/10 bg-zinc-900/70 text-zinc-300'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          {isOnline ? (
            <span
              data-testid="connection-badge-online"
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 font-semibold text-emerald-300"
            >
              <Wifi size={13} />
              En línea
            </span>
          ) : (
            <span
              data-testid="connection-badge-offline"
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 font-bold text-amber-300"
            >
              <WifiOff size={13} />
              Sin conexión — Modo Offline
            </span>
          )}

          <span data-testid="outbox-pending-counter" className="text-[11px] font-medium">
            Cola de sincronización: <strong className="font-mono">{pendingMutations.length}</strong>{' '}
            pendiente(s)
          </span>

          {!isOnline && (
            <span className="hidden md:inline text-[11px] text-amber-200/90">
              Permitido: menú en caché, crear orden, enviar a cocina y cobrar en efectivo (folio
              provisional).
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {pendingMutations.length > 0 && isOnline && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void runSync(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
            >
              <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Sincronizando...' : 'Sincronizar ahora'}
            </button>
          )}

          <button
            type="button"
            data-testid="open-problem-tray-btn"
            onClick={() => setTrayOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              totalProblemas > 0
                ? 'border-red-500/50 bg-red-500/20 text-red-200 hover:bg-red-500/30'
                : 'border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10'
            }`}
          >
            <AlertTriangle size={12} />
            Bandeja de Pendientes ({totalProblemas})
          </button>
        </div>
      </div>

      {/* Modal de Sesión Offline Expirada (> 12 h) */}
      {offlineSessionExpired && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-zinc-900 p-6 text-white shadow-2xl">
            <div className="flex items-center gap-3 text-red-400 mb-3">
              <Clock size={24} />
              <h3 className="text-lg font-bold">Sesión de Turno Expirada (12 h)</h3>
            </div>
            <p className="text-sm text-zinc-300 mb-6">
              La sesión offline está limitada a la duración máxima de un turno operativo (12 horas).
              Para continuar operando, conéctate a internet e inicia sesión nuevamente.
            </p>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full rounded-xl bg-red-600 hover:bg-red-500 py-3 text-sm font-bold text-white transition-colors"
            >
              Ir a Iniciar Sesión
            </button>
          </div>
        </div>
      )}

      {/* Modal de Bandeja de Pendientes con Problema y Revisión de Gerencia */}
      {trayOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-white/15 bg-zinc-950 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <ShieldAlert size={18} className="text-amber-400" />
                  Bandeja de Pendientes con Problema y Revisión Offline
                </h2>
                <p className="text-xs text-zinc-400">
                  Órdenes en estado REQUIERE_REVISION, discrepancias de precios offline y conflictos
                  de sincronización.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrayOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Sección 1: Órdenes en REQUIERE_REVISION en el servidor */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-3">
                  Órdenes que Requieren Revisión del Gerente ({ordenesRevision.length})
                </h3>
                {ordenesRevision.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-xs text-zinc-400 flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-emerald-400" />
                    No hay órdenes con discrepancias pendientes de revisión en el servidor.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {ordenesRevision.map((ord) => (
                      <div
                        key={ord.id}
                        data-testid={`revision-order-${ord.folio}`}
                        className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono text-sm font-bold text-white">
                              {ord.folio}
                            </span>
                            {ord.folioProvisional && (
                              <span className="ml-2 rounded bg-black/40 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                                Folio Provisional: {ord.folioProvisional}
                              </span>
                            )}
                            <span className="ml-2 text-xs text-zinc-300">
                              · {ord.mesa} · Mesero: {ord.mesero}
                            </span>
                          </div>
                          <span className="rounded-full bg-amber-500/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                            REQUIERE_REVISION
                          </span>
                        </div>

                        <p className="text-xs text-amber-100 bg-black/30 rounded-lg p-2.5 border border-amber-500/20">
                          <strong>Motivo:</strong>{' '}
                          {ord.motivoRevision ||
                            'Discrepancia detectada al sincronizar modo offline.'}
                        </p>

                        <div className="flex flex-wrap items-center justify-between text-xs text-zinc-300">
                          <span>
                            Total Calculado: <strong>{formatMXN(ord.total)}</strong>
                          </span>
                          <span>
                            Efectivo Cobrado Offline:{' '}
                            <strong className="text-emerald-300">
                              {formatMXN(ord.totalPagado)}
                            </strong>
                          </span>
                        </div>

                        {isManager ? (
                          <div className="pt-2 border-t border-white/10 space-y-2">
                            <input
                              type="text"
                              placeholder="Nota de resolución gerencial (obligatoria para auditoría)..."
                              value={notasResolucion[ord.id] ?? ''}
                              onChange={(e) =>
                                setNotasResolucion((prev) => ({
                                  ...prev,
                                  [ord.id]: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={resolviendoId === ord.id}
                                onClick={() =>
                                  void handleResolverOrden(ord.id, 'APROBAR_COBRO_OFFLINE')
                                }
                                className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-bold text-black transition-colors"
                              >
                                Aprobar Monto Cobrado Offline
                              </button>
                              <button
                                type="button"
                                disabled={resolviendoId === ord.id}
                                onClick={() => void handleResolverOrden(ord.id, 'AJUSTAR_CATALOGO')}
                                className="rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                              >
                                Cerrar Conservando Catálogo
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[11px] text-amber-200/80 italic">
                            Solicita a un Gerente o Administrador que resuelva esta cuenta.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sección 2: Mutaciones locales con conflicto o error permanente (409/422) */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-red-300 mb-3">
                  Incidencias Locales en Cola Outbox ({problemMutations.length})
                </h3>
                {problemMutations.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-xs text-zinc-400">
                    No hay mutaciones locales retenidas por error permanente (409/422) o conflicto
                    de edición.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {problemMutations.map((mut) => (
                      <div
                        key={mut.id}
                        className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-white">
                            {mut.folioProvisional} · {mut.type}
                          </span>
                          <span className="rounded bg-red-500/30 px-2 py-0.5 text-[10px] font-bold text-red-200">
                            {mut.status} {mut.httpStatus ? `(HTTP ${mut.httpStatus})` : ''}
                          </span>
                        </div>
                        <p className="text-red-200">
                          {mut.errorMessage || mut.warningMessage || 'Conflicto de sincronización'}
                        </p>
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void runSync(true)}
                            className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Reintentar
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeOutboxMutation(mut.id)}
                            className="rounded-lg border border-red-500/30 bg-red-500/20 hover:bg-red-500/30 px-2.5 py-1 text-[11px] font-semibold text-red-200"
                          >
                            Descartar aviso
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
