'use client';

import { useAuth } from '@/lib/auth-context';
import { api, Categoria, Producto, Mesa, OrdenResponse } from '@/lib/api';
import { useEffect, useState, useCallback } from 'react';
import { toast } from 'sonner';
import {
  Plus,
  Minus,
  Send,
  Search,
  ArrowLeft,
  Trash2,
  CheckCircle2,
  UtensilsCrossed,
  LayoutDashboard,
  Loader2,
  CreditCard,
  Sparkles,
} from 'lucide-react';
import { cn, formatMXN } from '@/lib/utils';
import { CobroModal, CobroSubmitPayload } from '@/components/comandero/cobro-modal';

interface ItemOrden {
  productoId: number;
  nombre: string;
  precioUnitario: string;
  cantidad: number;
  notas: string;
}

export default function ComanderoPage() {
  const { user } = useAuth();

  const [step, setStep] = useState<'mesas' | 'menu'>('mesas');
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [selectedMesa, setSelectedMesa] = useState<Mesa | null>(null);
  const [ordenActiva, setOrdenActiva] = useState<OrdenResponse | null>(null);
  const [selectedCat, setSelectedCat] = useState<number | null>(null);
  const [items, setItems] = useState<ItemOrden[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [exito, setExito] = useState(false);
  const [loading, setLoading] = useState(true);
  const [cobroOpen, setCobroOpen] = useState(false);

  const cargarCatalogoYMesas = useCallback(async () => {
    if (!user) return;
    try {
      const [m, c, p] = await Promise.all([
        api.operaciones.mesas(),
        api.catalogo.categorias(),
        api.catalogo.productos(),
      ]);
      setMesas(m);
      setCategorias(c);
      setProductos(p);
      if (c.length > 0 && selectedCat === null) {
        setSelectedCat(c[0].id);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al cargar datos del comandero';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [user, selectedCat]);

  useEffect(() => {
    const timer = setTimeout(() => { void cargarCatalogoYMesas(); }, 0);
    return () => clearTimeout(timer);
  }, [cargarCatalogoYMesas]);

  const productosFiltrados = productos.filter((p) => {
    if (!p.disponible) return false;
    if (busqueda) return p.nombre.toLowerCase().includes(busqueda.toLowerCase());
    if (selectedCat) return p.categoriaId === selectedCat;
    return true;
  });

  const addItem = useCallback((prod: Producto) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.productoId === prod.id);
      if (existing) {
        return prev.map((i) =>
          i.productoId === prod.id ? { ...i, cantidad: i.cantidad + 1 } : i,
        );
      }
      return [
        ...prev,
        {
          productoId: prod.id,
          nombre: prod.nombre,
          precioUnitario: prod.precio,
          cantidad: 1,
          notas: '',
        },
      ];
    });
    navigator.vibrate?.(50);
  }, []);

  const updateCantidad = useCallback((productoId: number, delta: number) => {
    setItems((prev) =>
      prev
        .map((i) => (i.productoId === productoId ? { ...i, cantidad: i.cantidad + delta } : i))
        .filter((i) => i.cantidad > 0),
    );
    navigator.vibrate?.(50);
  }, []);

  const removeItem = useCallback((productoId: number) => {
    setItems((prev) => prev.filter((i) => i.productoId !== productoId));
  }, []);

  const importePreliminar = items.reduce(
    (sum, i) => sum + Number(i.precioUnitario) * i.cantidad,
    0,
  );
  const totalItems = items.reduce((sum, i) => sum + i.cantidad, 0);

  const enviarOrden = async () => {
    if (!user || !selectedMesa || items.length === 0) return;
    setEnviando(true);
    try {
      const detallesPayload = items.map((i) => ({
        productoId: i.productoId,
        cantidad: i.cantidad,
        notas: i.notas || undefined,
      }));

      if (ordenActiva) {
        const updated = await api.operaciones.addItems(ordenActiva.id, detallesPayload);
        setOrdenActiva(updated);
        toast.success('¡Platillos agregados a la orden!');
      } else {
        const created = await api.operaciones.crearOrden({
          mesaId: selectedMesa.id,
          numComensales: 1,
          detalles: detallesPayload,
        });
        setOrdenActiva(created);
        toast.success('¡Orden enviada a cocina!');
      }

      setExito(true);
      setItems([]);

      const m = await api.operaciones.mesas();
      setMesas(m);

      setTimeout(() => {
        setExito(false);
        setStep('mesas');
        setSelectedMesa(null);
        setOrdenActiva(null);
      }, 1200);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al enviar la orden';
      toast.error('Error al enviar la orden: ' + message);
    } finally {
      setEnviando(false);
    }
  };

  const selectMesa = async (mesa: Mesa) => {
    if (mesa.estado === 'sucia') {
      try {
        await api.operaciones.updateMesa(mesa.id, 'disponible');
        toast.success(`Mesa ${mesa.numeroMesa} marcada como disponible`);
        await cargarCatalogoYMesas();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error al actualizar mesa';
        toast.error(msg);
      }
      return;
    }

    setSelectedMesa(mesa);
    setItems([]);
    setOrdenActiva(null);

    if (mesa.estado === 'ocupada') {
      try {
        const ordenes = await api.operaciones.ordenesMesa(mesa.id);
        if (ordenes.length > 0) {
          setOrdenActiva(ordenes[0]);
        }
      } catch {
        // Si no se pudo cargar la orden activa, permite abrir nueva
      }
    }

    setStep('menu');
  };

  const handleCobrar = async (payload: CobroSubmitPayload) => {
    if (!ordenActiva) return;
    try {
      await api.operaciones.registrarPago({
        ordenId: ordenActiva.id,
        monto: payload.monto,
        metodoPago: payload.metodoPago,
        propinaMonto: payload.propinaMonto,
      });
      await api.operaciones.cerrarOrden(ordenActiva.id);
      toast.success(`Cuenta ${ordenActiva.folio} cobrada y cerrada`);
      setOrdenActiva(null);
      setSelectedMesa(null);
      setStep('mesas');
      await cargarCatalogoYMesas();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al procesar el cobro';
      toast.error(message);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen flex-col bg-background p-6">
        <div className="mb-8 h-8 w-48 animate-pulse rounded-lg bg-white/5" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/5" />
          ))}
        </div>
      </div>
    );
  }

  if (exito) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-6 bg-background animate-in fade-in zoom-in-95 duration-300">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-green-500/10 ring-1 ring-green-500/20">
          <CheckCircle2 size={48} className="text-green-500" strokeWidth={1.5} />
        </div>
        <div className="text-center">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">¡Orden en marcha!</h2>
          <p className="text-muted-foreground mt-2">
            Enviada a cocina para la Mesa {selectedMesa?.numeroMesa}
          </p>
        </div>
      </div>
    );
  }

  if (step === 'mesas') {
    const zonas = new Map<string, Mesa[]>();
    mesas.forEach((m) => {
      const zonaName = m.zona?.nombre || 'Sin zona';
      const lista = zonas.get(zonaName) ?? [];
      lista.push(m);
      zonas.set(zonaName, lista);
    });

    return (
      <div className="h-screen overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
        <div className="mb-8 flex items-center gap-3">
          <LayoutDashboard className="h-6 w-6 text-muted-foreground" />
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Mapa de Mesas
          </h1>
        </div>

        {Array.from(zonas.entries()).map(([zona, mesasZona]) => (
          <div key={zona} className="mb-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <h2 className="mb-4 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              {zona}
            </h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {mesasZona.map((mesa) => {
                const isAvailable = mesa.estado === 'disponible';
                const isDirty = mesa.estado === 'sucia';

                return (
                  <button
                    key={mesa.id}
                    type="button"
                    onClick={() => void selectMesa(mesa)}
                    className={cn(
                      'touch-action group relative flex min-h-[100px] flex-col items-center justify-center gap-1 rounded-2xl border p-4 transition-all hover:shadow-glass-sm',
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
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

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
              Mesa {selectedMesa?.numeroMesa}{' '}
              {ordenActiva ? `· ${ordenActiva.folio}` : ''}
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
                const qty = items.find((i) => i.productoId === prod.id)?.cantidad || 0;

                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => addItem(prod)}
                    className={cn(
                      'touch-action relative flex min-h-[120px] flex-col justify-between rounded-2xl border p-4 text-left transition-all',
                      qty > 0
                        ? 'border-accent/50 bg-accent/10 shadow-glass-sm ring-1 ring-accent/20'
                        : 'border-white/10 bg-card hover:bg-white/5',
                    )}
                  >
                    {qty > 0 && (
                      <div className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-white shadow-glass-sm">
                        {qty}
                      </div>
                    )}
                    <span className="text-sm font-medium text-foreground leading-snug">
                      {prod.nombre}
                    </span>
                    <span className="mt-2 text-sm font-semibold text-muted-foreground">
                      {formatMXN(prod.precio)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Panel Derecho: Cuenta Activa + Carrito */}
      <div className="glass z-20 flex w-80 shrink-0 flex-col border-l border-white/10 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 p-4">
          <h3 className="font-semibold text-foreground">
            {ordenActiva ? `Cuenta ${ordenActiva.folio}` : 'Nueva Orden'}{' '}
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
            <button
              type="button"
              onClick={() => setCobroOpen(true)}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 py-2.5 text-xs font-semibold text-white transition-colors"
            >
              <CreditCard size={15} />
              Cobrar Cuenta
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center opacity-50">
              <UtensilsCrossed size={32} className="mb-3 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {ordenActiva ? 'Selecciona platillos para agregar ronda' : 'El carrito está vacío'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <div
                  key={item.productoId}
                  className="group relative rounded-xl border border-white/5 bg-black/20 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-foreground leading-tight">
                      {item.nombre}
                    </span>
                    <span className="text-sm font-semibold text-foreground">
                      {formatMXN(Number(item.precioUnitario) * item.cantidad)}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center rounded-lg bg-black/40 p-1 ring-1 ring-white/5">
                      <button
                        type="button"
                        onClick={() => updateCantidad(item.productoId, -1)}
                        className="touch-action flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10 text-muted-foreground"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-8 text-center text-sm font-medium">{item.cantidad}</span>
                      <button
                        type="button"
                        onClick={() => updateCantidad(item.productoId, 1)}
                        className="touch-action flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10 text-muted-foreground"
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(item.productoId)}
                      className="touch-action p-2 text-muted-foreground hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-white/10 bg-black/40 p-4 backdrop-blur-md">
            <div className="mb-4 flex justify-between text-sm text-muted-foreground">
              <span>Importe platillos (sin IVA)</span>
              <span className="font-semibold text-foreground">{formatMXN(importePreliminar)}</span>
            </div>

            <button
              type="button"
              onClick={() => void enviarOrden()}
              disabled={enviando}
              className="touch-action flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 font-semibold text-black hover:bg-white/90 disabled:opacity-50"
            >
              {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send size={18} />}
              {enviando
                ? 'Enviando...'
                : ordenActiva
                  ? 'Agregar a Orden'
                  : 'Enviar a Cocina'}
            </button>
          </div>
        )}
      </div>

      {ordenActiva && (
        <CobroModal
          isOpen={cobroOpen}
          onClose={() => setCobroOpen(false)}
          totalOriginal={Number(ordenActiva.total)}
          onCobrar={handleCobrar}
        />
      )}
    </div>
  );
}
