'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useEffect, useState, useCallback } from 'react';
import { Clock, RefreshCw, ChefHat, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

export default function CocinaPage() {
  const { token } = useAuth();
  const [ordenes, setOrdenes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(new Date());

  const loadData = useCallback(async () => {
    if (!token) return;
    try {
      const mesasData = await api.operaciones.mesas(token);
      const mesasOcupadas = mesasData.filter((m: any) => m.estado === 'ocupada');

      const allOrdenes: any[] = [];
      for (const mesa of mesasOcupadas) {
        try {
          const ords = await api.operaciones.ordenesMesa(token, mesa.id);
          // Filtramos solo las órdenes que probablemente estén activas
          ords.forEach((o: any) => allOrdenes.push({ ...o, mesa }));
        } catch { /* skip */ }
      }

      // Ordenar por antigüedad (la más vieja primero)
      allOrdenes.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      
      setOrdenes(allOrdenes);
      setLastUpdate(new Date());
    } catch (err) {
      toast.error('Error al sincronizar con cocina');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
    // Polling agresivo para la cocina (cada 10s)
    const interval = setInterval(loadData, 10000); 
    return () => clearInterval(interval);
  }, [loadData]);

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
      {/* Header de Alto Contraste */}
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
          className="touch-action flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white hover:bg-white/20"
          onClick={loadData}
        >
          <RefreshCw size={18} />
          <span>Sincronizar</span>
        </button>
      </div>

      {/* Grid de Tickets de Cocina */}
      {ordenes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center text-center opacity-40">
          <ChefHat size={80} className="mb-6 text-white" strokeWidth={1} />
          <h2 className="text-3xl font-bold text-white">Cocina Limpia</h2>
          <p className="mt-2 text-lg text-muted-foreground">Esperando nuevas órdenes...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {ordenes.map((orden) => {
            const minutos = Math.round((Date.now() - new Date(orden.createdAt).getTime()) / 60000);
            const esUrgente = minutos >= 15;
            const esMedio = minutos >= 10 && minutos < 15;

            return (
              <div
                key={String(orden.id)}
                className={cn(
                  "flex flex-col overflow-hidden rounded-2xl border bg-[#111111] transition-colors",
                  esUrgente 
                    ? "border-red-500/50 shadow-[0_0_30px_rgba(239,68,68,0.15)] ring-1 ring-red-500/50" 
                    : esMedio
                    ? "border-orange-500/50 ring-1 ring-orange-500/30"
                    : "border-white/10"
                )}
              >
                {/* Cabecera del Ticket */}
                <div className={cn(
                  "flex items-center justify-between border-b px-5 py-4",
                  esUrgente ? "border-red-500/30 bg-red-500/10" : "border-white/10 bg-white/5"
                )}>
                  <div className="text-3xl font-black tracking-tighter text-white">
                    Mesa {orden.mesa?.numeroMesa}
                  </div>
                  <div className={cn(
                    "flex items-center gap-2 rounded-lg px-3 py-1.5 text-lg font-bold",
                    esUrgente ? "bg-red-500 text-white animate-pulse" : "bg-black/50 text-white"
                  )}>
                    {esUrgente ? <AlertCircle size={20} /> : <Clock size={20} />}
                    {minutos} min
                  </div>
                </div>

                {/* Lista de Preparación */}
                <div className="flex-1 overflow-y-auto p-5">
                  <ul className="space-y-4">
                    {orden.detalles?.map((d: any, i: number) => (
                      <li key={i} className="flex flex-col">
                        <div className="flex items-start gap-4">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-xl font-black text-black">
                            {d.cantidad}
                          </span>
                          <span className="text-2xl font-bold leading-tight text-white">
                            {d.producto?.nombre || `Item #${d.productoId}`}
                          </span>
                        </div>
                        {d.notas && (
                          <div className="ml-14 mt-1 rounded-md bg-yellow-500/10 px-3 py-2 text-lg font-semibold italic text-yellow-500 border border-yellow-500/20">
                            " {d.notas} "
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Footer del Ticket */}
                <div className="border-t border-white/10 bg-black/40 px-5 py-3 text-xs font-mono text-muted-foreground flex justify-between items-center">
                  <span>Ticket: {orden.folio}</span>
                  <span>{new Date(orden.createdAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
