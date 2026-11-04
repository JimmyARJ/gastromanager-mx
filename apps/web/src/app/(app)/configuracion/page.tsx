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
  ImpresoraItem,
  RuteoEstacionesResponse,
  PrintJobItem,
  PrintAgentItem,
  EmparejamientoAgenteResponse,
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
  Pencil,
  UserPlus,
  X,
  Lock,
  KeyRound,
  Printer,
  Wifi,
  Usb,
  Cpu,
  Copy,
  AlertCircle,
} from 'lucide-react';
import { formatMXN, formatMontoInputMX, parseMontoMX } from '@/lib/utils';
import { toast } from 'sonner';

type ConfigTab = 'turnos' | 'zonas' | 'impresoras' | 'personal' | 'roles' | 'billing';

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
  const [forzarCierre, setForzarCierre] = useState(false);
  const [loading, setLoading] = useState(true);
  const [nuevaZonaNombre, setNuevaZonaNombre] = useState('');
  const [nuevaMesaForm, setNuevaMesaForm] = useState({
    numeroMesa: '',
    zonaId: 0,
    capacidad: '4',
  });

  // Estados para gestión de Personal
  const [isAgregandoPersonal, setIsAgregandoPersonal] = useState(false);
  const [nuevoPersonal, setNuevoPersonal] = useState({
    nombreCompleto: '',
    username: '',
    password: '',
    pin: '',
    rolId: 0,
  });
  const [editingPersonal, setEditingPersonal] = useState<PersonalInfo | null>(null);
  const [editPersonalForm, setEditPersonalForm] = useState({
    nombreCompleto: '',
    username: '',
    password: '',
    pin: '',
    rolId: 0,
    activo: true,
  });

  const canViewBilling = user?.rol === 'admin' || user?.rol === 'gerente';
  const canManageBilling = user?.rol === 'admin';
  const canConfigurePrinters = user?.rol === 'admin' || user?.rol === 'gerente';

  // Estados para Impresoras, Ruteo, Agentes y Trabajos (Sprint 3)
  const [impresoras, setImpresoras] = useState<ImpresoraItem[]>([]);
  const [ruteoData, setRuteoData] = useState<RuteoEstacionesResponse | null>(null);
  const [asignacionesRuteo, setAsignacionesRuteo] = useState<Record<number, number | null>>({});
  const [impresionAutoComanda, setImpresionAutoComanda] = useState(true);
  const [printJobs, setPrintJobs] = useState<PrintJobItem[]>([]);
  const [agentes, setAgentes] = useState<PrintAgentItem[]>([]);
  const [impresorasError, setImpresorasError] = useState<string | null>(null);
  const [guardandoImpresora, setGuardandoImpresora] = useState(false);
  const [nuevaImpresora, setNuevaImpresora] = useState<{
    nombre: string;
    tipo: 'cocina' | 'barra' | 'caja';
    conexion: 'red' | 'usb' | 'simulador';
    ipAddress: string;
    puerto: string;
    usbDispositivo: string;
    anchoMm: 58 | 80;
    esPredeterminada: boolean;
  }>({
    nombre: '',
    tipo: 'cocina',
    conexion: 'red',
    ipAddress: '192.168.1.50',
    puerto: '9100',
    usbDispositivo: '',
    anchoMm: 80,
    esPredeterminada: false,
  });
  const [wizardOpen, setWizardOpen] = useState(false);
  const [nuevoAgenteNombre, setNuevoAgenteNombre] = useState('PC Caja Principal');
  const [emparejamientoGenerado, setEmparejamientoGenerado] =
    useState<EmparejamientoAgenteResponse | null>(null);

  const cargarImpresoras = useCallback(async () => {
    if (!user) return;
    try {
      const [imps, rut, jbs, ags] = await Promise.all([
        api.impresion.impresoras(),
        api.impresion.ruteo(),
        api.impresion.jobs(),
        api.impresion.agentes(),
      ]);
      setImpresoras(imps);
      setRuteoData(rut);
      setImpresionAutoComanda(rut.impresionAutoComanda);
      const mapAsig: Record<number, number | null> = {};
      for (const c of rut.categorias) {
        mapAsig[c.id] = c.impresoraId ?? null;
      }
      setAsignacionesRuteo(mapAsig);
      setPrintJobs(jbs);
      setAgentes(ags);
      setImpresorasError(null);
    } catch (err: unknown) {
      setImpresorasError(
        err instanceof Error ? err.message : 'No se pudo cargar la configuración de impresoras',
      );
    }
  }, [user]);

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
      void cargarImpresoras();
      setZonas(z);
      if (z.length > 0) {
        setNuevaMesaForm((prev) => ({ ...prev, zonaId: prev.zonaId || z[0].id }));
      }
      setPersonal(p);
      setRoles(r);
      if (r.length > 0) {
        setNuevoPersonal((prev) => ({ ...prev, rolId: prev.rolId || r[0].id }));
      }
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
  }, [user, canViewBilling, cargarImpresoras]);

  // Suscripción en vivo por SSE para estado de impresoras, agentes y trabajos de impresión
  useEffect(() => {
    if (!user) return;
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/realtime/stream', { withCredentials: true });
      es.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as { type?: string };
          if (parsed.type && parsed.type.startsWith('print.')) {
            void cargarImpresoras();
          }
        } catch {
          void cargarImpresoras();
        }
      };
    } catch {
      // Fallback silencioso si EventSource no está disponible
    }
    return () => {
      if (es) es.close();
    };
  }, [user, cargarImpresoras]);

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
      const nuevo = await api.configuracion.turnos.abrir(parseMontoMX(montoApertura));
      setTurnoActivo(nuevo);
      setUltimoCorte(null);
      toast.success('Turno abierto correctamente');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo abrir el turno';
      toast.error(msg);
    }
  };

  const handleCerrarTurno = async (e: React.FormEvent, forzar = false) => {
    e.preventDefault();
    if (!turnoActivo) return;
    try {
      const cerrado = await api.configuracion.turnos.cerrar(
        turnoActivo.id,
        parseMontoMX(efectivoContado),
        forzar,
        forzar ? 'Cierre forzado con órdenes pendientes desde panel de configuración' : undefined,
      );
      setTurnoActivo(null);
      setUltimoCorte(cerrado);
      setEfectivoContado('');
      setForzarCierre(false);
      toast.success('Turno cerrado y corte Z generado');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cerrar el turno';
      if (msg.includes('ORDENES_ABIERTAS')) {
        setForzarCierre(true);
        toast.error(
          'Hay órdenes abiertas en este turno. Puedes forzar el cierre con tu rol administrativo.',
        );
      } else {
        toast.error(msg);
      }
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

  const handleCrearPersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !nuevoPersonal.nombreCompleto.trim() ||
      !nuevoPersonal.username.trim() ||
      !nuevoPersonal.password
    ) {
      toast.error('Nombre, usuario y contraseña son obligatorios');
      return;
    }
    if (nuevoPersonal.password.length < 8) {
      toast.error('La contraseña debe tener al menos 8 caracteres');
      return;
    }
    if (nuevoPersonal.pin && (nuevoPersonal.pin.length < 4 || nuevoPersonal.pin.length > 6)) {
      toast.error('El PIN debe tener entre 4 y 6 dígitos');
      return;
    }

    try {
      await api.configuracion.crearPersonal({
        nombreCompleto: nuevoPersonal.nombreCompleto.trim(),
        username: nuevoPersonal.username.trim().toLowerCase(),
        password: nuevoPersonal.password,
        rolId: Number(nuevoPersonal.rolId || roles[0]?.id),
        pin: nuevoPersonal.pin.trim() ? nuevoPersonal.pin.trim() : undefined,
      });

      toast.success(`Personal "${nuevoPersonal.nombreCompleto}" creado exitosamente`);
      setIsAgregandoPersonal(false);
      setNuevoPersonal({
        nombreCompleto: '',
        username: '',
        password: '',
        pin: '',
        rolId: roles[0]?.id ?? 0,
      });
      await cargarDatos();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear el personal';
      toast.error(msg);
    }
  };

  const handleStartEditPersonal = (p: PersonalInfo) => {
    setEditingPersonal(p);
    setIsAgregandoPersonal(false);
    setEditPersonalForm({
      nombreCompleto: p.nombreCompleto,
      username: p.username,
      password: '',
      pin: '',
      rolId: p.rol?.id || (roles[0]?.id ?? 0),
      activo: p.activo,
    });
  };

  const handleActualizarPersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPersonal) return;
    if (!editPersonalForm.nombreCompleto.trim() || !editPersonalForm.username.trim()) {
      toast.error('Nombre y usuario son obligatorios');
      return;
    }
    if (editPersonalForm.password && editPersonalForm.password.length < 8) {
      toast.error('La nueva contraseña debe tener al menos 8 caracteres');
      return;
    }
    if (
      editPersonalForm.pin &&
      (editPersonalForm.pin.length < 4 || editPersonalForm.pin.length > 6)
    ) {
      toast.error('El nuevo PIN debe tener entre 4 y 6 dígitos');
      return;
    }

    try {
      await api.configuracion.actualizarPersonal(editingPersonal.id, {
        nombreCompleto: editPersonalForm.nombreCompleto.trim(),
        username: editPersonalForm.username.trim().toLowerCase(),
        rolId: Number(editPersonalForm.rolId),
        activo: editPersonalForm.activo,
        password: editPersonalForm.password.trim() ? editPersonalForm.password.trim() : undefined,
        pin: editPersonalForm.pin.trim() ? editPersonalForm.pin.trim() : undefined,
      });

      toast.success(`Personal "${editPersonalForm.nombreCompleto}" actualizado`);
      setEditingPersonal(null);
      await cargarDatos();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar el personal';
      toast.error(msg);
    }
  };

  const handleEliminarPersonal = async (id: number | string, nombre: string, username: string) => {
    if (user?.username === username) {
      toast.error('No puedes eliminar tu propia cuenta en sesión');
      return;
    }

    const confirmar = window.confirm(
      `¿Estás seguro de que deseas dar de baja a "${nombre}" (@${username})?`,
    );
    if (!confirmar) return;

    try {
      await api.configuracion.eliminarPersonal(id);
      toast.success(`Personal "${nombre}" dado de baja`);
      await cargarDatos();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo dar de baja al personal';
      toast.error(msg);
    }
  };

  const handleCrearImpresora = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaImpresora.nombre.trim()) return;
    setGuardandoImpresora(true);
    try {
      await api.impresion.crearImpresora({
        nombre: nuevaImpresora.nombre.trim(),
        tipo: nuevaImpresora.tipo,
        conexion: nuevaImpresora.conexion,
        ipAddress: nuevaImpresora.conexion === 'red' ? nuevaImpresora.ipAddress.trim() : undefined,
        puerto:
          nuevaImpresora.conexion === 'red' ? Number(nuevaImpresora.puerto) || 9100 : undefined,
        usbDispositivo:
          nuevaImpresora.conexion === 'usb' ? nuevaImpresora.usbDispositivo.trim() : undefined,
        anchoMm: nuevaImpresora.anchoMm,
        esPredeterminada: nuevaImpresora.esPredeterminada,
        activa: true,
      });
      toast.success(`Impresora "${nuevaImpresora.nombre.trim()}" registrada`);
      setNuevaImpresora((prev) => ({ ...prev, nombre: '', esPredeterminada: false }));
      await cargarImpresoras();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al registrar impresora');
    } finally {
      setGuardandoImpresora(false);
    }
  };

  const handleToggleImpresoraActiva = async (imp: ImpresoraItem) => {
    try {
      await api.impresion.actualizarImpresora(imp.id, { activa: !imp.activa });
      toast.success(`Impresora "${imp.nombre}" ${!imp.activa ? 'activada' : 'desactivada'}`);
      await cargarImpresoras();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al actualizar impresora');
    }
  };

  const handleEliminarImpresora = async (imp: ImpresoraItem) => {
    try {
      await api.impresion.eliminarImpresora(imp.id);
      toast.success(`Impresora "${imp.nombre}" eliminada`);
      await cargarImpresoras();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar la impresora');
    }
  };

  const handlePruebaImpresora = async (imp: ImpresoraItem) => {
    try {
      await api.impresion.pruebaImpresora(imp.id);
      toast.success(`Página de prueba enviada a la cola de "${imp.nombre}" (${imp.anchoMm} mm)`);
      await cargarImpresoras();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al encolar prueba de impresión');
    }
  };

  const handleGuardarRuteo = async () => {
    setGuardandoImpresora(true);
    try {
      const asignaciones = Object.entries(asignacionesRuteo).map(([catId, impId]) => ({
        categoriaId: Number(catId),
        impresoraId: impId,
      }));
      await api.impresion.actualizarRuteo({
        impresionAutoComanda,
        asignaciones,
      });
      toast.success('Ruteo por estación e impresión automática actualizados');
      await cargarImpresoras();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al guardar ruteo');
    } finally {
      setGuardandoImpresora(false);
    }
  };

  const handleGenerarCodigoAgente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoAgenteNombre.trim()) return;
    try {
      const res = await api.impresion.crearEmparejamientoAgente(nuevoAgenteNombre.trim());
      setEmparejamientoGenerado(res);
      toast.success('Código de emparejamiento de un solo uso generado');
      await cargarImpresoras();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al generar emparejamiento');
    }
  };

  const handleRevocarAgente = async (ag: PrintAgentItem) => {
    try {
      await api.impresion.revocarAgente(ag.id);
      toast.success(`Credencial del agente "${ag.nombre}" revocada`);
      await cargarImpresoras();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error al revocar agente');
    }
  };

  const handleImprimirCorteZ = async (turnoId: number, esReimpresion: boolean) => {
    try {
      if (esReimpresion) {
        await api.impresion.reimprimir({
          tipo: 'CORTE',
          turnoId,
          motivo: 'Reimpresión de corte Z desde panel de configuración',
        });
        toast.success('Reimpresión de Corte Z enviada a impresora de caja (auditada)');
      } else {
        await api.impresion.imprimirCorte(turnoId);
        toast.success('Corte Z enviado a impresora de caja');
      }
      await cargarImpresoras();
    } catch {
      toast.info('Sin impresora de caja activa: abriendo diálogo de impresión del navegador');
      window.print();
    }
  };

  const tabs = [
    { key: 'turnos' as const, label: 'Turno y Caja', icon: Wallet },
    { key: 'zonas' as const, label: 'Zonas y Mesas', icon: MapPin },
    { key: 'impresoras' as const, label: 'Impresoras', icon: Printer },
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
                <div className="card space-y-4">
                  <div>
                    <h3 style={{ fontWeight: 600, marginBottom: '0.25rem' }}>
                      Turno Activo #{turnoActivo.id}
                    </h3>
                    <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                      Fondo inicial: <strong>{formatMXN(turnoActivo.montoApertura)}</strong>
                    </p>
                  </div>

                  <form onSubmit={(e) => void handleCerrarTurno(e, false)} className="space-y-3">
                    <label className="block text-xs font-semibold text-zinc-300">
                      Efectivo contado en arqueo ciego (MXN)
                    </label>

                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={efectivoContado}
                        onChange={(e) => setEfectivoContado(formatMontoInputMX(e.target.value))}
                        placeholder="0 (ej. 1800 o 5,222)"
                        className="w-full rounded-xl border border-white/10 bg-black/40 pl-8 pr-4 py-3 text-lg font-bold text-foreground tracking-wide focus:border-indigo-500/50 focus:outline-none"
                      />
                    </div>

                    {/* Chips de denominaciones rápidas en pesos */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {[50, 100, 200, 500, 1000].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            const actual = parseMontoMX(efectivoContado);
                            setEfectivoContado(formatMontoInputMX(String(actual + val)));
                          }}
                          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-white/10"
                        >
                          +${val}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const actual = parseMontoMX(efectivoContado);
                          setEfectivoContado(formatMontoInputMX(String((actual + 0.5).toFixed(2))));
                        }}
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-white/10"
                      >
                        +50¢
                      </button>
                      {efectivoContado && (
                        <button
                          type="button"
                          onClick={() => setEfectivoContado('')}
                          className="rounded-lg px-2 py-1 text-xs text-red-400 hover:text-red-300"
                        >
                          Borrar
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary w-full py-2.5 text-sm font-semibold"
                    >
                      Cerrar Turno (Corte Z)
                    </button>

                    {forzarCierre && (
                      <div className="mt-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                        <p className="text-xs text-amber-200">
                          Hay órdenes abiertas en el restaurante. Si eres administrador o gerente,
                          puedes forzar el cierre del turno.
                        </p>
                        <button
                          type="button"
                          onClick={(e) => void handleCerrarTurno(e, true)}
                          className="w-full rounded-lg bg-amber-500 hover:bg-amber-400 py-2 text-xs font-bold text-black transition-colors"
                        >
                          Forzar Cierre de Turno
                        </button>
                      </div>
                    )}
                  </form>
                </div>
              ) : (
                <div className="card space-y-3">
                  <h3 style={{ fontWeight: 600 }}>Abrir Nuevo Turno</h3>
                  <form onSubmit={handleAbrirTurno} className="space-y-3">
                    <label className="block text-xs font-semibold text-zinc-300">
                      Fondo inicial de caja (MXN)
                    </label>

                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={montoApertura}
                        onChange={(e) => setMontoApertura(formatMontoInputMX(e.target.value))}
                        placeholder="500 (ej. 1800 o 1,800)"
                        className="w-full rounded-xl border border-white/10 bg-black/40 pl-8 pr-4 py-2.5 text-base font-bold text-foreground tracking-wide focus:border-indigo-500/50 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[300, 500, 1000, 1500].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setMontoApertura(formatMontoInputMX(String(val)))}
                          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-white/10"
                        >
                          ${val}
                        </button>
                      ))}
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary w-full py-2.5 text-sm font-semibold"
                    >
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

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() => void handleImprimirCorteZ(ultimoCorte.id, false)}
                      className="btn btn-primary inline-flex items-center gap-1.5 text-xs py-2 px-3 font-semibold"
                    >
                      <Printer size={14} /> Imprimir Corte Z
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleImprimirCorteZ(ultimoCorte.id, true)}
                      className="btn border border-white/15 bg-white/5 hover:bg-white/10 inline-flex items-center gap-1.5 text-xs py-2 px-3 font-medium text-zinc-200"
                    >
                      <RefreshCw size={13} /> Reimprimir Corte Z (Auditado)
                    </button>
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

          {tab === 'impresoras' && (
            <div className="space-y-6">
              {impresorasError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle size={16} className="text-red-400 shrink-0" />
                    <span>{impresorasError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void cargarImpresoras()}
                    className="rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-semibold hover:bg-red-500/30"
                  >
                    Reintentar
                  </button>
                </div>
              )}

              {/* 1. Agente Local de Impresión (Windows Service) y Asistente de Emparejamiento */}
              <div className="card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Cpu size={16} className="text-indigo-400" />
                      Agente Local de Impresión (PC de Caja Windows)
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Recibe comandas y tickets desde la nube o por LAN e imprime por TCP 9100 o USB
                      sin diálogo del navegador.
                    </p>
                  </div>

                  {canConfigurePrinters && (
                    <button
                      type="button"
                      onClick={() => {
                        setWizardOpen((v) => !v);
                        setEmparejamientoGenerado(null);
                      }}
                      className="btn btn-primary inline-flex items-center gap-1.5 text-xs py-2 px-3 font-semibold"
                    >
                      <Plus size={14} />
                      {wizardOpen ? 'Cerrar Asistente' : 'Emparejar PC de Caja'}
                    </button>
                  )}
                </div>

                {wizardOpen && canConfigurePrinters && (
                  <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                      Asistente de Emparejamiento con Código de Un Solo Uso
                    </h4>
                    <form onSubmit={handleGenerarCodigoAgente} className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        required
                        value={nuevoAgenteNombre}
                        onChange={(e) => setNuevoAgenteNombre(e.target.value)}
                        placeholder="Nombre del equipo (ej. PC Caja Principal)"
                        className="input flex-1 min-w-[220px] text-xs"
                      />
                      <button type="submit" className="btn btn-primary text-xs font-semibold">
                        Generar Código de Emparejamiento (15 min)
                      </button>
                    </form>

                    {emparejamientoGenerado && (
                      <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-emerald-200 font-semibold">
                            Código de un solo uso para &quot;{emparejamientoGenerado.nombre}&quot;:
                          </span>
                          <span className="text-[11px] text-zinc-400">
                            Expira:{' '}
                            {new Date(emparejamientoGenerado.expiraEn).toLocaleTimeString('es-MX')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <code className="rounded-lg bg-black/60 px-3 py-1.5 text-base font-bold tracking-widest text-emerald-300 font-mono border border-emerald-500/30">
                            {emparejamientoGenerado.codigo}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(emparejamientoGenerado.codigo);
                              toast.success('Código copiado al portapapeles');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                          >
                            <Copy size={13} /> Copiar
                          </button>
                        </div>
                        <p className="text-[11px] text-zinc-300">
                          Ejecuta en PowerShell como Administrador en la PC de caja Windows:
                        </p>
                        <pre className="overflow-x-auto rounded-lg bg-black/70 p-2 text-[11px] text-zinc-200 font-mono">
                          {`.\\apps\\print-agent\\scripts\\install-windows-service.ps1 -PairingCode "${emparejamientoGenerado.codigo}"`}
                        </pre>
                      </div>
                    )}
                  </div>
                )}

                {agentes.length === 0 ? (
                  <div className="rounded-xl border border-white/5 bg-black/20 p-4 text-xs text-zinc-400">
                    No hay agentes locales emparejados todavía. Si no hay agente activo, el sistema
                    usará automáticamente la impresión de respaldo del navegador (
                    <code>window.print()</code>).
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {agentes.map((ag) => {
                      const isActivo = ag.estado === 'ACTIVO';
                      const isRevocado = ag.estado === 'REVOCADO';
                      return (
                        <div
                          key={ag.id}
                          className="rounded-xl border border-white/10 bg-black/30 p-3 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-white">{ag.nombre}</span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  isActivo
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : isRevocado
                                      ? 'bg-red-500/20 text-red-300'
                                      : 'bg-amber-500/20 text-amber-300'
                                }`}
                              >
                                {ag.estado}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-400 mt-1">
                              {ag.ultimoSeen
                                ? `Último latido: ${new Date(ag.ultimoSeen).toLocaleString('es-MX')}`
                                : 'Sin conexión registrada aún'}
                            </div>
                          </div>
                          {canConfigurePrinters && ag.estado !== 'REVOCADO' && (
                            <button
                              type="button"
                              onClick={() => void handleRevocarAgente(ag)}
                              className="rounded-lg bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-300 hover:bg-red-500/25"
                            >
                              Revocar
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 2. Alta y Listado de Impresoras Térmicas */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {canConfigurePrinters && (
                  <form onSubmit={handleCrearImpresora} className="card space-y-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Plus size={15} className="text-indigo-400" />
                      Registrar Impresora Térmica
                    </h3>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Nombre de estación / impresora *
                      </label>
                      <input
                        type="text"
                        required
                        value={nuevaImpresora.nombre}
                        onChange={(e) =>
                          setNuevaImpresora({ ...nuevaImpresora, nombre: e.target.value })
                        }
                        placeholder="Ej. Cocina Caliente, Barra, Caja Principal"
                        className="input w-full text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-zinc-300 mb-1">
                          Tipo de estación
                        </label>
                        <select
                          value={nuevaImpresora.tipo}
                          onChange={(e) =>
                            setNuevaImpresora({
                              ...nuevaImpresora,
                              tipo: e.target.value as 'cocina' | 'barra' | 'caja',
                            })
                          }
                          className="input w-full text-xs"
                        >
                          <option value="cocina">Cocina (Comandas)</option>
                          <option value="barra">Barra / Bebidas</option>
                          <option value="caja">Caja (Tickets y Corte Z)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-zinc-300 mb-1">
                          Ancho de papel
                        </label>
                        <select
                          value={nuevaImpresora.anchoMm}
                          onChange={(e) =>
                            setNuevaImpresora({
                              ...nuevaImpresora,
                              anchoMm: Number(e.target.value) === 58 ? 58 : 80,
                            })
                          }
                          className="input w-full text-xs"
                        >
                          <option value={80}>80 mm (48 columnas)</option>
                          <option value={58}>58 mm (32 columnas)</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Tipo de conexión física
                      </label>
                      <select
                        value={nuevaImpresora.conexion}
                        onChange={(e) =>
                          setNuevaImpresora({
                            ...nuevaImpresora,
                            conexion: e.target.value as 'red' | 'usb' | 'simulador',
                          })
                        }
                        className="input w-full text-xs"
                      >
                        <option value="red">Red Ethernet / Wi-Fi (TCP 9100)</option>
                        <option value="usb">USB en PC de Caja (Spooler Windows)</option>
                        <option value="simulador">Simulador ESC/POS Local</option>
                      </select>
                    </div>

                    {nuevaImpresora.conexion === 'red' && (
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2">
                          <label className="block text-xs font-semibold text-zinc-300 mb-1">
                            Dirección IP LAN
                          </label>
                          <input
                            type="text"
                            value={nuevaImpresora.ipAddress}
                            onChange={(e) =>
                              setNuevaImpresora({ ...nuevaImpresora, ipAddress: e.target.value })
                            }
                            placeholder="192.168.1.50"
                            className="input w-full text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-zinc-300 mb-1">
                            Puerto
                          </label>
                          <input
                            type="number"
                            value={nuevaImpresora.puerto}
                            onChange={(e) =>
                              setNuevaImpresora({ ...nuevaImpresora, puerto: e.target.value })
                            }
                            placeholder="9100"
                            className="input w-full text-xs font-mono"
                          />
                        </div>
                      </div>
                    )}

                    {nuevaImpresora.conexion === 'usb' && (
                      <div>
                        <label className="block text-xs font-semibold text-zinc-300 mb-1">
                          Nombre de recurso USB compartido en Windows
                        </label>
                        <input
                          type="text"
                          value={nuevaImpresora.usbDispositivo}
                          onChange={(e) =>
                            setNuevaImpresora({
                              ...nuevaImpresora,
                              usbDispositivo: e.target.value,
                            })
                          }
                          placeholder="Ej. EPSON_TM_T20"
                          className="input w-full text-xs font-mono"
                        />
                      </div>
                    )}

                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={nuevaImpresora.esPredeterminada}
                        onChange={(e) =>
                          setNuevaImpresora({
                            ...nuevaImpresora,
                            esPredeterminada: e.target.checked,
                          })
                        }
                      />
                      <span>Establecer como impresora predeterminada de su estación</span>
                    </label>

                    <button
                      type="submit"
                      disabled={guardandoImpresora}
                      className="btn btn-primary w-full text-xs py-2.5 font-semibold"
                    >
                      {guardandoImpresora ? 'Guardando...' : 'Guardar Impresora'}
                    </button>
                  </form>
                )}

                <div
                  className={
                    canConfigurePrinters ? 'lg:col-span-2 space-y-3' : 'lg:col-span-3 space-y-3'
                  }
                >
                  <div className="card space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <Printer size={16} className="text-indigo-400" />
                        Impresoras Registradas ({impresoras.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => void cargarImpresoras()}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10"
                      >
                        <RefreshCw size={12} /> Actualizar
                      </button>
                    </div>

                    {impresoras.length === 0 ? (
                      <div className="rounded-xl border border-white/5 bg-black/20 p-8 text-center text-xs text-zinc-400">
                        No hay impresoras configuradas en este restaurante. Registra una impresora
                        de Cocina, Barra o Caja para activar el ruteo térmico.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {impresoras.map((imp) => {
                          const isOnline = imp.estadoConexion === 'ONLINE';
                          return (
                            <div
                              key={imp.id}
                              className="rounded-xl border border-white/10 bg-black/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-white">{imp.nombre}</span>
                                  <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-300">
                                    {imp.tipo}
                                  </span>
                                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-mono text-zinc-300">
                                    {imp.anchoMm} mm
                                  </span>
                                  {imp.esPredeterminada && (
                                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                      Predeterminada
                                    </span>
                                  )}
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      !imp.activa
                                        ? 'bg-zinc-700 text-zinc-400'
                                        : isOnline
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : 'bg-amber-500/20 text-amber-300'
                                    }`}
                                  >
                                    {!imp.activa ? 'INACTIVA' : imp.estadoConexion}
                                  </span>
                                </div>

                                <div className="text-xs text-zinc-400 flex items-center gap-2 font-mono">
                                  {imp.conexion === 'usb' ? (
                                    <>
                                      <Usb size={12} />
                                      <span>USB: {imp.usbDispositivo || 'Sin recurso'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Wifi size={12} />
                                      <span>
                                        {imp.conexion.toUpperCase()}: {imp.ipAddress || '127.0.0.1'}
                                        :{imp.puerto ?? 9100}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              {canConfigurePrinters && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handlePruebaImpresora(imp)}
                                    className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
                                  >
                                    Página de Prueba
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleImpresoraActiva(imp)}
                                    className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10"
                                  >
                                    {imp.activa ? 'Desactivar' : 'Activar'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleEliminarImpresora(imp)}
                                    className="rounded-lg bg-red-500/15 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/25"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 3. Ruteo por Estación (Categoría -> Impresora) e Impresión Automática */}
              <div className="card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Ruteo de Comandas por Estación (Categoría → Impresora)
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Cuando una orden tiene platillos de varias categorías (ej. Tacos y Bebidas),
                      cada estación recibe únicamente sus renglones.
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-semibold text-emerald-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canConfigurePrinters}
                      checked={impresionAutoComanda}
                      onChange={(e) => setImpresionAutoComanda(e.target.checked)}
                    />
                    <span>Imprimir comanda automáticamente al enviar a cocina</span>
                  </label>
                </div>

                {!ruteoData || ruteoData.categorias.length === 0 ? (
                  <div className="text-xs text-zinc-400">
                    No hay categorías activas en el catálogo para asignar ruteo.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {ruteoData.categorias.map((cat) => (
                      <div
                        key={cat.id}
                        className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1.5"
                      >
                        <div className="text-xs font-bold text-white">{cat.nombre}</div>
                        <select
                          disabled={!canConfigurePrinters}
                          value={asignacionesRuteo[cat.id] ?? ''}
                          onChange={(e) =>
                            setAsignacionesRuteo((prev) => ({
                              ...prev,
                              [cat.id]: e.target.value ? Number(e.target.value) : null,
                            }))
                          }
                          className="input w-full text-xs"
                        >
                          <option value="">Impresora predeterminada de Cocina (Fallback)</option>
                          {impresoras
                            .filter((i) => i.activa)
                            .map((imp) => (
                              <option key={imp.id} value={imp.id}>
                                {imp.nombre} ({imp.tipo.toUpperCase()} · {imp.anchoMm}mm)
                              </option>
                            ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}

                {canConfigurePrinters && (
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      disabled={guardandoImpresora}
                      onClick={() => void handleGuardarRuteo()}
                      className="btn btn-primary text-xs py-2 px-4 font-semibold"
                    >
                      Guardar Configuración de Ruteo
                    </button>
                  </div>
                )}
              </div>

              {/* 4. Cola Reciente de Trabajos de Impresión (PrintJob) */}
              <div className="card space-y-3">
                <h3 className="text-sm font-bold text-white">
                  Cola Reciente de Impresión ({printJobs.length})
                </h3>
                {printJobs.length === 0 ? (
                  <div className="text-xs text-zinc-400">
                    Aún no hay trabajos en la cola de impresión.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-zinc-400">
                          <th className="py-2 pr-3">Tipo</th>
                          <th className="py-2 pr-3">Impresora</th>
                          <th className="py-2 pr-3">Referencia</th>
                          <th className="py-2 pr-3">Estado</th>
                          <th className="py-2 pr-3">Intentos</th>
                          <th className="py-2">Fecha</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {printJobs.slice(0, 15).map((job) => (
                          <tr key={job.id}>
                            <td className="py-2 pr-3 font-bold">
                              <span>{job.tipo}</span>
                              {job.esReimpresion && (
                                <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                  REIMPRESIÓN
                                </span>
                              )}
                            </td>
                            <td className="py-2 pr-3">
                              {job.impresora?.nombre ?? `#${job.impresoraId}`}
                            </td>
                            <td className="py-2 pr-3 font-mono text-[11px] text-zinc-400">
                              {job.referencia}
                            </td>
                            <td className="py-2 pr-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  job.estado === 'OK'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : job.estado === 'ERROR'
                                      ? 'bg-red-500/20 text-red-300'
                                      : 'bg-blue-500/20 text-blue-300'
                                }`}
                              >
                                {job.estado}
                              </span>
                              {job.error && (
                                <span className="block text-[10px] text-red-400 mt-0.5">
                                  {job.error}
                                </span>
                              )}
                            </td>
                            <td className="py-2 pr-3 font-mono">{job.intentos}</td>
                            <td className="py-2 text-zinc-400">
                              {new Date(job.createdAt).toLocaleTimeString('es-MX')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'personal' && (
            <div className="space-y-4">
              {/* Barra superior de Personal */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-900/60 border border-white/10 rounded-xl p-4">
                <div>
                  <h3 className="text-base font-semibold text-white flex items-center gap-2">
                    <Users size={18} className="text-indigo-400" />
                    Equipo y Personal
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Administra los accesos, roles y contraseñas de tus empleados ({personal.length}{' '}
                    miembros).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsAgregandoPersonal((prev) => !prev);
                    setEditingPersonal(null);
                  }}
                  className="btn btn-primary inline-flex items-center gap-2 text-xs py-2 px-3 font-semibold self-start sm:self-auto"
                >
                  <UserPlus size={15} />
                  {isAgregandoPersonal ? 'Cancelar' : 'Agregar Personal'}
                </button>
              </div>

              {/* Formulario para Agregar Personal */}
              {isAgregandoPersonal && (
                <form
                  onSubmit={handleCrearPersonal}
                  className="rounded-2xl border border-indigo-500/30 bg-zinc-950 p-5 space-y-4 shadow-xl"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <UserPlus size={16} className="text-indigo-400" />
                      Registrar Nuevo Miembro
                    </h4>
                    <button
                      type="button"
                      onClick={() => setIsAgregandoPersonal(false)}
                      className="text-zinc-400 hover:text-white"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Nombre Completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={nuevoPersonal.nombreCompleto}
                        onChange={(e) =>
                          setNuevoPersonal({ ...nuevoPersonal, nombreCompleto: e.target.value })
                        }
                        placeholder="Ej. Sofía Hernández"
                        className="input w-full text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Nombre de Usuario *
                      </label>
                      <input
                        type="text"
                        required
                        value={nuevoPersonal.username}
                        onChange={(e) =>
                          setNuevoPersonal({ ...nuevoPersonal, username: e.target.value })
                        }
                        placeholder="sofia.h (para iniciar sesión)"
                        className="input w-full text-sm font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Rol asignado *
                      </label>
                      <select
                        required
                        value={nuevoPersonal.rolId}
                        onChange={(e) =>
                          setNuevoPersonal({ ...nuevoPersonal, rolId: Number(e.target.value) })
                        }
                        className="input w-full text-sm capitalize"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.nombre}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Contraseña * (mín. 8 caracteres)
                      </label>
                      <div className="relative">
                        <Lock
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={nuevoPersonal.password}
                          onChange={(e) =>
                            setNuevoPersonal({ ...nuevoPersonal, password: e.target.value })
                          }
                          placeholder="••••••••"
                          className="input w-full pl-9 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        PIN de Comandero / Caja (opcional)
                      </label>
                      <div className="relative">
                        <KeyRound
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={nuevoPersonal.pin}
                          onChange={(e) =>
                            setNuevoPersonal({
                              ...nuevoPersonal,
                              pin: e.target.value.replace(/\D/g, ''),
                            })
                          }
                          placeholder="4 a 6 dígitos"
                          className="input w-full pl-9 text-sm font-mono tracking-widest"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() => setIsAgregandoPersonal(false)}
                      className="btn border border-white/10 text-zinc-300 hover:bg-white/5 text-xs py-2 px-3"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary text-xs py-2 px-4 font-semibold inline-flex items-center gap-1.5"
                    >
                      <Check size={14} /> Guardar Personal
                    </button>
                  </div>
                </form>
              )}

              {/* Formulario para Editar Personal */}
              {editingPersonal && (
                <form
                  onSubmit={handleActualizarPersonal}
                  className="rounded-2xl border border-amber-500/40 bg-zinc-950 p-5 space-y-4 shadow-xl"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <Pencil size={15} className="text-amber-400" />
                      Modificar Personal: {editingPersonal.nombreCompleto} (@
                      {editingPersonal.username})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setEditingPersonal(null)}
                      className="text-zinc-400 hover:text-white"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Nombre Completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={editPersonalForm.nombreCompleto}
                        onChange={(e) =>
                          setEditPersonalForm({
                            ...editPersonalForm,
                            nombreCompleto: e.target.value,
                          })
                        }
                        className="input w-full text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Nombre de Usuario *
                      </label>
                      <input
                        type="text"
                        required
                        value={editPersonalForm.username}
                        onChange={(e) =>
                          setEditPersonalForm({ ...editPersonalForm, username: e.target.value })
                        }
                        className="input w-full text-sm font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Rol asignado *
                      </label>
                      <select
                        required
                        value={editPersonalForm.rolId}
                        onChange={(e) =>
                          setEditPersonalForm({
                            ...editPersonalForm,
                            rolId: Number(e.target.value),
                          })
                        }
                        className="input w-full text-sm capitalize"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.nombre}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Estado
                      </label>
                      <select
                        value={editPersonalForm.activo ? 'activo' : 'inactivo'}
                        onChange={(e) =>
                          setEditPersonalForm({
                            ...editPersonalForm,
                            activo: e.target.value === 'activo',
                          })
                        }
                        className="input w-full text-sm"
                      >
                        <option value="activo">Activo (puede ingresar)</option>
                        <option value="inactivo">Inactivo (acceso bloqueado)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Nueva Contraseña (opcional)
                      </label>
                      <div className="relative">
                        <Lock
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                        />
                        <input
                          type="password"
                          minLength={8}
                          value={editPersonalForm.password}
                          onChange={(e) =>
                            setEditPersonalForm({
                              ...editPersonalForm,
                              password: e.target.value,
                            })
                          }
                          placeholder="Dejar en blanco para conservar"
                          className="input w-full pl-9 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Nuevo PIN (opcional)
                      </label>
                      <div className="relative">
                        <KeyRound
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={editPersonalForm.pin}
                          onChange={(e) =>
                            setEditPersonalForm({
                              ...editPersonalForm,
                              pin: e.target.value.replace(/\D/g, ''),
                            })
                          }
                          placeholder="Dejar en blanco para conservar"
                          className="input w-full pl-9 text-sm font-mono tracking-widest"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() => setEditingPersonal(null)}
                      className="btn border border-white/10 text-zinc-300 hover:bg-white/5 text-xs py-2 px-3"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary text-xs py-2 px-4 font-semibold inline-flex items-center gap-1.5"
                    >
                      <Check size={14} /> Guardar Cambios
                    </button>
                  </div>
                </form>
              )}

              {/* Tabla de Personal */}
              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                      {['Nombre', 'Usuario', 'Rol', 'Estado', 'Acciones'].map((h) => (
                        <th
                          key={h}
                          style={{
                            padding: '0.75rem 1rem',
                            textAlign: h === 'Acciones' ? 'right' : 'left',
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
                    {personal.map((p) => {
                      const isSelf = user?.username === p.username;
                      return (
                        <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td
                            style={{
                              padding: '0.75rem 1rem',
                              fontSize: '0.875rem',
                              fontWeight: 500,
                            }}
                          >
                            <div className="flex items-center gap-2">
                              <span>{p.nombreCompleto}</span>
                              {isSelf && (
                                <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                                  Tú
                                </span>
                              )}
                            </div>
                          </td>
                          <td
                            style={{
                              padding: '0.75rem 1rem',
                              fontSize: '0.875rem',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <span className="font-mono text-xs">{p.username}</span>
                          </td>
                          <td style={{ padding: '0.75rem 1rem' }}>
                            <span
                              className="badge"
                              style={{
                                backgroundColor: 'rgba(99, 102, 241, 0.15)',
                                color: '#c7d2fe',
                                textTransform: 'capitalize',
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
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStartEditPersonal(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
                                title="Modificar datos y rol"
                              >
                                <Pencil size={12} />
                                <span>Editar</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() =>
                                  void handleEliminarPersonal(p.id, p.nombreCompleto, p.username)
                                }
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                                  isSelf
                                    ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                                    : 'bg-red-500/15 text-red-300 hover:bg-red-500/25 hover:text-red-200'
                                }`}
                                title={
                                  isSelf
                                    ? 'No puedes eliminar tu propia cuenta'
                                    : 'Dar de baja personal'
                                }
                              >
                                <Trash2 size={12} />
                                <span>Quitar</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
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
                    <strong>¡Suscripción confirmada!</strong> Estamos sincronizando el estado de tu
                    cuenta con Stripe.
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
                        <h2 className="text-2xl font-bold text-foreground">Plan {billing.plan}</h2>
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
                        isCurrent
                          ? 'border-indigo-500/60 ring-1 ring-indigo-500/40'
                          : 'border-white/10'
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
                                planItem.features.inventario
                                  ? ''
                                  : 'text-muted-foreground line-through'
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

function UsageBar({ label, actual, maximo }: { label: string; actual: number; maximo: number }) {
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
