'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useEffect, useState, useCallback } from 'react';
import { Clock, RefreshCw } from 'lucide-react';

export default function CocinaPage() {
  const { token } = useAuth();
  const [mesas, setMesas] = useState<any[]>([]);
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
          ords.forEach((o: any) => allOrdenes.push({ ...o, mesa }));
        } catch { /* skip */ }
      }

      setMesas(mesasData);
      setOrdenes(allOrdenes);
      setLastUpdate(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 15000); // Polling cada 15s
    return () => clearInterval(interval);
  }, [loadData]);

  if (loading) {
    return <div style={{ padding: '2rem', color: 'var(--text-muted)' }}>Cargando cocina...</div>;
  }

  return (
    <div style={{ padding: '1.5rem', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '1.5rem',
      }}>
        <div>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Vista de Cocina</h1>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Ultima actualizacion: {lastUpdate.toLocaleTimeString('es-MX')}
          </p>
        </div>
        <button className="btn btn-secondary" onClick={loadData}>
          <RefreshCw size={16} />
          Actualizar
        </button>
      </div>

      {/* Ordenes como tarjetas */}
      {ordenes.length === 0 ? (
        <div style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'column',
          gap: '0.5rem',
          color: 'var(--text-muted)',
        }}>
          <Clock size={48} style={{ opacity: 0.3 }} />
          <p style={{ fontSize: '1rem' }}>Sin ordenes pendientes</p>
          <p style={{ fontSize: '0.8125rem' }}>Las nuevas ordenes aparecen aqui automaticamente</p>
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: '1rem',
          alignContent: 'start',
          flex: 1,
          overflow: 'auto',
        }}>
          {ordenes.map((orden) => {
            const minutos = Math.round(
              (Date.now() - new Date(orden.createdAt).getTime()) / 60000
            );
            const urgente = minutos > 15;

            return (
              <div
                key={String(orden.id)}
                className="card"
                style={{
                  borderColor: urgente ? 'var(--danger)' : 'var(--border)',
                  borderWidth: urgente ? '2px' : '1px',
                }}
              >
                {/* Header de la orden */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '0.75rem',
                  paddingBottom: '0.75rem',
                  borderBottom: '1px solid var(--border)',
                }}>
                  <div style={{ fontWeight: 700, fontSize: '1.125rem' }}>
                    Mesa {orden.mesa?.numeroMesa}
                  </div>
                  <div style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    color: urgente ? 'var(--danger)' : 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}>
                    <Clock size={12} />
                    {minutos} min
                  </div>
                </div>

                {/* Items */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
                  {orden.detalles?.map((d: any, i: number) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '0.375rem 0',
                        fontSize: '0.875rem',
                      }}
                    >
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <span style={{
                          fontWeight: 700,
                          color: 'var(--accent)',
                          minWidth: '1.5rem',
                        }}>
                          {d.cantidad}x
                        </span>
                        <span style={{ color: 'var(--text-primary)' }}>
                          {d.producto?.nombre || `Producto #${d.productoId}`}
                        </span>
                      </div>
                      {d.notas && (
                        <span style={{
                          fontSize: '0.75rem',
                          color: 'var(--warning)',
                          fontStyle: 'italic',
                        }}>
                          {d.notas}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Folio */}
                <div style={{
                  marginTop: '0.75rem',
                  paddingTop: '0.5rem',
                  borderTop: '1px solid var(--border)',
                  fontSize: '0.6875rem',
                  color: 'var(--text-muted)',
                }}>
                  {orden.folio}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
