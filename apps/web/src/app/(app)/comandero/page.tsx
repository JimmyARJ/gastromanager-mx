'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Minus,
  Send,
  X,
  Search,
  ArrowLeft,
  Trash2,
  Check,
} from 'lucide-react';

interface Categoria { id: number; nombre: string; color: string | null; _count?: { productos: number } }
interface Producto { id: number; nombre: string; precio: string; categoriaId: number; disponible: boolean }
interface ItemOrden { productoId: number; nombre: string; precio: number; cantidad: number; notas: string }
interface Mesa { id: number; numeroMesa: string; estado: string; zona?: { nombre: string } }

export default function ComanderoPage() {
  const { token } = useAuth();

  // Estado principal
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

  // Filtrar productos
  const productosFiltrados = productos.filter((p) => {
    if (!p.disponible) return false;
    if (busqueda) return p.nombre.toLowerCase().includes(busqueda.toLowerCase());
    if (selectedCat) return p.categoriaId === selectedCat;
    return true;
  });

  // Agregar producto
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
  }, []);

  // Modificar cantidad
  const updateCantidad = useCallback((productoId: number, delta: number) => {
    setItems((prev) =>
      prev
        .map((i) => i.productoId === productoId ? { ...i, cantidad: i.cantidad + delta } : i)
        .filter((i) => i.cantidad > 0)
    );
  }, []);

  // Eliminar item
  const removeItem = useCallback((productoId: number) => {
    setItems((prev) => prev.filter((i) => i.productoId !== productoId));
  }, []);

  // Total
  const subtotal = items.reduce((sum, i) => sum + i.precio * i.cantidad, 0);
  const totalItems = items.reduce((sum, i) => sum + i.cantidad, 0);

  // Enviar orden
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
      // Recargar mesas
      const m = await api.operaciones.mesas(token);
      setMesas(m);
      setTimeout(() => {
        setExito(false);
        setStep('mesas');
        setSelectedMesa(null);
      }, 1500);
    } catch (err: any) {
      alert('Error: ' + err.message);
    } finally {
      setEnviando(false);
    }
  };

  // Seleccionar mesa
  const selectMesa = (mesa: Mesa) => {
    setSelectedMesa(mesa);
    setItems([]);
    setStep('menu');
  };

  if (loading) {
    return (
      <div style={{ padding: '2rem', color: 'var(--text-muted)' }}>Cargando comandero...</div>
    );
  }

  // ═══ PANTALLA DE EXITO ═══
  if (exito) {
    return (
      <div style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '1rem',
      }}>
        <div style={{
          width: '80px',
          height: '80px',
          borderRadius: '50%',
          backgroundColor: 'var(--success)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          <Check size={40} color="white" />
        </div>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Orden enviada</h2>
        <p style={{ color: 'var(--text-muted)' }}>
          Mesa {selectedMesa?.numeroMesa}
        </p>
      </div>
    );
  }

  // ═══ PASO 1: SELECCIONAR MESA ═══
  if (step === 'mesas') {
    // Agrupar por zona
    const zonas = new Map<string, Mesa[]>();
    mesas.forEach((m) => {
      const zonaName = m.zona?.nombre || 'Sin zona';
      if (!zonas.has(zonaName)) zonas.set(zonaName, []);
      zonas.get(zonaName)!.push(m);
    });

    return (
      <div style={{ padding: '1.5rem' }}>
        <h1 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '1.5rem' }}>
          Seleccionar mesa
        </h1>

        {Array.from(zonas.entries()).map(([zona, mesasZona]) => (
          <div key={zona} style={{ marginBottom: '1.5rem' }}>
            <h2 style={{
              fontSize: '0.8125rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              marginBottom: '0.75rem',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}>
              {zona}
            </h2>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
              gap: '0.75rem',
            }}>
              {mesasZona.map((mesa) => {
                const colors: Record<string, { bg: string; border: string; text: string }> = {
                  disponible: { bg: 'rgba(34, 197, 94, 0.08)', border: 'rgba(34, 197, 94, 0.3)', text: 'var(--success)' },
                  ocupada: { bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.3)', text: 'var(--danger)' },
                  reservada: { bg: 'rgba(59, 130, 246, 0.08)', border: 'rgba(59, 130, 246, 0.3)', text: 'var(--info)' },
                  sucia: { bg: 'rgba(245, 158, 11, 0.08)', border: 'rgba(245, 158, 11, 0.3)', text: 'var(--warning)' },
                };
                const c = colors[mesa.estado] || colors.disponible;

                return (
                  <button
                    key={mesa.id}
                    onClick={() => selectMesa(mesa)}
                    style={{
                      padding: '1rem',
                      borderRadius: '0.75rem',
                      border: `1px solid ${c.border}`,
                      backgroundColor: c.bg,
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'transform 0.1s ease',
                    }}
                  >
                    <div style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {mesa.numeroMesa}
                    </div>
                    <div style={{
                      fontSize: '0.6875rem',
                      color: c.text,
                      fontWeight: 500,
                      textTransform: 'capitalize',
                      marginTop: '0.25rem',
                    }}>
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

  // ═══ PASO 2: TOMAR ORDEN ═══
  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      {/* Panel izquierdo: Menu */}
      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid var(--border)',
        overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          padding: '0.75rem 1rem',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          backgroundColor: 'var(--bg-secondary)',
        }}>
          <button
            onClick={() => { setStep('mesas'); setSelectedMesa(null); setItems([]); }}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
              padding: '0.25rem',
              display: 'flex',
            }}
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <span style={{ fontWeight: 600, fontSize: '0.9375rem' }}>
              Mesa {selectedMesa?.numeroMesa}
            </span>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginLeft: '0.5rem' }}>
              {selectedMesa?.zona?.nombre}
            </span>
          </div>
        </div>

        {/* Busqueda */}
        <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border)' }}>
          <div style={{ position: 'relative' }}>
            <Search size={16} style={{
              position: 'absolute',
              left: '0.75rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }} />
            <input
              className="input"
              placeholder="Buscar producto..."
              value={busqueda}
              onChange={(e) => { setBusqueda(e.target.value); if (e.target.value) setSelectedCat(null); }}
              style={{ paddingLeft: '2.25rem' }}
            />
          </div>
        </div>

        {/* Categorias - tabs */}
        {!busqueda && (
          <div style={{
            display: 'flex',
            gap: '0.375rem',
            padding: '0.625rem 1rem',
            overflowX: 'auto',
            borderBottom: '1px solid var(--border)',
            flexShrink: 0,
          }}>
            {categorias.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCat(cat.id)}
                style={{
                  padding: '0.375rem 0.875rem',
                  borderRadius: '9999px',
                  fontSize: '0.8125rem',
                  fontWeight: selectedCat === cat.id ? 600 : 400,
                  border: '1px solid',
                  borderColor: selectedCat === cat.id ? (cat.color || 'var(--accent)') : 'var(--border)',
                  backgroundColor: selectedCat === cat.id
                    ? `${cat.color || 'var(--accent)'}20`
                    : 'transparent',
                  color: selectedCat === cat.id
                    ? (cat.color || 'var(--accent)')
                    : 'var(--text-secondary)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {cat.nombre}
              </button>
            ))}
          </div>
        )}

        {/* Grid de productos */}
        <div style={{
          flex: 1,
          overflow: 'auto',
          padding: '0.75rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: '0.5rem',
          alignContent: 'start',
        }}>
          {productosFiltrados.map((prod) => {
            const qty = items.find((i) => i.productoId === prod.id)?.cantidad || 0;
            return (
              <button
                key={prod.id}
                onClick={() => addItem(prod)}
                style={{
                  padding: '0.875rem',
                  borderRadius: '0.625rem',
                  border: qty > 0
                    ? '2px solid var(--accent)'
                    : '1px solid var(--border)',
                  backgroundColor: qty > 0 ? 'rgba(99, 102, 241, 0.08)' : 'var(--bg-card)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  position: 'relative',
                  transition: 'all 0.1s ease',
                }}
              >
                {qty > 0 && (
                  <div style={{
                    position: 'absolute',
                    top: '-6px',
                    right: '-6px',
                    width: '22px',
                    height: '22px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--accent)',
                    color: 'white',
                    fontSize: '0.6875rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    {qty}
                  </div>
                )}
                <div style={{
                  fontSize: '0.8125rem',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  marginBottom: '0.375rem',
                  lineHeight: 1.3,
                }}>
                  {prod.nombre}
                </div>
                <div style={{
                  fontSize: '0.875rem',
                  fontWeight: 700,
                  color: 'var(--accent)',
                }}>
                  ${Number(prod.precio).toFixed(2)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Panel derecho: Resumen de orden */}
      <div style={{
        width: '320px',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--bg-secondary)',
        flexShrink: 0,
      }}>
        <div style={{
          padding: '1rem',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600 }}>
            Orden ({totalItems} {totalItems === 1 ? 'item' : 'items'})
          </h3>
          {items.length > 0 && (
            <button
              onClick={() => setItems([])}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--danger)',
                fontSize: '0.75rem',
                fontWeight: 500,
              }}
            >
              Limpiar
            </button>
          )}
        </div>

        {/* Items */}
        <div style={{ flex: 1, overflow: 'auto', padding: '0.5rem' }}>
          {items.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: '3rem 1rem',
              color: 'var(--text-muted)',
              fontSize: '0.8125rem',
            }}>
              Selecciona productos del menu
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.productoId}
                style={{
                  padding: '0.75rem',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  marginBottom: '0.5rem',
                }}>
                  <div style={{
                    fontSize: '0.8125rem',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    flex: 1,
                  }}>
                    {item.nombre}
                  </div>
                  <button
                    onClick={() => removeItem(item.productoId)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      padding: '0.125rem',
                      flexShrink: 0,
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    backgroundColor: 'var(--bg-tertiary)',
                    borderRadius: '0.375rem',
                    padding: '0.125rem',
                  }}>
                    <button
                      onClick={() => updateCantidad(item.productoId, -1)}
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '0.25rem',
                        border: 'none',
                        backgroundColor: 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Minus size={14} />
                    </button>
                    <span style={{
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      minWidth: '1.5rem',
                      textAlign: 'center',
                      color: 'var(--text-primary)',
                    }}>
                      {item.cantidad}
                    </span>
                    <button
                      onClick={() => updateCantidad(item.productoId, 1)}
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '0.25rem',
                        border: 'none',
                        backgroundColor: 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <span style={{
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                  }}>
                    ${(item.precio * item.cantidad).toFixed(2)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer con totales */}
        {items.length > 0 && (
          <div style={{
            padding: '1rem',
            borderTop: '1px solid var(--border)',
          }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginBottom: '0.375rem',
              fontSize: '0.8125rem',
              color: 'var(--text-secondary)',
            }}>
              <span>Subtotal</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginBottom: '1rem',
              fontSize: '1.125rem',
              fontWeight: 700,
              color: 'var(--text-primary)',
            }}>
              <span>Total</span>
              <span>${(subtotal * 1.16).toFixed(2)}</span>
            </div>
            <button
              className="btn btn-primary btn-lg"
              onClick={enviarOrden}
              disabled={enviando}
              style={{ width: '100%' }}
            >
              <Send size={18} />
              {enviando ? 'Enviando...' : 'Enviar a cocina'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
