'use client';

import { useAuth } from '@/lib/auth-context';
import {
  api,
  Zona,
  PersonalInfo,
  RolInfo,
  TurnoInfo,
  BillingStatusResponse,
  BillingInterval,
} from '@/lib/api';
import { useEffect, useState, useCallback } from 'react';
import {
  Users,
  MapPin,
  Shield,
  Wallet,
  CreditCard,
  Check,
  ExternalLink,
  RefreshCw,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatMXN } from '@/lib/utils';
import { toast } from 'sonner';

type ConfigTab = 'turnos' | 'zonas' | 'personal' | 'roles' | 'billing';

export default function ConfiguracionPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<ConfigTab>('turnos');
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [personal, setPersonal] = useState<PersonalInfo[]>([]);
  const [roles, setRoles] = useState<RolInfo[]>([]);
  const [turnoActivo, setTurnoActivo] = useState<TurnoInfo | null>(null);
  const [ultimoCorte, setUltimoCorte] = useState<TurnoInfo | null>(null);
  const [billing, setBilling] = useState<BillingStatusResponse | null>(null);
  const [intervalo, setIntervalo] = useState<BillingInterval>('mensual');
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingNotice, setBillingNotice] = useState<'success' | 'canceled' | null>(null);
  const [montoApertura, setMontoApertura] = useState('500');
  const [efectivoContado, setEfectivoContado] = useState('');
  const [loading, setLoading] = useState(true);
  const [nuevaZonaNombre, setNuevaZonaNombre] = useState('');
  const [nuevaMesaForm, setNuevaMesaForm] = useState({
    numeroMesa: '',
    zonaId: 0,
    capacidad: '4',
  });

  const canViewBilling = user?.rol === 'admin' || user?.rol === 'gerente';
  const canManageBilling = user?.rol === 'admin';

  const cargarDatos = useCallback(async () => {
    if (!user) return;
    try {
      const [z, p, r, t, b] = await Promise.all([
        api.configuracion.zonas().catch(() => []),
        api.configuracion.personal().catch(() => []),
        api.configuracion.roles().catch(() => []),
        api.configuracion.turnos.activo().catch(() => null),
        canViewBilling ? api.billing.status().catch(() => null) : Promise.resolve(null),
      ]);
      setZonas(z);
      if (z.length > 0) {
        setNuevaMesaForm((prev) => ({ ...prev, zonaId: prev.zonaId || z[0].id }));
      }
      setPersonal(p);
      setRoles(r);
      setTurnoActivo(t);
      if (b) {
        setBilling(b);
        if (b.intervalo === 'anual' || b.intervalo === 'mensual') {
          setIntervalo(b.intervalo);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [user, canViewBilling]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void cargarDatos();
    }, 0);
    return () => clearTimeout(timer);
  }, [cargarDatos]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    const billingParam = params.get('billing') || params.get('checkout');

    if (requestedTab === 'billing' || billingParam === 'success' || billingParam === 'canceled') {
      const tabTimer = setTimeout(() => {
        setTab('billing');
        if (billingParam === 'success') {
          setBillingNotice('success');
        } else if (billingParam === 'canceled') {
          setBillingNotice('canceled');
        }
      }, 0);

      if (billingParam === 'success') {
        let attempts = 0;
        const pollInterval = setInterval(async () => {
          attempts += 1;
          try {
            const fresh = await api.billing.status();
            setBilling(fresh);
            window.dispatchEvent(new Event('billing:updated'));
            if (fresh.estadoEfectivo === 'ACTIVE' || attempts >= 5) {
              clearInterval(pollInterval);
            }
          } catch {
            if (attempts >= 5) clearInterval(pollInterval);
          }
        }, 2000);

        return () => {
          clearTimeout(tabTimer);
          clearInterval(pollInterval);
        };
      }

      return () => clearTimeout(tabTimer);
    }
  }, []);

  const handleAbrirTurno = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const nuevo = await api.configuracion.turnos.abrir(Number(montoApertura) || 0);
      setTurnoActivo(nuevo);
      setUltimoCorte(null);
      toast.success('Turno abierto correctamente');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo abrir el turno';
      toast.error(msg);
    }
  };

  const handleCerrarTurno = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!turnoActivo) return;
    try {
      const cerrado = await api.configuracion.turnos.cerrar(
        turnoActivo.id,
        Number(efectivoContado) || 0,
      );
      setTurnoActivo(null);
      setUltimoCorte(cerrado);
      setEfectivoContado('');
      toast.success('Turno cerrado y corte Z generado');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cerrar el turno';
      toast.error(msg);
    }
  };

  const handleCheckout = async (plan: 'ESENCIAL' | 'PRO') => {
    setBillingLoading(true);
    try {
      const res = await api.billing.checkout({ plan, intervalo });
      if (res.url) {
        window.location.assign(res.url);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar el checkout de Stripe';
      toast.error(msg);
    } finally {
      setBillingLoading(false);
    }
  };

  const handlePortal = async () => {
    setBillingLoading(true);
    try {
      const res = await api.billing.portal();
      if (res.url) {
        window.location.assign(res.url);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo abrir el portal de facturación';
      toast.error(msg);
    } finally {
      setBillingLoading(false);
    }
  };

  const handleCrearZonaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaZonaNombre.trim()) return;
    try {
      await api.configuracion.crearZona({
        nombre: nuevaZonaNombre.trim(),
        orden: zonas.length + 1,
      });
      setNuevaZonaNombre('');
      toast.success('Zona agregada correctamente');
      await cargarDatos();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al crear zona');
    }
  };

  const handleEliminarZonaConfig = async (zonaId: number, nombre: string) => {
    try {
      await api.configuracion.eliminarZona(zonaId);
      toast.success(`Zona "${nombre}" eliminada`);
      await cargarDatos();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar la zona');
    }
  };

  const handleCrearMesaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaMesaForm.numeroMesa.trim() || !nuevaMesaForm.zonaId) return;
    try {
      await api.configuracion.crearMesa({
        numeroMesa: nuevaMesaForm.numeroMesa.trim(),
        zonaId: Number(nuevaMesaForm.zonaId),
        capacidad: Number(nuevaMesaForm.capacidad) || 4,
      });
      setNuevaMesaForm((prev) => ({ ...prev, numeroMesa: '' }));
      toast.success('Mesa agregada correctamente');
      await cargarDatos();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al crear mesa');
    }
  };

  const handleEliminarMesaConfig = async (mesaId: number, numeroMesa: string) => {
    try {
      await api.configuracion.eliminarMesa(mesaId);
      toast.success(`Mesa ${numeroMesa} eliminada`);
      await cargarDatos();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar la mesa');
    }
  };

  const tabs = [
    { key: 'turnos' as const, label: 'Turno y Caja', icon: Wallet },
    { key: 'zonas' as const, label: 'Zonas y Mesas', icon: MapPin },
    { key: 'personal' as const, label: 'Personal', icon: Users },
    { key: 'roles' as const, label: 'Roles', icon: Shield },
    ...(canViewBilling
      ? [{ key: 'billing' as const, label: 'Plan y Facturación', icon: CreditCard }]
      : []),
  ];

  return (
    <div style={{ padding: '1.5rem' }}>
      <h1 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '1.5rem' }}>
        Configuración, Turnos y Suscripción
      </h1>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.25rem',
          marginBottom: '1.5rem',
          borderBottom: '1px solid var(--border)',
          paddingBottom: '0',
        }}
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.625rem 1rem',
              fontSize: '0.8125rem',
              fontWeight: tab === t.key ? 600 : 400,
              color: tab === t.key ? 'var(--accent)' : 'var(--text-secondary)',
              background: 'none',
              border: 'none',
              borderBottomWidth: '2px',
              borderBottomStyle: 'solid',
              borderBottomColor: tab === t.key ? 'var(--accent)' : 'transparent',
              cursor: 'pointer',
              marginBottom: '-1px',
            }}
          >
            <t.icon size={16} />
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ color: 'var(--text-muted)' }}>Cargando...</div>
      ) : (
        <>
          {tab === 'turnos' && (
            <div style={{ display: 'grid', gap: '1rem', maxWidth: '560px' }}>
              {turnoActivo ? (
                <div className="card">
                  <h3 style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
                    Turno Activo #{turnoActivo.id}
                  </h3>
                  <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                    Fondo inicial: <strong>{formatMXN(turnoActivo.montoApertura)}</strong>
                  </p>
                  <form onSubmit={handleCerrarTurno} style={{ display: 'grid', gap: '0.75rem' }}>
                    <label style={{ fontSize: '0.8125rem', fontWeight: 500 }}>
                      Efectivo contado en arqueo ciego (MXN)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={efectivoContado}
                      onChange={(e) => setEfectivoContado(e.target.value)}
                      placeholder="0.00"
                      className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm"
                    />
                    <button type="submit" className="btn btn-primary">
                      Cerrar Turno (Corte Z)
                    </button>
                  </form>
                </div>
              ) : (
                <div className="card">
                  <h3 style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Abrir Nuevo Turno</h3>
                  <form onSubmit={handleAbrirTurno} style={{ display: 'grid', gap: '0.75rem' }}>
                    <label style={{ fontSize: '0.8125rem', fontWeight: 500 }}>
                      Fondo inicial de caja (MXN)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={montoApertura}
                      onChange={(e) => setMontoApertura(e.target.value)}
                      className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm"
                    />
                    <button type="submit" className="btn btn-primary">
                      Abrir Turno
                    </button>
                  </form>
                </div>
              )}

              {ultimoCorte?.desgloseZ && (
                <div className="card">
                  <h3 style={{ fontWeight: 600, marginBottom: '0.75rem' }}>
                    Resumen Corte Z (Turno #{ultimoCorte.id})
                  </h3>
                  <div style={{ display: 'grid', gap: '0.375rem', fontSize: '0.875rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Efectivo Teórico:</span>
                      <strong>{formatMXN(ultimoCorte.desgloseZ.efectivoTeorico)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Efectivo Contado:</span>
                      <strong>{formatMXN(ultimoCorte.desgloseZ.efectivoContado)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Diferencia:</span>
                      <strong>{formatMXN(ultimoCorte.desgloseZ.diferencia)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Ventas Efectivo:</span>
                      <span>{formatMXN(ultimoCorte.desgloseZ.ventasEfectivo)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Ventas Tarjeta:</span>
                      <span>{formatMXN(ultimoCorte.desgloseZ.ventasTarjeta)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Ventas Transferencia:</span>
                      <span>{formatMXN(ultimoCorte.desgloseZ.ventasTransferencia)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Propinas:</span>
                      <span>{formatMXN(ultimoCorte.desgloseZ.propinas)}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'zonas' && (
            <div className="space-y-6">
              {/* Barra superior de acciones rápidas para Zonas y Mesas */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <form onSubmit={handleCrearZonaConfig} className="card space-y-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Plus size={15} /> Agregar Nueva Zona
                  </h3>
                  <div className="flex gap-2">
                    <input
                      required
                      value={nuevaZonaNombre}
                      onChange={(e) => setNuevaZonaNombre(e.target.value)}
                      placeholder="Ej. Terraza, Salón, Jardín..."
                      className="input flex-1"
                    />
                    <button type="submit" className="btn btn-primary text-xs shrink-0">
                      Crear Zona
                    </button>
                  </div>
                </form>

                <form onSubmit={handleCrearMesaConfig} className="card space-y-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Plus size={15} /> Agregar Nueva Mesa
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <select
                      value={nuevaMesaForm.zonaId}
                      onChange={(e) =>
                        setNuevaMesaForm({ ...nuevaMesaForm, zonaId: Number(e.target.value) })
                      }
                      className="input"
                    >
                      {zonas.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.nombre}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      value={nuevaMesaForm.numeroMesa}
                      onChange={(e) =>
                        setNuevaMesaForm({ ...nuevaMesaForm, numeroMesa: e.target.value })
                      }
                      placeholder="Clave (ej. T-04)"
                      className="input"
                    />
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={nuevaMesaForm.capacidad}
                      onChange={(e) =>
                        setNuevaMesaForm({ ...nuevaMesaForm, capacidad: e.target.value })
                      }
                      placeholder="Personas"
                      className="input"
                    />
                    <button type="submit" className="btn btn-primary text-xs">
                      Crear Mesa
                    </button>
                  </div>
                </form>
              </div>

              {zonas.map((zona) => (
                <div key={zona.id} className="card" style={{ marginBottom: '1rem' }}>
                  <div className="flex items-center justify-between mb-3">
                    <h3 style={{ fontWeight: 600 }}>{zona.nombre}</h3>
                    <button
                      type="button"
                      onClick={() => void handleEliminarZonaConfig(zona.id, zona.nombre)}
                      className="flex items-center gap-1 rounded-lg bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-300 hover:bg-red-500/25"
                    >
                      <Trash2 size={13} /> Eliminar zona {zona.nombre}
                    </button>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(115px, 1fr))',
                      gap: '0.5rem',
                    }}
                  >
                    {zona.mesas?.map((mesa) => (
                      <div
                        key={mesa.id}
                        className="relative group"
                        style={{
                          padding: '0.625rem 0.5rem',
                          borderRadius: '0.5rem',
                          backgroundColor: 'var(--bg-tertiary)',
                          textAlign: 'center',
                          fontSize: '0.8125rem',
                        }}
                      >
                        <div style={{ fontWeight: 600 }}>{mesa.numeroMesa}</div>
                        <div
                          style={{
                            fontSize: '0.6875rem',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {mesa.capacidad} personas
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleEliminarMesaConfig(mesa.id, mesa.numeroMesa)}
                          className="mt-1.5 inline-flex items-center gap-1 rounded bg-red-500/15 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-500/30"
                        >
                          <Trash2 size={10} /> Quitar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'personal' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['Nombre', 'Usuario', 'Rol', 'Estado'].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: '0.75rem 1rem',
                          textAlign: 'left',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {personal.map((p) => (
                    <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.875rem', fontWeight: 500 }}>
                        {p.nombreCompleto}
                      </td>
                      <td
                        style={{
                          padding: '0.75rem 1rem',
                          fontSize: '0.875rem',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {p.username}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'rgba(99, 102, 241, 0.1)',
                            color: 'var(--accent)',
                          }}
                        >
                          {p.rol?.nombre}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span
                          className="badge"
                          style={{
                            backgroundColor: p.activo
                              ? 'rgba(34, 197, 94, 0.1)'
                              : 'rgba(239, 68, 68, 0.1)',
                            color: p.activo ? 'var(--success)' : 'var(--danger)',
                          }}
                        >
                          {p.activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'roles' && (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              {roles.map((rol) => (
                <div key={rol.id} className="card">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.5rem',
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 600,
                        textTransform: 'capitalize',
                        fontSize: '0.9375rem',
                      }}
                    >
                      {rol.nombre}
                    </span>
                    {rol.esSistema && (
                      <span
                        className="badge"
                        style={{
                          backgroundColor: 'rgba(245, 158, 11, 0.1)',
                          color: 'var(--warning)',
                        }}
                      >
                        Sistema
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.375rem',
                    }}
                  >
                    {rol.permisos?.map((p) => (
                      <span
                        key={p}
                        style={{
                          padding: '0.125rem 0.5rem',
                          borderRadius: '0.25rem',
                          backgroundColor: 'var(--bg-tertiary)',
                          fontSize: '0.6875rem',
                          color: 'var(--text-secondary)',
                          fontFamily: 'monospace',
                        }}
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'billing' && billing && (
            <div className="space-y-6">
              {billingNotice === 'success' && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200 flex items-center justify-between">
                  <div>
                    <strong>¡Suscripción confirmada!</strong> Estamos sincronizando el estado de tu cuenta con Stripe.
                  </div>
                  <button
                    type="button"
                    onClick={() => void cargarDatos()}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
                  >
                    <RefreshCw size={14} /> Actualizar estado
                  </button>
                </div>
              )}

              {billingNotice === 'canceled' && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
                  El proceso de pago en Stripe fue cancelado. No se realizó ningún cargo.
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="card lg:col-span-2 flex flex-col justify-between gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span className="text-xs uppercase tracking-wider text-muted-foreground">
                        Plan Actual
                      </span>
                      <div className="mt-1 flex items-center gap-3">
                        <h2 className="text-2xl font-bold text-foreground">
                          Plan {billing.plan}
                        </h2>
                        <span className="rounded-full bg-indigo-500/20 px-3 py-0.5 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/30">
                          {billing.estadoEfectivo}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {billing.estadoEfectivo === 'TRIALING' && billing.trialEndsAt
                          ? `Fin de prueba gratuita: ${new Date(billing.trialEndsAt).toLocaleDateString('es-MX')} (${billing.diasRestantesTrial} días restantes)`
                          : billing.currentPeriodEnd
                            ? `Próxima renovación: ${new Date(billing.currentPeriodEnd).toLocaleDateString('es-MX')}`
                            : 'Suscripción administrada vía Stripe'}
                      </p>
                    </div>

                    {canManageBilling && billing.stripeCustomerId && (
                      <button
                        type="button"
                        disabled={billingLoading}
                        onClick={() => void handlePortal()}
                        className="btn btn-secondary flex items-center gap-2 text-xs"
                      >
                        <ExternalLink size={14} />
                        Administrar en Portal Stripe
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2">
                    <UsageBar
                      label="Usuarios activos"
                      actual={billing.uso.usuariosActivos}
                      maximo={billing.limites.maxUsuarios}
                    />
                    <UsageBar
                      label="Mesas configuradas"
                      actual={billing.uso.mesasActivas}
                      maximo={billing.limites.maxMesas}
                    />
                  </div>
                </div>

                <div className="card flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Intervalo de Facturación
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Elige facturación mensual o anual para tu restaurante.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-black/40 p-1.5 ring-1 ring-white/10">
                    <button
                      type="button"
                      onClick={() => setIntervalo('mensual')}
                      className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                        intervalo === 'mensual'
                          ? 'bg-indigo-600 text-white shadow'
                          : 'text-muted-foreground hover:text-white'
                      }`}
                    >
                      Mensual
                    </button>
                    <button
                      type="button"
                      onClick={() => setIntervalo('anual')}
                      className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                        intervalo === 'anual'
                          ? 'bg-indigo-600 text-white shadow'
                          : 'text-muted-foreground hover:text-white'
                      }`}
                    >
                      Anual (-16%)
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {billing.catalogoPlanes.map((planItem) => {
                  const isCurrent = billing.plan === planItem.id;
                  return (
                    <div
                      key={planItem.id}
                      className={`card flex flex-col justify-between gap-4 border ${
                        isCurrent ? 'border-indigo-500/60 ring-1 ring-indigo-500/40' : 'border-white/10'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className="text-lg font-bold text-foreground">{planItem.nombre}</h3>
                          {isCurrent && (
                            <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
                              Plan actual
                            </span>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                          {planItem.descripcion}
                        </p>

                        <ul className="mt-4 space-y-2 text-xs text-foreground">
                          <li className="flex items-center gap-2">
                            <Check size={14} className="text-emerald-400 shrink-0" />
                            <span>
                              Hasta{' '}
                              <strong>
                                {planItem.id === 'ENTERPRISE'
                                  ? 'Ilimitados'
                                  : planItem.limites.maxUsuarios}
                              </strong>{' '}
                              usuarios activos
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check size={14} className="text-emerald-400 shrink-0" />
                            <span>
                              Hasta{' '}
                              <strong>
                                {planItem.id === 'ENTERPRISE'
                                  ? 'Ilimitadas'
                                  : planItem.limites.maxMesas}
                              </strong>{' '}
                              mesas activas
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check
                              size={14}
                              className={
                                planItem.features.inventario
                                  ? 'text-emerald-400 shrink-0'
                                  : 'text-zinc-600 shrink-0'
                              }
                            />
                            <span
                              className={
                                planItem.features.inventario ? '' : 'text-muted-foreground line-through'
                              }
                            >
                              Inventario, recetas y costo promedio
                            </span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check
                              size={14}
                              className={
                                planItem.features.reportes_avanzados
                                  ? 'text-emerald-400 shrink-0'
                                  : 'text-zinc-600 shrink-0'
                              }
                            />
                            <span
                              className={
                                planItem.features.reportes_avanzados
                                  ? ''
                                  : 'text-muted-foreground line-through'
                              }
                            >
                              Reportes de Food Cost y mermas
                            </span>
                          </li>
                        </ul>
                      </div>

                      <div>
                        {planItem.id === 'ENTERPRISE' ? (
                          <a
                            href="mailto:ventas@gastromanager.mx?subject=Solicitud%20Plan%20Enterprise"
                            className="btn btn-secondary w-full text-center text-xs"
                          >
                            Contactar a Ventas
                          </a>
                        ) : canManageBilling ? (
                          <button
                            type="button"
                            disabled={billingLoading}
                            onClick={() => void handleCheckout(planItem.id as 'ESENCIAL' | 'PRO')}
                            className="btn btn-primary w-full text-xs"
                          >
                            {isCurrent && billing.estadoEfectivo === 'ACTIVE'
                              ? `Cambiar a ${intervalo}`
                              : `Activar Plan ${planItem.nombre} (${intervalo})`}
                          </button>
                        ) : (
                          <div className="text-center text-[11px] text-muted-foreground">
                            Solo el administrador puede modificar la suscripción
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function UsageBar({
  label,
  actual,
  maximo,
}: {
  label: string;
  actual: number;
  maximo: number;
}) {
  const pct = maximo > 0 ? Math.min(100, Math.round((actual / maximo) * 100)) : 0;
  const nearLimit = pct >= 80;
  return (
    <div className="rounded-xl bg-black/30 p-3 ring-1 ring-white/10">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="font-semibold text-foreground">
          {actual} / {maximo >= 999 ? '∞' : maximo}
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-all ${
            nearLimit ? 'bg-amber-400' : 'bg-indigo-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
