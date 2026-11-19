'use client';

import { useAuth } from '@/lib/auth-context';
import { api, Categoria, Producto, Mesa, OrdenResponse, Zona } from '@/lib/api';
import { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Minus,
  Send,
  Trash2,
  UtensilsCrossed,
  ArrowLeft,
  Search,
  Sparkles,
  LayoutDashboard,
  Loader2,
  CreditCard,
  Settings2,
  MapPin,
  MessageSquarePlus,
  ChefHat,
  X,
  ReceiptText,
  Clock,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn, formatMXN } from '@/lib/utils';
import { CobroModal, CobroSubmitPayload } from '@/components/comandero/cobro-modal';
import { TicketImpreso, TicketOrdenData } from '@/components/impresion/ticket';
import { FacturarOrdenModal } from '@/components/facturacion/facturar-orden-modal';
import { ExactDecimal } from '@gastromanager/shared-types';
import {
  enqueueOutboxMutation,
  formatDecimalMultiply,
  formatDecimalSum,
  generateClientUuid,
  generateProvisionalFolio,
  getOfflineCatalog,
  getOfflineOrder,
  listOfflineOrders,
  OfflineOrderLine,
  OfflineOrderRecord,
  recalculateOfflineOrderTotals,
  saveOfflineCatalog,
  saveOfflineOrder,
} from '@/lib/offline-db';

interface OrdenItem {
  lineId: string;
  productoId: number;
  nombre: string;
  precioUnitario: string;
  cantidad: number;
  notas: string;
}

const NOTAS_RAPIDAS = [
  'Sin cebolla',
  'Sin cilantro',
  'Con todo',
  'Bien cocido',
  'Tortilla dorada',
  'Salsa aparte',
  'Para llevar',
];

export default function ComanderoPage() {
  const { user } = useAuth();
  const [step, setStep] = useState<'mesas' | 'orden'>('mesas');
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [zonasCatalogo, setZonasCatalogo] = useState<Zona[]>([]);
  const [selectedMesa, setSelectedMesa] = useState<Mesa | null>(null);
  const [ordenActiva, setOrdenActiva] = useState<OrdenResponse | null>(null);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [selectedCat, setSelectedCat] = useState<number | null>(null);
  const [items, setItems] = useState<OrdenItem[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [loading, setLoading] = useState(true);
  const [cobroOpen, setCobroOpen] = useState(false);
  const [subVista, setSubVista] = useState<'mapa' | 'tickets'>('mapa');
  const [ordenesActivasLista, setOrdenesActivasLista] = useState<OrdenResponse[]>([]);
  const [now] = useState(() => Date.now());

  // Configuración rápida de Zonas y Mesas a simple vista
  const canConfigureMapa = user?.rol === 'admin' || user?.rol === 'gerente';
  const [modoEdicionMapa, setModoEdicionMapa] = useState(false);
  const [showNuevaZona, setShowNuevaZona] = useState(false);
  const [showNuevaMesa, setShowNuevaMesa] = useState(false);
  const [nombreNuevaZona, setNombreNuevaZona] = useState('');
  const [nuevaMesaData, setNuevaMesaData] = useState({
    numeroMesa: '',
    zonaId: 0,
    capacidad: '4',
  });
  const [guardandoMapa, setGuardandoMapa] = useState(false);

  const mapOfflineOrderToResponse = useCallback(
    (rec: OfflineOrderRecord): OrdenResponse => ({
      id: rec.serverOrderId || rec.clientOrderUuid,
      folio: rec.serverFolio || rec.folioProvisional,
      mesaId: rec.mesaId,
      subtotal: rec.subtotal,
      descuento: rec.descuento,
      impuestos: rec.impuestos,
      total: rec.total,
      estado: rec.estatus,
      numComensales: rec.numComensales,
      createdAt: rec.createdAt,
      mesa: rec.mesaId
        ? {
            id: rec.mesaId,
            numeroMesa: rec.mesaNumero || `M-${rec.mesaId}`,
            estado: 'ocupada',
          }
        : null,
      mesero: user
        ? { id: String(user.sub || user.id || '0'), nombreCompleto: user.nombreCompleto }
        : null,
      detalles: rec.detalles.map((d) => ({
        id: d.clientLineUuid,
        productoId: d.productoId,
        cantidad: d.cantidad,
        precioUnitario: d.precioUnitario,
        notas: d.notas ?? null,
        estado: 'PENDIENTE',
        enviadoACocina: d.enviadoACocina,
        ronda: d.ronda,
        producto: {
          id: d.productoId,
          nombre: d.nombre,
          precio: d.precioUnitario,
        },
      })),
      pagos: rec.pagos.map((p) => ({
        id: p.idempotencyKey,
        monto: p.monto,
        propina: p.propina,
        metodoPago: p.metodoPago,
        createdAt: p.createdAt,
      })),
    }),
    [user],
  );

  const cargarMapa = useCallback(async () => {
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    const cachedCatalog = await getOfflineCatalog();
    const localOrders = await listOfflineOrders();
    const openLocalOrders = localOrders
      .filter((o) => o.estatus === 'abierta' && !o.serverOrderId)
      .map(mapOfflineOrderToResponse);

    if (isOfflineNow && cachedCatalog) {
      const occupiedMesaIds = new Set(
        openLocalOrders.map((o) => o.mesaId).filter((id): id is number => id !== null),
      );
      const mesasMerged = cachedCatalog.mesas.map((m) =>
        occupiedMesaIds.has(m.id) ? { ...m, estado: 'ocupada' } : m,
      );
      setMesas(mesasMerged);
      setZonasCatalogo(cachedCatalog.zonas);
      setOrdenesActivasLista(openLocalOrders);
      return;
    }

    const [m, z, ordActivas] = await Promise.all([
      api.operaciones.mesas().catch(() => cachedCatalog?.mesas ?? []),
      api.configuracion.zonas().catch(() => cachedCatalog?.zonas ?? []),
      api.operaciones.ordenesActivas().catch(() => []),
    ]);

    const occupiedOfflineIds = new Set(
      openLocalOrders.map((o) => o.mesaId).filter((id): id is number => id !== null),
    );
    const mesasConOffline = m.map((mesa) =>
      occupiedOfflineIds.has(mesa.id) ? { ...mesa, estado: 'ocupada' } : mesa,
    );

    setMesas(mesasConOffline);
    setZonasCatalogo(z);
    setOrdenesActivasLista([...openLocalOrders, ...ordActivas]);
    if (z.length > 0) {
      setNuevaMesaData((prev) => ({
        ...prev,
        zonaId: prev.zonaId || z[0].id,
      }));
    }
  }, [mapOfflineOrderToResponse]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const cached = await getOfflineCatalog();
          const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
          if (isOfflineNow && cached) {
            setCategorias(cached.categorias);
            setProductos(cached.productos);
            if (cached.categorias.length > 0) setSelectedCat(cached.categorias[0].id);
            await cargarMapa();
            return;
          }

          const [, c, p, m, z] = await Promise.all([
            cargarMapa(),
            api.catalogo.categorias().catch(() => cached?.categorias ?? []),
            api.catalogo.productos().catch(() => cached?.productos ?? []),
            api.operaciones.mesas().catch(() => cached?.mesas ?? []),
            api.configuracion.zonas().catch(() => cached?.zonas ?? []),
          ]);
          setCategorias(c);
          setProductos(p);
          if (c.length > 0) setSelectedCat(c[0].id);

          if (c.length > 0 || p.length > 0) {
            await saveOfflineCatalog({
              categorias: c,
              productos: p,
              mesas: m,
              zonas: z,
              catalogoVersion: cached?.catalogoVersion ?? 1,
              ivaTasa: '0.16',
            });
          }
        } finally {
          setLoading(false);
        }
      })();
    }, 0);
    return () => clearTimeout(timer);
  }, [user, cargarMapa]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (tabParam === 'tickets') {
      const t = setTimeout(() => setSubVista('tickets'), 0);
      return () => clearTimeout(t);
    }
  }, []);

  const handleCrearZonaRapida = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombreNuevaZona.trim()) return;
    setGuardandoMapa(true);
    try {
      await api.configuracion.crearZona({
        nombre: nombreNuevaZona.trim(),
        orden: zonasCatalogo.length + 1,
      });
      toast.success(`Zona "${nombreNuevaZona.trim()}" agregada`);
      setNombreNuevaZona('');
      setShowNuevaZona(false);
      await cargarMapa();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear la zona';
      toast.error(msg);
    } finally {
      setGuardandoMapa(false);
    }
  };

  const handleEliminarZonaRapida = async (zona: Zona) => {
    setGuardandoMapa(true);
    try {
      await api.configuracion.eliminarZona(zona.id);
      toast.success(`Zona "${zona.nombre}" eliminada`);
      await cargarMapa();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar la zona (verifica que no tenga mesas ocupadas)';
      toast.error(msg);
    } finally {
      setGuardandoMapa(false);
    }
  };

  const handleCrearMesaRapida = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaMesaData.numeroMesa.trim() || !nuevaMesaData.zonaId) return;
    setGuardandoMapa(true);
    try {
      await api.configuracion.crearMesa({
        numeroMesa: nuevaMesaData.numeroMesa.trim(),
        zonaId: Number(nuevaMesaData.zonaId),
        capacidad: Number(nuevaMesaData.capacidad) || 4,
      });
      toast.success(`Mesa ${nuevaMesaData.numeroMesa.trim()} agregada`);
      setNuevaMesaData((prev) => ({ ...prev, numeroMesa: '' }));
      setShowNuevaMesa(false);
      await cargarMapa();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear la mesa';
      toast.error(msg);
    } finally {
      setGuardandoMapa(false);
    }
  };

  const handleEliminarMesaRapida = async (mesa: Mesa) => {
    setGuardandoMapa(true);
    try {
      await api.configuracion.eliminarMesa(mesa.id);
      toast.success(`Mesa ${mesa.numeroMesa} eliminada`);
      await cargarMapa();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar la mesa';
      toast.error(msg);
    } finally {
      setGuardandoMapa(false);
    }
  };

  const selectMesa = async (mesa: Mesa) => {
    if (mesa.estado === 'sucia') {
      try {
        await api.operaciones.updateMesa(mesa.id, 'disponible');
        await cargarMapa();
        toast.success(`Mesa ${mesa.numeroMesa} lista y disponible`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error al limpiar mesa';
        toast.error(msg);
      }
      return;
    }

    setSelectedMesa(mesa);
    setItems([]);

    if (mesa.estado === 'ocupada') {
      try {
        const localOrders = await listOfflineOrders();
        const localAbierta = localOrders.find(
          (o) => o.mesaId === mesa.id && o.estatus === 'abierta' && !o.serverOrderId,
        );
        if (localAbierta) {
          setOrdenActiva(mapOfflineOrderToResponse(localAbierta));
        } else {
          const ordenes = await api.operaciones.ordenesMesa(mesa.id);
          const abierta = ordenes.find((o) => o.estado === 'abierta' || !o.estado);
          setOrdenActiva(abierta ?? ordenes[0] ?? null);
        }
      } catch {
        setOrdenActiva(null);
      }
    } else {
      setOrdenActiva(null);
    }

    setStep('orden');
  };

  const handleAbrirCobroTicket = (orden: OrdenResponse) => {
    const mesaCorrespondiente = mesas.find((m) => m.id === orden.mesaId) || {
      id: orden.mesaId || 0,
      numeroMesa: orden.mesa?.numeroMesa || `Mesa #${orden.mesaId}`,
      zona: orden.mesa?.zona,
      capacidad: orden.mesa?.capacidad || 4,
      estado: 'ocupada' as const,
    };
    setSelectedMesa(mesaCorrespondiente as Mesa);
    setOrdenActiva(orden);
    setCobroOpen(true);
  };

  const handleAbrirComandaTicket = (orden: OrdenResponse) => {
    const mesaCorrespondiente = mesas.find((m) => m.id === orden.mesaId) || {
      id: orden.mesaId || 0,
      numeroMesa: orden.mesa?.numeroMesa || `Mesa #${orden.mesaId}`,
      zona: orden.mesa?.zona,
      capacidad: orden.mesa?.capacidad || 4,
      estado: 'ocupada' as const,
    };
    setSelectedMesa(mesaCorrespondiente as Mesa);
    setOrdenActiva(orden);
    setItems([]);
    setStep('orden');
  };

  const addItem = (prod: Producto) => {
    if (!prod.disponible || prod.stockStatus === 'agotado') {
      toast.error(`"${prod.nombre}" no tiene existencias disponibles.`);
      return;
    }
    setItems((prev) => {
      // Si el último renglón de este mismo producto no tiene notas, incrementamos su cantidad
      const existingIdx = prev.findIndex((i) => i.productoId === prod.id && i.notas.trim() === '');
      if (existingIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, cantidad: item.cantidad + 1 } : item,
        );
      }
      return [
        ...prev,
        {
          lineId: `${prod.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productoId: prod.id,
          nombre: prod.nombre,
          precioUnitario: prod.precio,
          cantidad: 1,
          notas: '',
        },
      ];
    });
  };

  const updateCantidad = (lineId: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((i) => (i.lineId === lineId ? { ...i, cantidad: i.cantidad + delta } : i))
        .filter((i) => i.cantidad > 0),
    );
  };

  const updateNotas = (lineId: string, notas: string) => {
    setItems((prev) => prev.map((i) => (i.lineId === lineId ? { ...i, notas } : i)));
  };

  const toggleNotaRapida = (lineId: string, chip: string) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.lineId !== lineId) return i;
        const actuales = i.notas
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const existe = actuales.some((s) => s.toLowerCase() === chip.toLowerCase());
        const nuevas = existe
          ? actuales.filter((s) => s.toLowerCase() !== chip.toLowerCase())
          : [...actuales, chip];
        return { ...i, notas: nuevas.join(', ') };
      }),
    );
  };

  const removeItem = (lineId: string) => {
    setItems((prev) => prev.filter((i) => i.lineId !== lineId));
  };

  const importePreliminar = formatDecimalSum(
    items.map((i) => formatDecimalMultiply(i.precioUnitario, i.cantidad)),
  );
  const totalItems = items.reduce((s, i) => s + i.cantidad, 0);

  const guardarYEncolarOrdenOffline = async (): Promise<OrdenResponse> => {
    const cachedCatalog = await getOfflineCatalog();
    const catalogoVersion = cachedCatalog?.catalogoVersion ?? 1;
    const isExistingOffline =
      ordenActiva && (ordenActiva.folio.startsWith('PROV-') || ordenActiva.id.includes('-'));

    const existingRecord = isExistingOffline ? await getOfflineOrder(ordenActiva.id) : null;

    const clientOrderUuid = existingRecord?.clientOrderUuid ?? generateClientUuid();
    const folioProvisional =
      existingRecord?.folioProvisional ?? generateProvisionalFolio(clientOrderUuid);
    const prevRonda =
      existingRecord && existingRecord.detalles.length > 0
        ? Math.max(...existingRecord.detalles.map((d) => d.ronda))
        : 0;
    const nuevaRonda = prevRonda + 1;

    const nuevasLineas: OfflineOrderLine[] = items.map((i) => ({
      clientLineUuid: generateClientUuid(),
      productoId: i.productoId,
      nombre: i.nombre,
      cantidad: i.cantidad,
      precioUnitario: i.precioUnitario,
      notas: i.notas.trim() || null,
      ronda: nuevaRonda,
      enviadoACocina: true,
      version: 1,
    }));

    const todosDetalles = [...(existingRecord?.detalles ?? []), ...nuevasLineas];
    const totals = recalculateOfflineOrderTotals(todosDetalles);

    const updatedRecord: OfflineOrderRecord = {
      clientOrderUuid,
      folioProvisional,
      serverOrderId: existingRecord?.serverOrderId ?? null,
      serverFolio: existingRecord?.serverFolio ?? null,
      mesaId: selectedMesa?.id ?? null,
      mesaNumero: selectedMesa?.numeroMesa,
      numComensales: 1,
      estatus: 'abierta',
      subtotal: totals.subtotal,
      descuento: totals.descuento,
      impuestos: totals.impuestos,
      total: totals.total,
      catalogoVersion,
      createdAt: existingRecord?.createdAt ?? new Date().toISOString(),
      detalles: todosDetalles,
      pagos: existingRecord?.pagos ?? [],
    };

    await saveOfflineOrder(updatedRecord);

    await enqueueOutboxMutation({
      clientOrderUuid,
      folioProvisional,
      type: existingRecord ? 'ADD_ITEMS' : 'CREATE_ORDEN',
      payload: {
        mesaId: selectedMesa?.id,
        numComensales: 1,
        catalogoVersion,
        fechaOrdenOffline: updatedRecord.createdAt,
        detalles: nuevasLineas.map((l) => ({
          clientLineUuid: l.clientLineUuid,
          productoId: l.productoId,
          cantidad: l.cantidad,
          precioUnitarioCobrado: l.precioUnitario,
          notas: l.notas ?? undefined,
          expectedVersion: l.version,
        })),
      },
    });

    await enqueueOutboxMutation({
      clientOrderUuid,
      folioProvisional,
      type: 'ENVIAR_COCINA',
      payload: {},
    });

    return mapOfflineOrderToResponse(updatedRecord);
  };

  const enviarOrden = async () => {
    if (!selectedMesa || items.length === 0) return;
    setEnviando(true);
    try {
      const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      const isAlreadyOfflineOrder =
        ordenActiva && (ordenActiva.folio.startsWith('PROV-') || ordenActiva.id.includes('-'));

      if (isOfflineNow || isAlreadyOfflineOrder) {
        const offlineResp = await guardarYEncolarOrdenOffline();
        setOrdenActiva(offlineResp);
        setItems([]);
        await cargarMapa();
        toast.success(
          `Comanda guardada en Modo Offline (${offlineResp.folio}) · Se sincronizará al reconectar`,
        );
        return;
      }

      const payloadDetalles = items.map((i) => ({
        productoId: i.productoId,
        cantidad: i.cantidad,
        notas: i.notas.trim() || undefined,
      }));

      let ordenActualizada: OrdenResponse;
      if (ordenActiva) {
        ordenActualizada = await api.operaciones.addItems(ordenActiva.id, payloadDetalles);
      } else {
        ordenActualizada = await api.operaciones.crearOrden({
          mesaId: selectedMesa.id,
          numComensales: 1,
          detalles: payloadDetalles,
        });
      }

      // Enviar inmediatamente la ronda a Cocina (KDS) y descontar recetas
      await api.operaciones.enviarCocina(ordenActualizada.id);
      const fresca = await api.operaciones.getOrden(ordenActualizada.id);
      setOrdenActiva(fresca);
      setItems([]);
      await cargarMapa();
      toast.success(`Comanda enviada a Cocina · Mesa ${selectedMesa.numeroMesa}`);
    } catch {
      // Fallback automático a cola Offline si cayó la conexión durante el envío
      try {
        const offlineResp = await guardarYEncolarOrdenOffline();
        setOrdenActiva(offlineResp);
        setItems([]);
        await cargarMapa();
        toast.warning(`Red no disponible: Orden guardada en Modo Offline (${offlineResp.folio}).`);
      } catch (err2: unknown) {
        const msg = err2 instanceof Error ? err2.message : 'Error al enviar orden';
        toast.error(msg);
      }
    } finally {
      setEnviando(false);
    }
  };

  const handleEnviarPendientesCocina = async () => {
    if (!ordenActiva) return;
    setEnviando(true);
    try {
      await api.operaciones.enviarCocina(ordenActiva.id);
      const fresca = await api.operaciones.getOrden(ordenActiva.id);
      setOrdenActiva(fresca);
      toast.success('Platillos enviados a la vista de Cocina');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al enviar a cocina';
      toast.error(msg);
    } finally {
      setEnviando(false);
    }
  };

  const handleCobrar = async (payload: CobroSubmitPayload) => {
    if (!ordenActiva) return;
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    const isOfflineOrder = ordenActiva.folio.startsWith('PROV-') || ordenActiva.id.includes('-');

    if (isOfflineNow || isOfflineOrder) {
      if (payload.metodoPago !== 'efectivo') {
        toast.error('En Modo Offline únicamente se permite cobrar en efectivo.');
        throw new Error('METODO_PAGO_NO_PERMITIDO_OFFLINE');
      }

      const localRec = await getOfflineOrder(ordenActiva.id);
      const clientOrderUuid = localRec?.clientOrderUuid ?? ordenActiva.id;
      const folioProvisional = localRec?.folioProvisional ?? ordenActiva.folio;

      const pagoMut = await enqueueOutboxMutation({
        clientOrderUuid,
        folioProvisional,
        type: 'REGISTRAR_PAGO',
        payload: {
          pago: {
            monto: payload.monto,
            metodoPago: 'efectivo',
            propinaMonto: payload.propinaMonto,
            referencia: 'OFFLINE_CASH',
          },
        },
      });

      await enqueueOutboxMutation({
        clientOrderUuid,
        folioProvisional,
        type: 'CERRAR_ORDEN',
        payload: {},
      });

      if (localRec) {
        await saveOfflineOrder({
          ...localRec,
          estatus: 'cerrada',
          pagos: [
            ...localRec.pagos,
            {
              idempotencyKey: pagoMut.idempotencyKey,
              monto: new ExactDecimal(payload.monto).toFixed(2),
              propina: new ExactDecimal(payload.propinaMonto || 0).toFixed(2),
              metodoPago: 'efectivo',
              createdAt: new Date().toISOString(),
            },
          ],
        });
      }

      await cargarMapa();
      toast.success(
        `Cuenta ${folioProvisional} cobrada en efectivo (Modo Offline) y encolada para sincronización`,
      );
      setCobroOpen(false);
      setOrdenActiva(null);
      setItems([]);
      setSelectedMesa(null);
      setStep('mesas');
      return;
    }

    try {
      await api.operaciones.registrarPago({
        ordenId: Number(ordenActiva.id),
        monto: payload.monto,
        metodoPago: payload.metodoPago,
        propinaMonto: payload.propinaMonto,
      });

      await api.operaciones.cerrarOrden(ordenActiva.id);
      await api.impresion.imprimirTicket(ordenActiva.id).catch(() => null);
      await cargarMapa();

      toast.success(`Cuenta ${ordenActiva.folio} cobrada, cerrada y enviada a impresión`);
      setCobroOpen(false);
      setOrdenActiva(null);
      setItems([]);
      setSelectedMesa(null);
      setStep('mesas');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al procesar el cobro';
      toast.error(msg);
      throw err;
    }
  };

  const [ticketImprimible, setTicketImprimible] = useState<TicketOrdenData | null>(null);
  const [imprimiendoTicket, setImprimiendoTicket] = useState(false);
  const [facturarOrdenId, setFacturarOrdenId] = useState<string | null>(null);

  const handleImprimirTicket = async (orden: OrdenResponse, esReimpresion: boolean) => {
    setImprimiendoTicket(true);
    const mesaObj = mesas.find((m) => m.id === orden.mesaId);
    const propinaTotalStr = formatDecimalSum((orden.pagos ?? []).map((p) => p.propina || '0'));
    const propinaGreaterZero = new ExactDecimal(propinaTotalStr).greaterThan(0);
    const ticketData: TicketOrdenData = {
      id: orden.id,
      folio: orden.folio,
      mesa: mesaObj ? mesaObj.numeroMesa : orden.mesa?.numeroMesa || 'Para llevar',
      mesero: orden.mesero?.nombreCompleto || user?.nombreCompleto || user?.username || 'Mesero',
      subtotal: orden.subtotal,
      descuento: orden.descuento,
      impuestos: orden.impuestos,
      propina: propinaGreaterZero ? propinaTotalStr : undefined,
      total: orden.total,
      esReimpresion,
      esFolioProvisional: orden.folio.startsWith('PROV-'),
      items: (orden.detalles ?? []).map((it) => ({
        qty: it.cantidad,
        nombre: it.producto?.nombre ?? `Platillo #${it.productoId}`,
        total: formatDecimalMultiply(it.cantidad, it.precioUnitario),
        notas: it.notas,
      })),
    };
    setTicketImprimible(ticketData);

    try {
      if (esReimpresion) {
        await api.impresion.reimprimir({
          tipo: 'TICKET',
          ordenId: Number(orden.id),
          motivo: 'Reimpresión solicitada desde Comandero',
        });
        toast.success(`Reimpresión de ticket (${orden.folio}) encolada y registrada en auditoría`);
      } else {
        await api.impresion.imprimirTicket(orden.id);
        toast.success(`Ticket (${orden.folio}) enviado a impresora de caja`);
      }
    } catch {
      toast.info(
        'Sin impresora térmica activa en caja; abriendo diálogo de impresión del navegador...',
      );
      setTimeout(() => {
        if (typeof window !== 'undefined') window.print();
      }, 150);
    } finally {
      setImprimiendoTicket(false);
    }
  };

  const productosFiltrados = productos.filter((p) => {
    if (busqueda) return p.nombre.toLowerCase().includes(busqueda.toLowerCase());
    return selectedCat ? p.categoriaId === selectedCat : true;
  });

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (step === 'mesas') {
    // Agrupamos por las zonas activas del catálogo para que incluso zonas recién creadas sean visibles
    const gruposZona: Array<{ id: number; nombre: string; mesas: Mesa[] }> = zonasCatalogo.map(
      (z) => ({
        id: z.id,
        nombre: z.nombre,
        mesas: mesas.filter((m) => m.zona?.id === z.id || m.zona?.nombre === z.nombre),
      }),
    );

    const mesasSinZona = mesas.filter(
      (m) => !zonasCatalogo.some((z) => z.id === m.zona?.id || z.nombre === m.zona?.nombre),
    );
    if (mesasSinZona.length > 0) {
      gruposZona.push({ id: 0, nombre: 'General', mesas: mesasSinZona });
    }

    return (
      <div className="h-screen overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
        {/* Barra Superior de Configuración Rápida a Simple Vista */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <LayoutDashboard className="h-6 w-6 text-indigo-400" />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Mapa de Mesas y Comandera
              </h1>
              <p className="text-xs text-muted-foreground">
                Toca una mesa para abrir o agregar platillos a su cuenta
              </p>
            </div>
          </div>

          {canConfigureMapa && subVista === 'mapa' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowNuevaZona((v) => !v);
                  setShowNuevaMesa(false);
                }}
                className="touch-action flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/20"
              >
                <MapPin size={14} />+ Agregar Zona
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowNuevaMesa((v) => !v);
                  setShowNuevaZona(false);
                }}
                className="touch-action flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Plus size={14} />+ Agregar Mesa
              </button>

              <button
                type="button"
                onClick={() => setModoEdicionMapa((v) => !v)}
                className={cn(
                  'touch-action flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all',
                  modoEdicionMapa
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-white/5 text-muted-foreground hover:bg-white/10 hover:text-foreground',
                )}
              >
                <Settings2 size={14} />
                {modoEdicionMapa ? 'Terminar Edición' : 'Quitar Zonas / Mesas'}
              </button>
            </div>
          )}
        </div>

        {/* Pestañas: Mapa de Mesas vs Tickets Rápidos */}
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <button
            type="button"
            onClick={() => setSubVista('mapa')}
            className={cn(
              'touch-action flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all',
              subVista === 'mapa'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                : 'bg-white/5 text-muted-foreground hover:bg-white/10 hover:text-foreground',
            )}
          >
            <LayoutDashboard size={14} />
            Mapa de Mesas ({mesas.length})
          </button>
          <button
            type="button"
            onClick={() => setSubVista('tickets')}
            className={cn(
              'touch-action flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all',
              subVista === 'tickets'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                : 'bg-white/5 text-muted-foreground hover:bg-white/10 hover:text-foreground',
            )}
          >
            <ReceiptText size={14} />
            Cuentas y Tickets Rápidos ({ordenesActivasLista.length})
          </button>
        </div>

        {subVista === 'tickets' ? (
          <div>
            {ordenesActivasLista.length === 0 ? (
              <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-12 text-center text-muted-foreground">
                <ReceiptText size={48} className="mx-auto mb-3 opacity-20" />
                <p className="text-base font-semibold text-foreground">
                  No hay cuentas activas en este momento
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Abre una mesa en la pestaña de Mapa para comenzar a tomar pedidos.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {ordenesActivasLista.map((ord) => {
                  const totalItemsCount = ord.detalles.reduce((acc, d) => acc + d.cantidad, 0);
                  const tiempoMinutos = Math.max(
                    0,
                    Math.floor((now - new Date(ord.createdAt).getTime()) / 60000),
                  );

                  return (
                    <div
                      key={ord.id}
                      className="rounded-2xl border border-white/10 bg-zinc-950 p-5 flex flex-col justify-between gap-4 shadow-xl hover:border-white/20 transition-all"
                    >
                      <div>
                        <div className="flex items-center justify-between border-b border-white/10 pb-3">
                          <div>
                            <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider block">
                              {ord.mesa?.zona?.nombre || 'Salón'}
                            </span>
                            <h3 className="text-lg font-bold text-foreground">
                              {ord.mesa?.numeroMesa || `Mesa #${ord.mesaId}`}
                            </h3>
                          </div>
                          <div className="text-right">
                            <span className="text-xs font-mono text-muted-foreground block">
                              {ord.folio}
                            </span>
                            <span className="text-[11px] text-muted-foreground flex items-center justify-end gap-1">
                              <Clock size={11} /> {tiempoMinutos} min
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 max-h-48 overflow-y-auto divide-y divide-white/5 pr-1 space-y-1">
                          {ord.detalles.map((d) => (
                            <div
                              key={d.id}
                              className="pt-1.5 text-xs flex justify-between items-start gap-2"
                            >
                              <div className="flex items-start gap-1.5">
                                <span className="font-bold text-foreground">{d.cantidad}x</span>
                                <div>
                                  <span className="text-foreground">{d.producto?.nombre}</span>
                                  {d.notas && (
                                    <span className="block text-[10px] text-amber-300 italic">
                                      Nota: {d.notas}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className="font-mono text-muted-foreground shrink-0">
                                {formatMXN(Number(d.precioUnitario) * d.cantidad)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="border-t border-white/10 pt-3 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">
                            {totalItemsCount} {totalItemsCount === 1 ? 'producto' : 'productos'}
                          </span>
                          <div className="text-right">
                            <span className="text-[10px] text-muted-foreground uppercase block">
                              Total a Cobrar
                            </span>
                            <span className="text-xl font-bold text-emerald-400 font-mono">
                              {formatMXN(ord.total)}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleAbrirComandaTicket(ord)}
                            className="touch-action flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 py-2.5 text-xs font-semibold text-foreground transition-all"
                          >
                            <Plus size={13} /> Agregar más
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAbrirCobroTicket(ord)}
                            className="touch-action flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 py-2.5 text-xs font-bold text-black shadow-lg shadow-emerald-500/20 transition-all"
                          >
                            <ReceiptText size={13} /> Cobrar y Cerrar
                          </button>
                          <button
                            type="button"
                            disabled={imprimiendoTicket}
                            onClick={() => void handleImprimirTicket(ord, false)}
                            className="touch-action flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 py-2 text-[11px] font-semibold text-zinc-200 transition-all"
                          >
                            <Printer size={12} /> Imprimir Ticket
                          </button>
                          <button
                            type="button"
                            disabled={imprimiendoTicket}
                            onClick={() => void handleImprimirTicket(ord, true)}
                            className="touch-action flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 py-2 text-[11px] font-semibold text-amber-300 transition-all"
                          >
                            <RefreshCw size={12} /> Reimprimir
                          </button>
                          <button
                            type="button"
                            onClick={() => setFacturarOrdenId(String(ord.id))}
                            className="col-span-2 touch-action flex items-center justify-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 py-2 text-[11px] font-semibold text-indigo-200 transition-all"
                          >
                            Facturar (CFDI 4.0)
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div>
            {/* Panel rápido superior: Crear Nueva Zona */}
            {showNuevaZona && (
              <form
                onSubmit={handleCrearZonaRapida}
                className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4"
              >
                <div className="flex-1 min-w-[200px]">
                  <label className="text-xs font-semibold text-indigo-200">
                    Nombre de la nueva zona (ej. Jardín, Terraza, Planta Alta)
                  </label>
                  <input
                    required
                    value={nombreNuevaZona}
                    onChange={(e) => setNombreNuevaZona(e.target.value)}
                    placeholder="Ej. Jardín"
                    className="input mt-1 bg-black/40 text-sm"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNuevaZona(false)}
                    className="btn btn-secondary text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoMapa}
                    className="btn btn-primary text-xs"
                  >
                    {guardandoMapa ? 'Guardando...' : 'Guardar Zona'}
                  </button>
                </div>
              </form>
            )}

            {/* Panel rápido superior: Crear Nueva Mesa */}
            {showNuevaMesa && (
              <form
                onSubmit={handleCrearMesaRapida}
                className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4"
              >
                <div className="min-w-[160px]">
                  <label className="text-xs font-semibold text-emerald-200">Zona</label>
                  <select
                    value={nuevaMesaData.zonaId}
                    onChange={(e) =>
                      setNuevaMesaData({ ...nuevaMesaData, zonaId: Number(e.target.value) })
                    }
                    className="input mt-1 bg-black/40 text-sm"
                  >
                    {zonasCatalogo.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[140px]">
                  <label className="text-xs font-semibold text-emerald-200">
                    Clave / Número de Mesa
                  </label>
                  <input
                    required
                    value={nuevaMesaData.numeroMesa}
                    onChange={(e) =>
                      setNuevaMesaData({ ...nuevaMesaData, numeroMesa: e.target.value })
                    }
                    placeholder="Ej. M-04 o T-04"
                    className="input mt-1 bg-black/40 text-sm"
                  />
                </div>
                <div className="w-28">
                  <label className="text-xs font-semibold text-emerald-200">Personas</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={nuevaMesaData.capacidad}
                    onChange={(e) =>
                      setNuevaMesaData({ ...nuevaMesaData, capacidad: e.target.value })
                    }
                    className="input mt-1 bg-black/40 text-sm"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNuevaMesa(false)}
                    className="btn btn-secondary text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoMapa}
                    className="btn btn-primary text-xs"
                  >
                    {guardandoMapa ? 'Guardando...' : 'Guardar Mesa'}
                  </button>
                </div>
              </form>
            )}

            {gruposZona.map((grupo) => (
              <div
                key={grupo.id || grupo.nombre}
                className="mb-8 rounded-2xl border border-white/5 bg-white/[0.02] p-4 animate-in fade-in duration-300"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      {grupo.nombre}
                    </h2>
                    <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-muted-foreground">
                      {grupo.mesas.length} {grupo.mesas.length === 1 ? 'mesa' : 'mesas'}
                    </span>
                  </div>

                  {canConfigureMapa && (
                    <div className="flex items-center gap-2">
                      {grupo.id > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setNuevaMesaData({
                              numeroMesa: `${grupo.nombre.slice(0, 1).toUpperCase()}-0${grupo.mesas.length + 1}`,
                              zonaId: grupo.id,
                              capacidad: '4',
                            });
                            setShowNuevaMesa(true);
                            setShowNuevaZona(false);
                          }}
                          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-white/10"
                        >
                          + Mesa en {grupo.nombre}
                        </button>
                      )}

                      {modoEdicionMapa && grupo.id > 0 && (
                        <button
                          type="button"
                          disabled={guardandoMapa}
                          onClick={() =>
                            void handleEliminarZonaRapida({
                              id: grupo.id,
                              nombre: grupo.nombre,
                            })
                          }
                          className="flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-300 hover:bg-red-500/25"
                        >
                          <Trash2 size={13} />
                          Quitar zona {grupo.nombre}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {grupo.mesas.map((mesa) => {
                    const isAvailable = mesa.estado === 'disponible';
                    const isDirty = mesa.estado === 'sucia';

                    return (
                      <div key={mesa.id} className="relative">
                        <button
                          type="button"
                          onClick={() => void selectMesa(mesa)}
                          className={cn(
                            'touch-action group relative flex min-h-[100px] w-full flex-col items-center justify-center gap-1 rounded-2xl border p-4 transition-all hover:shadow-glass-sm',
                            isAvailable
                              ? 'border-green-500/20 bg-green-500/5 hover:bg-green-500/10'
                              : isDirty
                                ? 'border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20'
                                : 'border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/15',
                          )}
                        >
                          <div
                            className={cn(
                              'text-2xl font-bold tracking-tight',
                              isAvailable
                                ? 'text-green-500'
                                : isDirty
                                  ? 'text-amber-400'
                                  : 'text-blue-400',
                            )}
                          >
                            {mesa.numeroMesa}
                          </div>
                          <div className="text-xs font-medium capitalize text-muted-foreground flex items-center gap-1">
                            {isDirty && <Sparkles size={12} />}
                            {isDirty ? 'Limpiar mesa' : mesa.estado}
                          </div>
                          {mesa.capacidad && (
                            <div className="text-[11px] text-muted-foreground/70">
                              {mesa.capacidad} pers.
                            </div>
                          )}
                        </button>

                        {modoEdicionMapa && mesa.estado !== 'ocupada' && (
                          <button
                            type="button"
                            title={`Eliminar mesa ${mesa.numeroMesa}`}
                            onClick={() => void handleEliminarMesaRapida(mesa)}
                            className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-red-600 text-white shadow-lg hover:bg-red-500"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const hayNoEnviadosEnOrden =
    ordenActiva?.detalles?.some((d) => d.enviadoACocina === false) ?? false;

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="glass flex items-center gap-4 px-4 py-3 z-10">
          <button
            type="button"
            onClick={() => {
              setStep('mesas');
              setSelectedMesa(null);
              setOrdenActiva(null);
              setItems([]);
            }}
            className="touch-action flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 hover:bg-white/10"
          >
            <ArrowLeft size={20} className="text-foreground" />
          </button>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Mesa {selectedMesa?.numeroMesa} {ordenActiva ? `· ${ordenActiva.folio}` : ''}
            </h2>
            <p className="text-xs text-muted-foreground">{selectedMesa?.zona?.nombre}</p>
          </div>

          <div className="ml-auto relative w-64 hidden sm:block">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              placeholder="Buscar producto..."
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                if (e.target.value) setSelectedCat(null);
              }}
              className="w-full rounded-full border border-white/10 bg-black/40 py-2 pl-9 pr-4 text-sm text-foreground focus:border-white/20 focus:outline-none focus:ring-1 focus:ring-white/20"
            />
          </div>
        </div>

        {!busqueda && (
          <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-white/5 p-4 no-scrollbar">
            {categorias.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCat(cat.id)}
                className={cn(
                  'touch-action whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-medium transition-all',
                  selectedCat === cat.id
                    ? 'border-white/20 bg-white text-black shadow-glass-sm'
                    : 'border-white/10 bg-transparent text-muted-foreground hover:bg-white/5 hover:text-foreground',
                )}
              >
                {cat.nombre}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 animate-in fade-in duration-300">
          {productosFiltrados.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-muted-foreground">
              <UtensilsCrossed size={48} className="mb-4 opacity-20" strokeWidth={1} />
              <p>No hay productos disponibles.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {productosFiltrados.map((prod) => {
                const qty = items
                  .filter((i) => i.productoId === prod.id)
                  .reduce((acc, i) => acc + i.cantidad, 0);

                const isAgotado = !prod.disponible || prod.stockStatus === 'agotado';
                const isPocas = prod.stockStatus === 'pocas_piezas';

                return (
                  <button
                    key={prod.id}
                    type="button"
                    disabled={isAgotado}
                    onClick={() => addItem(prod)}
                    className={cn(
                      'touch-action relative flex min-h-[125px] flex-col justify-between rounded-2xl border p-4 text-left transition-all',
                      isAgotado
                        ? 'border-red-500/20 bg-red-950/15 opacity-60 cursor-not-allowed'
                        : qty > 0
                          ? 'border-accent/50 bg-accent/10 shadow-glass-sm ring-1 ring-accent/20'
                          : 'border-white/10 bg-card hover:bg-white/5',
                    )}
                  >
                    {qty > 0 && (
                      <div className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-white shadow-glass-sm">
                        {qty}
                      </div>
                    )}
                    <div>
                      <span className="text-sm font-medium text-foreground leading-snug block">
                        {prod.nombre}
                      </span>
                      {prod.descripcion && (
                        <span className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5 block">
                          {prod.descripcion}
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-1 border-t border-white/5 pt-2">
                      <span className="text-sm font-bold text-foreground">
                        {formatMXN(prod.precio)}
                      </span>

                      {/* Indicador de Stock para el Mesero */}
                      {isAgotado ? (
                        <span className="rounded-md bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                          ✕ Agotado
                        </span>
                      ) : isPocas ? (
                        <span className="rounded-md bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 animate-pulse">
                          ⚠ Quedan {prod.stockEstimado}
                        </span>
                      ) : prod.stockEstimado !== null && prod.stockEstimado !== undefined ? (
                        <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                          ● {prod.stockEstimado} disp.
                        </span>
                      ) : (
                        <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                          ● En stock
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Panel Derecho: Cuenta Activa + Comanda con Notas Rápidas */}
      <div className="glass z-20 flex w-96 shrink-0 flex-col border-l border-white/10 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 p-4">
          <h3 className="font-semibold text-foreground">
            {ordenActiva ? `Cuenta ${ordenActiva.folio}` : 'Nueva Comanda'}{' '}
            {totalItems > 0 && <span className="ml-1 text-muted-foreground">(+{totalItems})</span>}
          </h3>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setItems([])}
              className="text-xs font-medium text-red-400 hover:text-red-300"
            >
              Limpiar
            </button>
          )}
        </div>

        {/* Resumen de Orden Activa (totales oficiales del servidor) */}
        {ordenActiva && (
          <div className="border-b border-white/10 bg-blue-500/5 p-4 space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Subtotal servidor</span>
              <span>{formatMXN(ordenActiva.subtotal)}</span>
            </div>
            {Number(ordenActiva.descuento) > 0 && (
              <div className="flex justify-between text-xs text-amber-400">
                <span>Descuento</span>
                <span>-{formatMXN(ordenActiva.descuento)}</span>
              </div>
            )}
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>IVA (16%)</span>
              <span>{formatMXN(ordenActiva.impuestos)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-foreground pt-1 border-t border-white/10">
              <span>Total oficial</span>
              <span>{formatMXN(ordenActiva.total)}</span>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-2">
              {hayNoEnviadosEnOrden && (
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => void handleEnviarPendientesCocina()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 py-2 text-xs font-bold text-black transition-colors"
                >
                  <ChefHat size={15} />
                  Enviar platillos pendientes a Cocina
                </button>
              )}
              <button
                type="button"
                onClick={() => setCobroOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 py-2.5 text-xs font-semibold text-white transition-colors"
              >
                <CreditCard size={15} />
                Cobrar Cuenta
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={imprimiendoTicket}
                  onClick={() => void handleImprimirTicket(ordenActiva, false)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 py-2 text-[11px] font-semibold text-zinc-200 transition-colors"
                >
                  <Printer size={13} />
                  Imprimir Ticket
                </button>
                <button
                  type="button"
                  disabled={imprimiendoTicket}
                  onClick={() => void handleImprimirTicket(ordenActiva, true)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 py-2 text-[11px] font-semibold text-amber-300 transition-colors"
                >
                  <RefreshCw size={13} />
                  Reimprimir Ticket
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Platillos por enviar (con botones fáciles de notas rápidas) */}
          {items.length > 0 && (
            <div className="space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                Platillos por enviar a cocina
              </div>
              {items.map((item) => (
                <div
                  key={item.lineId}
                  className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground leading-tight">
                      {item.nombre}
                    </span>
                    <span className="text-sm font-semibold text-foreground">
                      {formatMXN(Number(item.precioUnitario) * item.cantidad)}
                    </span>
                  </div>

                  {/* Controles de cantidad y borrar */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center rounded-lg bg-black/50 p-1 ring-1 ring-white/10">
                      <button
                        type="button"
                        onClick={() => updateCantidad(item.lineId, -1)}
                        className="touch-action flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10 text-muted-foreground"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-8 text-center text-sm font-bold">{item.cantidad}</span>
                      <button
                        type="button"
                        onClick={() => updateCantidad(item.lineId, 1)}
                        className="touch-action flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10 text-muted-foreground"
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(item.lineId)}
                      className="touch-action p-1.5 text-muted-foreground hover:text-red-400"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  {/* Botones rápidos de notas para alimentos */}
                  <div className="pt-1 border-t border-white/5 space-y-2">
                    <div className="flex items-center gap-1 text-[11px] font-medium text-amber-300">
                      <MessageSquarePlus size={12} />
                      <span>Notas de preparación (toca para agregar):</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {NOTAS_RAPIDAS.map((chip) => {
                        const activa = item.notas
                          .toLowerCase()
                          .split(',')
                          .map((s) => s.trim())
                          .includes(chip.toLowerCase());
                        return (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => toggleNotaRapida(item.lineId, chip)}
                            className={cn(
                              'rounded-lg px-2 py-1 text-[11px] font-medium transition-all',
                              activa
                                ? 'bg-amber-500 text-black font-bold'
                                : 'bg-white/5 text-muted-foreground hover:bg-white/10 hover:text-foreground',
                            )}
                          >
                            {chip}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={item.notas}
                      onChange={(e) => updateNotas(item.lineId, e.target.value)}
                      placeholder="Escribir nota libre (ej. sin sal, alergia...)"
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-amber-500/50 focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Platillos ya registrados en la orden activa */}
          {ordenActiva && ordenActiva.detalles && ordenActiva.detalles.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Platillos en la cuenta ({ordenActiva.detalles.length})
              </div>
              {ordenActiva.detalles.map((det) => {
                const st = (det.estado || det.estadoCocina || 'PENDIENTE').toUpperCase();
                return (
                  <div
                    key={det.id}
                    className="rounded-xl border border-white/5 bg-white/[0.03] p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground">
                        {det.cantidad}x {det.producto?.nombre || `Prod #${det.productoId}`}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase',
                          st === 'LISTO'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : st === 'PREPARANDO'
                              ? 'bg-blue-500/20 text-blue-300'
                              : 'bg-amber-500/20 text-amber-300',
                        )}
                      >
                        {st}
                      </span>
                    </div>
                    {det.notas && (
                      <div className="text-[11px] text-amber-300">Nota: {det.notas}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {items.length === 0 && (!ordenActiva || ordenActiva.detalles.length === 0) && (
            <div className="flex h-full flex-col items-center justify-center text-center opacity-50 py-12">
              <UtensilsCrossed size={32} className="mb-3 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Selecciona platillos del menú para armar la comanda y agregar notas
              </p>
            </div>
          )}
        </div>

        {/* Barra Inferior de Envío a Cocina */}
        {items.length > 0 && (
          <div className="border-t border-white/10 bg-black/40 p-4 backdrop-blur-md">
            <div className="mb-3 flex justify-between text-sm text-muted-foreground">
              <span>Importe nueva ronda</span>
              <span className="font-semibold text-foreground">{formatMXN(importePreliminar)}</span>
            </div>

            <button
              type="button"
              onClick={() => void enviarOrden()}
              disabled={enviando}
              className="touch-action flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 font-bold text-black hover:bg-emerald-400 disabled:opacity-50"
            >
              {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send size={18} />}
              {enviando
                ? 'Enviando a Cocina...'
                : ordenActiva
                  ? 'Agregar Ronda y Enviar a Cocina'
                  : 'Enviar Comanda a Cocina'}
            </button>
          </div>
        )}
      </div>

      {ordenActiva && (
        <CobroModal
          isOpen={cobroOpen}
          onClose={() => setCobroOpen(false)}
          totalOriginal={ordenActiva.total}
          isOffline={
            (typeof navigator !== 'undefined' && !navigator.onLine) ||
            ordenActiva.folio.startsWith('PROV-')
          }
          onCobrar={handleCobrar}
        />
      )}

      {ticketImprimible && (
        <TicketImpreso
          orden={ticketImprimible}
          empresa={{
            nombre: 'GastroManager MX',
            direccion: 'Sucursal Principal',
            rfc: 'XAXX010101000',
          }}
        />
      )}

      <FacturarOrdenModal
        open={facturarOrdenId !== null}
        ordenIdInicial={facturarOrdenId ?? ''}
        onClose={() => setFacturarOrdenId(null)}
      />
    </div>
  );
}
