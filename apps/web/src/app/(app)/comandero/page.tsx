'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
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
  Loader2
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface Categoria { id: number; nombre: string; color: string | null; _count?: { productos: number } }
interface Producto { id: number; nombre: string; precio: string; categoriaId: number; disponible: boolean }
interface ItemOrden { productoId: number; nombre: string; precio: number; cantidad: number; notas: string }
interface Mesa { id: number; numeroMesa: string; estado: string; zona?: { nombre: string } }

export default function ComanderoPage() {
  const { token } = useAuth();

  const [step, setStep] = useState<'mesas' | 'menu'>('mesas');
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [selectedMesa, setSelectedMesa] = useState<Mesa | null>(null);
  const [selectedCat, setSelectedCat] = useState<number | null>(null);
  const [items, setItems] = useState<ItemOrden[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [exito, setExito] = useState(false);
  const [loading, setLoading] = useState(true);

  // Cargar datos
  useEffect(() => {
    if (!token) return;
    Promise.all([
      api.operaciones.mesas(token),
      api.catalogo.categorias(token),
      api.catalogo.productos(token),
    ]).then(([m, c, p]) => {
      setMesas(m);
      setCategorias(c);
      setProductos(p);
      if (c.length > 0) setSelectedCat(c[0].id);
      setLoading(false);
    });
  }, [token]);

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
          i.productoId === prod.id ? { ...i, cantidad: i.cantidad + 1 } : i
        );
      }
      return [...prev, {
        productoId: prod.id,
        nombre: prod.nombre,
        precio: Number(prod.precio),
        cantidad: 1,
        notas: '',
      }];
    });
    // Micro-feedback para no saturar los toasts
    navigator.vibrate?.(50);
  }, []);

  const updateCantidad = useCallback((productoId: number, delta: number) => {
    setItems((prev) =>
      prev
        .map((i) => i.productoId === productoId ? { ...i, cantidad: i.cantidad + delta } : i)
        .filter((i) => i.cantidad > 0)
    );
    navigator.vibrate?.(50);
  }, []);

  const removeItem = useCallback((productoId: number) => {
    setItems((prev) => prev.filter((i) => i.productoId !== productoId));
  }, []);

  const subtotal = items.reduce((sum, i) => sum + i.precio * i.cantidad, 0);
  const totalItems = items.reduce((sum, i) => sum + i.cantidad, 0);

  const enviarOrden = async () => {
    if (!token || !selectedMesa || items.length === 0) return;
    setEnviando(true);
    try {
      await api.operaciones.crearOrden(token, {
        mesaId: selectedMesa.id,
        numComensales: 1,
        detalles: items.map((i) => ({
          productoId: i.productoId,
          cantidad: i.cantidad,
          notas: i.notas || undefined,
        })),
      });
      setExito(true);
      setItems([]);
      toast.success('¡Orden enviada a cocina!');
      
      const m = await api.operaciones.mesas(token);
      setMesas(m);
      
      setTimeout(() => {
        setExito(false);
        setStep('mesas');
        setSelectedMesa(null);
      }, 1500);
    } catch (err: any) {
      toast.error('Error al enviar la orden: ' + err.message);
    } finally {
      setEnviando(false);
    }
  };

  const selectMesa = (mesa: Mesa) => {
    setSelectedMesa(mesa);
    setItems([]);
    setStep('menu');
  };

  // ═══ PANTALLA DE CARGA (Skeleton UI) ═══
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

  // ═══ PANTALLA DE ÉXITO ═══
  if (exito) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-6 bg-background animate-in fade-in zoom-in-95 duration-300">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-green-500/10 ring-1 ring-green-500/20">
          <CheckCircle2 size={48} className="text-green-500" strokeWidth={1.5} />
        </div>
        <div className="text-center">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">¡Orden en marcha!</h2>
          <p className="text-muted-foreground mt-2">Enviando a cocina para la Mesa {selectedMesa?.numeroMesa}</p>
        </div>
      </div>
    );
  }

  // ═══ PASO 1: SELECCIONAR MESA ═══
  if (step === 'mesas') {
    const zonas = new Map<string, Mesa[]>();
    mesas.forEach((m) => {
      const zonaName = m.zona?.nombre || 'Sin zona';
      if (!zonas.has(zonaName)) zonas.set(zonaName, []);
      zonas.get(zonaName)!.push(m);
    });

    return (
      <div className="h-screen overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
        <div className="mb-8 flex items-center gap-3">
          <LayoutDashboard className="h-6 w-6 text-muted-foreground" />
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Apertura de Mesa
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
                
                return (
                  <button
                    key={mesa.id}
                    onClick={() => selectMesa(mesa)}
                    className={cn(
                      "touch-action group relative flex min-h-[100px] flex-col items-center justify-center gap-1 rounded-2xl border p-4 transition-all hover:shadow-glass-sm",
                      isAvailable 
                        ? "border-green-500/20 bg-green-500/5 hover:bg-green-500/10"
                        : "border-white/10 bg-card hover:bg-white/5 opacity-70"
                    )}
                  >
                    <div className={cn(
                      "text-2xl font-bold tracking-tight",
                      isAvailable ? "text-green-500" : "text-foreground"
                    )}>
                      {mesa.numeroMesa}
                    </div>
                    <div className="text-xs font-medium capitalize text-muted-foreground">
                      {mesa.estado}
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

  // ═══ PASO 2: TOMAR ORDEN (Split View) ═══
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      
      {/* Panel Izquierdo: Catálogo */}
      <div className="flex flex-1 flex-col overflow-hidden">
        
        {/* Topbar */}
        <div className="glass flex items-center gap-4 px-4 py-3 z-10">
          <button
            onClick={() => { setStep('mesas'); setSelectedMesa(null); setItems([]); }}
            className="touch-action flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 hover:bg-white/10"
          >
            <ArrowLeft size={20} className="text-foreground" />
          </button>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Mesa {selectedMesa?.numeroMesa}
            </h2>
            <p className="text-xs text-muted-foreground">
              {selectedMesa?.zona?.nombre}
            </p>
          </div>
          
          <div className="ml-auto relative w-64 hidden sm:block">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              placeholder="Buscar producto..."
              value={busqueda}
              onChange={(e) => { setBusqueda(e.target.value); if (e.target.value) setSelectedCat(null); }}
              className="w-full rounded-full border border-white/10 bg-black/40 py-2 pl-9 pr-4 text-sm text-foreground focus:border-white/20 focus:outline-none focus:ring-1 focus:ring-white/20"
            />
          </div>
        </div>

        {/* Categorías (Píldoras) */}
        {!busqueda && (
          <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-white/5 p-4 no-scrollbar">
            {categorias.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCat(cat.id)}
                className={cn(
                  "touch-action whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-medium transition-all",
                  selectedCat === cat.id
                    ? "border-white/20 bg-white text-black shadow-glass-sm"
                    : "border-white/10 bg-transparent text-muted-foreground hover:bg-white/5 hover:text-foreground"
                )}
              >
                {cat.nombre}
              </button>
            ))}
          </div>
        )}

        {/* Grid de Productos */}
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
                    onClick={() => addItem(prod)}
                    className={cn(
                      "touch-action relative flex min-h-[120px] flex-col justify-between rounded-2xl border p-4 text-left transition-all",
                      qty > 0
                        ? "border-accent/50 bg-accent/10 shadow-glass-sm ring-1 ring-accent/20"
                        : "border-white/10 bg-card hover:bg-white/5"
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
                      ${Number(prod.precio).toFixed(2)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Panel Derecho: Carrito (Glassmorphism Sidebar) */}
      <div className="glass z-20 flex w-80 shrink-0 flex-col border-l border-white/10 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 p-4">
          <h3 className="font-semibold text-foreground">
            Orden <span className="ml-1 text-muted-foreground">({totalItems})</span>
          </h3>
          {items.length > 0 && (
            <button
              onClick={() => setItems([])}
              className="text-xs font-medium text-red-400 hover:text-red-300"
            >
              Limpiar
            </button>
          )}
        </div>

        {/* Lista de Items */}
        <div className="flex-1 overflow-y-auto p-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center opacity-50">
              <UtensilsCrossed size={32} className="mb-3 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">El carrito está vacío</p>
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <div key={item.productoId} className="group relative rounded-xl border border-white/5 bg-black/20 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-foreground leading-tight">
                      {item.nombre}
                    </span>
                    <span className="text-sm font-semibold text-foreground">
                      ${(item.precio * item.cantidad).toFixed(2)}
                    </span>
                  </div>
                  
                  <div className="mt-3 flex items-center justify-between">
                    {/* Controles de cantidad */}
                    <div className="flex items-center rounded-lg bg-black/40 p-1 ring-1 ring-white/5">
                      <button
                        onClick={() => updateCantidad(item.productoId, -1)}
                        className="touch-action flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10 text-muted-foreground"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-8 text-center text-sm font-medium">
                        {item.cantidad}
                      </span>
                      <button
                        onClick={() => updateCantidad(item.productoId, 1)}
                        className="touch-action flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10 text-muted-foreground"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    
                    <button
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

        {/* Checkout Footer */}
        {items.length > 0 && (
          <div className="border-t border-white/10 bg-black/40 p-4 backdrop-blur-md">
            <div className="mb-2 flex justify-between text-sm text-muted-foreground">
              <span>Subtotal</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            <div className="mb-4 flex justify-between text-lg font-bold text-foreground">
              <span>Total <span className="text-xs font-normal text-muted-foreground">c/IVA</span></span>
              <span className="text-accent">${(subtotal * 1.16).toFixed(2)}</span>
            </div>
            
            <button
              onClick={enviarOrden}
              disabled={enviando}
              className="touch-action flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 font-semibold text-black hover:bg-white/90 disabled:opacity-50"
            >
              {enviando ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Send size={18} />
              )}
              {enviando ? 'Enviando...' : 'Enviar a Cocina'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
