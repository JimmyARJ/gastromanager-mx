'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  api,
  ApiError,
  InsumoItem,
  ProveedorItem,
  CompraItem,
  Producto,
  RecetaProductoResponse,
  ReporteInventarioCostosResponse,
  UnidadMedida,
} from '@/lib/api';
import {
  Package,
  Truck,
  ClipboardCheck,
  ChefHat,
  BarChart3,
  Plus,
  AlertTriangle,
  Download,
  Upload,
  Trash2,
  Lock,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import {
  formatCantidad,
  formatCantidadConUnidad,
  formatCosto,
  formatUnidadHumana,
} from '@/lib/utils';

type InventarioTab = 'insumos' | 'compras' | 'conteo' | 'recetas' | 'reportes';

interface CsvPreviewRow {
  fila: number;
  nombre: string;
  unidadMedida: UnidadMedida;
  stockMinimo: string;
  costoUnitario: string;
  stockInicial: string;
  error?: string;
}

const UNIDADES: UnidadMedida[] = ['kg', 'g', 'lt', 'ml', 'pza'];
const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

function tieneFormulaPeligrosa(val: string): boolean {
  const trimmed = val.trim();
  return trimmed.length > 0 && FORMULA_PREFIXES.some((p) => trimmed.startsWith(p));
}

export default function InventarioPage() {
  const [activeTab, setActiveTab] = useState<InventarioTab>('insumos');
  const [lockedFeature, setLockedFeature] = useState<{
    locked: boolean;
    message: string;
    planRequerido: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Insumos state
  const [insumos, setInsumos] = useState<InsumoItem[]>([]);
  const [soloStockBajo, setSoloStockBajo] = useState(false);
  const [loadingInsumos, setLoadingInsumos] = useState(true);

  // Nuevo insumo form
  const [nuevoInsumo, setNuevoInsumo] = useState({
    nombre: '',
    unidadMedida: 'kg' as UnidadMedida,
    stockMinimo: '1',
    stockInicial: '0',
    costoUnitario: '0',
  });

  // Merma / Ajuste modal state
  const [accionModal, setAccionModal] = useState<{
    tipo: 'merma' | 'ajuste';
    insumo: InsumoItem;
    cantidad: string;
    motivo: string;
  } | null>(null);

  // CSV Import state
  const [csvRawText, setCsvRawText] = useState('');
  const [csvPreview, setCsvPreview] = useState<CsvPreviewRow[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);

  // Proveedores y Compras state
  const [proveedores, setProveedores] = useState<ProveedorItem[]>([]);
  const [compras, setCompras] = useState<CompraItem[]>([]);
  const [nuevoProveedor, setNuevoProveedor] = useState({
    nombre: '',
    rfc: '',
    contacto: '',
    telefono: '',
  });
  const [nuevaCompra, setNuevaCompra] = useState<{
    proveedorId: string;
    folioFactura: string;
    notas: string;
    detalles: Array<{ insumoId: number; cantidad: string; costoUnitario: string }>;
  }>({
    proveedorId: '',
    folioFactura: '',
    notas: '',
    detalles: [],
  });

  // Conteo físico state
  const [conteoValores, setConteoValores] = useState<Record<number, string>>({});
  const [conteoNotas, setConteoNotas] = useState('');
  const [savingConteo, setSavingConteo] = useState(false);

  // Recetas state
  const [productos, setProductos] = useState<Producto[]>([]);
  const [selectedProductoId, setSelectedProductoId] = useState<number | null>(null);
  const [recetaActual, setRecetaActual] = useState<RecetaProductoResponse | null>(null);
  const [recetaDraft, setRecetaDraft] = useState<
    Array<{ insumoId: number; cantidadRequerida: string; mermaEsperadaPct: string }>
  >([]);
  const [savingReceta, setSavingReceta] = useState(false);

  // Reportes state
  const [reporteDesde, setReporteDesde] = useState('');
  const [reporteHasta, setReporteHasta] = useState('');
  const [reporteData, setReporteData] = useState<ReporteInventarioCostosResponse | null>(null);
  const [loadingReporte, setLoadingReporte] = useState(false);

  const loadInsumos = useCallback(async (filtroBajo = soloStockBajo) => {
    setLoadingInsumos(true);
    setErrorMsg('');
    try {
      const list = await api.inventario.insumos(filtroBajo);
      setInsumos(list);
      setLockedFeature(null);
      const mapConteo: Record<number, string> = {};
      for (const item of list) {
        mapConteo[item.id] = formatCantidad(item.stockActual);
      }
      setConteoValores(mapConteo);
    } catch (err) {
      if (err instanceof ApiError && err.status === 402 && err.code === 'FUNCION_NO_INCLUIDA') {
        setLockedFeature({
          locked: true,
          message: err.message,
          planRequerido: err.payload.planRequerido ?? 'PRO',
        });
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Error al cargar insumos');
      }
    } finally {
      setLoadingInsumos(false);
    }
  }, [soloStockBajo]);

  const loadProveedoresYCompras = useCallback(async () => {
    try {
      const [provList, compList] = await Promise.all([
        api.inventario.proveedores(),
        api.inventario.compras(),
      ]);
      setProveedores(provList);
      setCompras(compList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al cargar compras');
    }
  }, []);

  const loadCatalogoProductos = useCallback(async () => {
    try {
      const prods = await api.catalogo.productos();
      setProductos(prods);
      if (prods.length > 0 && selectedProductoId === null) {
        setSelectedProductoId(prods[0].id);
      }
    } catch {
      // Silencioso
    }
  }, [selectedProductoId]);

  const loadRecetaProducto = useCallback(async (productoId: number) => {
    try {
      const rec = await api.inventario.getReceta(productoId);
      setRecetaActual(rec);
      setRecetaDraft(
        rec.ingredientes.map((ing) => ({
          insumoId: ing.insumoId,
          cantidadRequerida: formatCantidad(ing.cantidadRequerida),
          mermaEsperadaPct: formatCantidad(ing.mermaEsperadaPct),
        })),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al cargar receta');
    }
  }, []);

  const loadReportes = useCallback(async () => {
    setLoadingReporte(true);
    setErrorMsg('');
    try {
      const rep = await api.inventario.reportes(
        reporteDesde || undefined,
        reporteHasta || undefined,
      );
      setReporteData(rep);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al cargar reporte de costos');
    } finally {
      setLoadingReporte(false);
    }
  }, [reporteDesde, reporteHasta]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadInsumos(soloStockBajo);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadInsumos, soloStockBajo]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (activeTab === 'compras') {
        void loadProveedoresYCompras();
      } else if (activeTab === 'recetas') {
        void loadCatalogoProductos();
      } else if (activeTab === 'reportes') {
        void loadReportes();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [activeTab, loadProveedoresYCompras, loadCatalogoProductos, loadReportes]);

  useEffect(() => {
    if (activeTab === 'recetas' && selectedProductoId !== null) {
      const timer = setTimeout(() => {
        void loadRecetaProducto(selectedProductoId);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [activeTab, selectedProductoId, loadRecetaProducto]);

  const handleCrearInsumo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await api.inventario.crearInsumo({
        nombre: nuevoInsumo.nombre,
        unidadMedida: nuevoInsumo.unidadMedida,
        stockMinimo: nuevoInsumo.stockMinimo,
        stockInicial: nuevoInsumo.stockInicial,
        costoUnitario: nuevoInsumo.costoUnitario,
      });
      setNuevoInsumo({
        nombre: '',
        unidadMedida: 'kg',
        stockMinimo: '1',
        stockInicial: '0',
        costoUnitario: '0',
      });
      setSuccessMsg('Insumo registrado correctamente.');
      await loadInsumos(soloStockBajo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al crear insumo');
    }
  };

  const handleConfirmarAccionStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accionModal) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (accionModal.tipo === 'merma') {
        await api.inventario.registrarMerma({
          insumoId: accionModal.insumo.id,
          cantidad: accionModal.cantidad,
          motivo: accionModal.motivo,
        });
        setSuccessMsg(`Merma registrada para ${accionModal.insumo.nombre}.`);
      } else {
        await api.inventario.registrarAjuste({
          insumoId: accionModal.insumo.id,
          cantidad: accionModal.cantidad,
          motivo: accionModal.motivo,
        });
        setSuccessMsg(`Ajuste registrado para ${accionModal.insumo.nombre}.`);
      }
      setAccionModal(null);
      await loadInsumos(soloStockBajo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al registrar movimiento');
    }
  };

  const handleDescargarPlantillaCsv = () => {
    const contenido = [
      'nombre,unidadMedida,stockMinimo,costoUnitario,stockInicial',
      'Carne al Pastor,kg,5,145.5,20',
      'Tortilla Taquera de Maiz,kg,5,22,25',
      'Aguacate Hass,kg,3,68,12',
    ].join('\n');
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'plantilla_insumos_gastromanager.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleArchivoCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length <= 1) {
      setErrorMsg('El archivo CSV no contiene filas de datos.');
      return;
    }

    const dataLines = lines.slice(1);
    if (dataLines.length > 500) {
      setErrorMsg('El archivo CSV excede el máximo permitido de 500 filas.');
      return;
    }

    const parsed: CsvPreviewRow[] = dataLines.map((line, idx) => {
      const cols = line.split(',').map((c) => c.trim());
      const [
        nombre = '',
        unidadRaw = 'kg',
        stockMinimo = '0.0000',
        costoUnitario = '0.0000',
        stockInicial = '0.0000',
      ] = cols;
      const unidadLower = unidadRaw.toLowerCase() as UnidadMedida;
      let rowError: string | undefined;

      if (!nombre) {
        rowError = 'Nombre vacío';
      } else if (cols.some((c) => tieneFormulaPeligrosa(c))) {
        rowError = 'Fórmula CSV peligrosa (=, +, -, @) no permitida';
      } else if (!UNIDADES.includes(unidadLower)) {
        rowError = `Unidad inválida (${unidadRaw})`;
      } else if (
        Number.isNaN(Number(stockMinimo)) ||
        Number.isNaN(Number(costoUnitario)) ||
        Number.isNaN(Number(stockInicial))
      ) {
        rowError = 'Cantidades o costos no numéricos';
      }

      return {
        fila: idx + 2,
        nombre,
        unidadMedida: UNIDADES.includes(unidadLower) ? unidadLower : 'kg',
        stockMinimo,
        costoUnitario,
        stockInicial,
        error: rowError,
      };
    });

    setCsvRawText(text);
    setCsvPreview(parsed);
  };

  const handleConfirmarImportacionCsv = async () => {
    const conErrores = csvPreview.filter((r) => r.error);
    if (conErrores.length > 0) {
      setErrorMsg('Corrige las filas marcadas con error antes de importar.');
      return;
    }
    setImportingCsv(true);
    setErrorMsg('');
    try {
      const res = await api.inventario.importarCsv(csvRawText, true);
      setSuccessMsg(`Se importaron ${res.insertados} insumos correctamente.`);
      setCsvPreview([]);
      setCsvRawText('');
      await loadInsumos(soloStockBajo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al importar CSV');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleCrearProveedor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await api.inventario.crearProveedor({
        nombre: nuevoProveedor.nombre,
        rfc: nuevoProveedor.rfc || undefined,
        contacto: nuevoProveedor.contacto || undefined,
        telefono: nuevoProveedor.telefono || undefined,
      });
      setNuevoProveedor({ nombre: '', rfc: '', contacto: '', telefono: '' });
      setSuccessMsg('Proveedor creado correctamente.');
      await loadProveedoresYCompras();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al crear proveedor');
    }
  };

  const handleRegistrarCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nuevaCompra.detalles.length === 0) {
      setErrorMsg('Agrega al menos un insumo a la compra.');
      return;
    }
    setErrorMsg('');
    try {
      await api.inventario.registrarCompra({
        proveedorId: nuevaCompra.proveedorId ? Number(nuevaCompra.proveedorId) : undefined,
        folioFactura: nuevaCompra.folioFactura || undefined,
        notas: nuevaCompra.notas || undefined,
        detalles: nuevaCompra.detalles,
      });
      setNuevaCompra({
        proveedorId: '',
        folioFactura: '',
        notas: '',
        detalles: [],
      });
      setSuccessMsg('Compra registrada y costo promedio ponderado actualizado.');
      await Promise.all([loadProveedoresYCompras(), loadInsumos(soloStockBajo)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al registrar compra');
    }
  };

  // Umbral configurable de "stock bajo" por insumo (se edita en la pestaña Conteo Físico)
  const [umbralValores, setUmbralValores] = useState<Record<number, string>>({});

  const handleGuardarUmbral = async (ins: InsumoItem) => {
    const valor = (umbralValores[ins.id] ?? '').trim();
    if (valor === '' || !/^\d+(\.\d{1,4})?$/.test(valor)) {
      setErrorMsg('El aviso de stock bajo debe ser un número positivo (ej. 5 o 2.5).');
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await api.inventario.actualizarInsumo(ins.id, { stockMinimo: valor });
      setSuccessMsg(`Aviso de stock bajo de ${ins.nombre} actualizado a ${valor}.`);
      setUmbralValores((prev) => {
        const copy = { ...prev };
        delete copy[ins.id];
        return copy;
      });
      await loadInsumos(soloStockBajo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el aviso de stock');
    }
  };

  const handleGuardarConteoFisico = async () => {
    setSavingConteo(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const items = insumos.map((ins) => ({
        insumoId: ins.id,
        stockContado: conteoValores[ins.id] ?? ins.stockActual,
      }));
      const res = await api.inventario.registrarConteoFisico({
        motivo: conteoNotas || undefined,
        items,
      });
      setSuccessMsg(
        `Conteo físico guardado (${res.loteId}). Ajustes aplicados: ${res.ajustesAplicados}.`,
      );
      setConteoNotas('');
      await loadInsumos(soloStockBajo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar conteo físico');
    } finally {
      setSavingConteo(false);
    }
  };

  const handleGuardarReceta = async () => {
    if (selectedProductoId === null) return;
    setSavingReceta(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const updated = await api.inventario.upsertReceta(selectedProductoId, recetaDraft);
      setRecetaActual(updated);
      setSuccessMsg(`Receta actualizada. Food Cost: ${updated.foodCostPct}%`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar receta');
    } finally {
      setSavingReceta(false);
    }
  };

  const handleExportarReporteCsv = () => {
    if (!reporteData) return;
    const lines = [
      'Producto,UnidadesVendidas,VentasSinIVA,CostoTeoricoTotal,FoodCostPct',
      ...reporteData.foodCost.porProducto.map(
        (p) =>
          `"${p.nombre}",${p.unidadesVendidas},${p.ventasSinIva},${p.costoTeorico},${p.foodCostPct}`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'reporte_food_cost_gastromanager.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (lockedFeature?.locked) {
    return (
      <div className="p-8 max-w-3xl mx-auto">
        <div className="card p-8 text-center border border-indigo-500/30 bg-indigo-500/5">
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center mx-auto mb-4">
            <Lock size={28} />
          </div>
          <h1 className="text-xl font-bold mb-2">
            Inventario, Recetas y Food Cost (Plan {lockedFeature.planRequerido})
          </h1>
          <p className="text-sm text-zinc-400 mb-6">{lockedFeature.message}</p>
          <Link
            href="/configuracion?tab=billing"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 transition-colors"
          >
            <Sparkles size={16} />
            Actualizar a Plan {lockedFeature.planRequerido}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.375rem', fontWeight: 700 }}>
            Inventario, Recetas y Costos
          </h1>
          <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            Control de existencias con Costo Promedio Ponderado (CPP), explosión de insumos y Food Cost
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg('')} className="text-red-300 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={15} />
            {successMsg}
          </span>
          <button onClick={() => setSuccessMsg('')} className="text-emerald-300 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* Pestañas */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          marginBottom: '1.5rem',
          borderBottom: '1px solid var(--border)',
          paddingBottom: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        {[
          { key: 'insumos' as const, label: 'Insumos y CSV', icon: Package },
          { key: 'compras' as const, label: 'Proveedores y Compras', icon: Truck },
          { key: 'conteo' as const, label: 'Conteo Físico', icon: ClipboardCheck },
          { key: 'recetas' as const, label: 'Recetas y Food Cost', icon: ChefHat },
          { key: 'reportes' as const, label: 'Reportes de Costos', icon: BarChart3 },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className="btn"
            style={{
              backgroundColor: activeTab === t.key ? 'var(--accent)' : 'var(--bg-tertiary)',
              color: activeTab === t.key ? 'white' : 'var(--text-secondary)',
              fontSize: '0.8125rem',
            }}
          >
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: INSUMOS E IMPORTACIÓN CSV */}
      {activeTab === 'insumos' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Formulario crear insumo */}
            <form onSubmit={handleCrearInsumo} className="card p-5 space-y-4 h-fit">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Plus size={16} /> Nuevo Insumo
              </h3>
              <div>
                <label className="text-xs text-zinc-400">Nombre *</label>
                <input
                  className="input mt-1"
                  required
                  value={nuevoInsumo.nombre}
                  onChange={(e) => setNuevoInsumo({ ...nuevoInsumo, nombre: e.target.value })}
                  placeholder="Ej. Carne al Pastor"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Unidad *</label>
                <select
                  className="input mt-1"
                  value={nuevoInsumo.unidadMedida}
                  onChange={(e) =>
                    setNuevoInsumo({
                      ...nuevoInsumo,
                      unidadMedida: e.target.value as UnidadMedida,
                    })
                  }
                >
                  {UNIDADES.map((u) => (
                    <option key={u} value={u}>
                      {u.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-zinc-400">Stock Mín.</label>
                  <input
                    className="input mt-1"
                    value={nuevoInsumo.stockMinimo}
                    onChange={(e) =>
                      setNuevoInsumo({ ...nuevoInsumo, stockMinimo: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Stock Inicial</label>
                  <input
                    className="input mt-1"
                    value={nuevoInsumo.stockInicial}
                    onChange={(e) =>
                      setNuevoInsumo({ ...nuevoInsumo, stockInicial: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Costo Unit.</label>
                  <input
                    className="input mt-1"
                    value={nuevoInsumo.costoUnitario}
                    onChange={(e) =>
                      setNuevoInsumo({ ...nuevoInsumo, costoUnitario: e.target.value })
                    }
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary w-full text-xs">
                Guardar Insumo
              </button>
            </form>

            {/* Importación CSV */}
            <div className="card p-5 lg:col-span-2 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold">Importación Masiva por CSV</h3>
                  <p className="text-xs text-zinc-400">
                    Máximo 500 filas. Protegido contra inyección de fórmulas (=, +, -, @).
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleDescargarPlantillaCsv}
                    className="btn btn-secondary text-xs"
                  >
                    <Download size={14} /> Plantilla CSV
                  </button>
                  <label className="btn btn-primary text-xs cursor-pointer">
                    <Upload size={14} /> Subir CSV
                    <input
                      type="file"
                      accept=".csv"
                      onChange={handleArchivoCsv}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
              </div>

              {csvPreview.length > 0 && (
                <div className="space-y-2">
                  <div className="max-h-44 overflow-auto border border-zinc-800 rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-zinc-900 text-zinc-400">
                        <tr>
                          <th className="p-2">Fila</th>
                          <th className="p-2">Nombre</th>
                          <th className="p-2">Unidad</th>
                          <th className="p-2">Stock Inicial</th>
                          <th className="p-2">Costo</th>
                          <th className="p-2">Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {csvPreview.map((r) => (
                          <tr
                            key={r.fila}
                            className={
                              r.error ? 'bg-red-500/10 text-red-200' : 'border-t border-zinc-800'
                            }
                          >
                            <td className="p-2">{r.fila}</td>
                            <td className="p-2">{r.nombre}</td>
                            <td className="p-2">{r.unidadMedida}</td>
                            <td className="p-2">{r.stockInicial}</td>
                            <td className="p-2">${r.costoUnitario}</td>
                            <td className="p-2">{r.error ? `Error: ${r.error}` : 'OK'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCsvPreview([]);
                        setCsvRawText('');
                      }}
                      className="btn btn-secondary text-xs"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={importingCsv || csvPreview.some((r) => Boolean(r.error))}
                      onClick={handleConfirmarImportacionCsv}
                      className="btn btn-primary text-xs"
                    >
                      {importingCsv ? 'Importando...' : `Confirmar (${csvPreview.length} filas)`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Tabla de Insumos */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold">Catálogo de Insumos ({insumos.length})</h3>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={soloStockBajo}
                  onChange={(e) => setSoloStockBajo(e.target.checked)}
                />
                Mostrar solo stock bajo mínimo
              </label>
            </div>

            {loadingInsumos ? (
              <div className="text-xs text-zinc-400 py-6 text-center">Cargando insumos...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="py-2 px-3">Insumo</th>
                      <th className="py-2 px-3">Unidad</th>
                      <th className="py-2 px-3">Stock Actual</th>
                      <th className="py-2 px-3">Stock Mínimo</th>
                      <th className="py-2 px-3">Costo Promedio (CPP)</th>
                      <th className="py-2 px-3">Valor Activo</th>
                      <th className="py-2 px-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {insumos.map((ins) => {
                      const negativo = Number(ins.stockActual) < 0;
                      return (
                        <tr
                          key={ins.id}
                          className={`border-b border-zinc-800/60 ${
                            negativo
                              ? 'bg-red-500/10'
                              : ins.bajoStock
                                ? 'bg-amber-500/10'
                                : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 font-medium flex items-center gap-2">
                            {(ins.bajoStock || negativo) && (
                              <AlertTriangle
                                size={14}
                                className={negativo ? 'text-red-400' : 'text-amber-400'}
                              />
                            )}
                            {ins.nombre}
                          </td>
                          <td className="py-2.5 px-3 capitalize">
                            {formatUnidadHumana(ins.unidadMedida, ins.stockActual)} ({ins.unidadMedida})
                          </td>
                          <td
                            className={`py-2.5 px-3 font-semibold ${
                              negativo
                                ? 'text-red-400'
                                : ins.bajoStock
                                  ? 'text-amber-300'
                                  : 'text-emerald-400'
                            }`}
                          >
                            {formatCantidadConUnidad(ins.stockActual, ins.unidadMedida)}
                          </td>
                          <td className="py-2.5 px-3 text-zinc-400">
                            {formatCantidadConUnidad(ins.stockMinimo, ins.unidadMedida)}
                          </td>
                          <td className="py-2.5 px-3">
                            {formatCosto(ins.costoPromedio)} / {ins.unidadMedida}
                          </td>
                          <td className="py-2.5 px-3 font-medium">
                            {formatCosto(ins.valorInventario)}
                          </td>
                          <td className="py-2.5 px-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() =>
                                setAccionModal({
                                  tipo: 'merma',
                                  insumo: ins,
                                  cantidad: '1',
                                  motivo: 'CADUCIDAD',
                                })
                              }
                              className="rounded bg-amber-500/20 px-2 py-1 text-amber-300 hover:bg-amber-500/30"
                            >
                              Merma
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setAccionModal({
                                  tipo: 'ajuste',
                                  insumo: ins,
                                  cantidad: '1',
                                  motivo: 'Ajuste manual auditado',
                                })
                              }
                              className="rounded bg-indigo-500/20 px-2 py-1 text-indigo-300 hover:bg-indigo-500/30"
                            >
                              Ajustar
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Modal Merma / Ajuste */}
          {accionModal && (
            <form
              onSubmit={handleConfirmarAccionStock}
              className="card p-5 border border-indigo-500/40 max-w-md space-y-3"
            >
              <h4 className="text-sm font-bold">
                {accionModal.tipo === 'merma' ? 'Registrar Merma' : 'Registrar Ajuste Manual'} —{' '}
                {accionModal.insumo.nombre}
              </h4>
              <div>
                <label className="text-xs text-zinc-400">
                  {accionModal.tipo === 'merma'
                    ? 'Cantidad a descontar (> 0)'
                    : 'Cantidad de ajuste (+ o -)'}
                </label>
                <input
                  className="input mt-1"
                  required
                  value={accionModal.cantidad}
                  onChange={(e) =>
                    setAccionModal({ ...accionModal, cantidad: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Motivo *</label>
                <input
                  className="input mt-1"
                  required
                  value={accionModal.motivo}
                  onChange={(e) =>
                    setAccionModal({ ...accionModal, motivo: e.target.value })
                  }
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAccionModal(null)}
                  className="btn btn-secondary text-xs"
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary text-xs">
                  Confirmar
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: PROVEEDORES Y COMPRAS */}
      {activeTab === 'compras' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Crear proveedor */}
          <form onSubmit={handleCrearProveedor} className="card p-5 space-y-4 h-fit">
            <h3 className="text-sm font-semibold">Nuevo Proveedor</h3>
            <input
              className="input"
              required
              placeholder="Razón social o nombre *"
              value={nuevoProveedor.nombre}
              onChange={(e) => setNuevoProveedor({ ...nuevoProveedor, nombre: e.target.value })}
            />
            <input
              className="input"
              placeholder="RFC"
              value={nuevoProveedor.rfc}
              onChange={(e) => setNuevoProveedor({ ...nuevoProveedor, rfc: e.target.value })}
            />
            <input
              className="input"
              placeholder="Contacto"
              value={nuevoProveedor.contacto}
              onChange={(e) =>
                setNuevoProveedor({ ...nuevoProveedor, contacto: e.target.value })
              }
            />
            <input
              className="input"
              placeholder="Teléfono"
              value={nuevoProveedor.telefono}
              onChange={(e) =>
                setNuevoProveedor({ ...nuevoProveedor, telefono: e.target.value })
              }
            />
            <button type="submit" className="btn btn-primary w-full text-xs">
              Guardar Proveedor
            </button>
          </form>

          {/* Recepción de Compra */}
          <div className="lg:col-span-2 space-y-6">
            <form onSubmit={handleRegistrarCompra} className="card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Recepción de Mercancía (Compra)</h3>
                <button
                  type="button"
                  onClick={() => {
                    if (insumos.length === 0) return;
                    setNuevaCompra({
                      ...nuevaCompra,
                      detalles: [
                        ...nuevaCompra.detalles,
                        {
                          insumoId: insumos[0].id,
                          cantidad: '1',
                          costoUnitario: '10',
                        },
                      ],
                    });
                  }}
                  className="btn btn-secondary text-xs"
                >
                  <Plus size={14} /> Agregar Renglón
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <select
                  className="input"
                  value={nuevaCompra.proveedorId}
                  onChange={(e) =>
                    setNuevaCompra({ ...nuevaCompra, proveedorId: e.target.value })
                  }
                >
                  <option value="">Sin proveedor específico</option>
                  {proveedores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  placeholder="Folio Factura / Remisión"
                  value={nuevaCompra.folioFactura}
                  onChange={(e) =>
                    setNuevaCompra({ ...nuevaCompra, folioFactura: e.target.value })
                  }
                />
                <input
                  className="input"
                  placeholder="Notas"
                  value={nuevaCompra.notas}
                  onChange={(e) =>
                    setNuevaCompra({ ...nuevaCompra, notas: e.target.value })
                  }
                />
              </div>

              <div className="space-y-2">
                {nuevaCompra.detalles.map((det, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      className="input col-span-5"
                      value={det.insumoId}
                      onChange={(e) => {
                        const copy = [...nuevaCompra.detalles];
                        copy[idx] = { ...det, insumoId: Number(e.target.value) };
                        setNuevaCompra({ ...nuevaCompra, detalles: copy });
                      }}
                    >
                      {insumos.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.nombre} ({i.unidadMedida})
                        </option>
                      ))}
                    </select>
                    <input
                      className="input col-span-3"
                      placeholder="Cantidad"
                      value={det.cantidad}
                      onChange={(e) => {
                        const copy = [...nuevaCompra.detalles];
                        copy[idx] = { ...det, cantidad: e.target.value };
                        setNuevaCompra({ ...nuevaCompra, detalles: copy });
                      }}
                    />
                    <input
                      className="input col-span-3"
                      placeholder="Costo Unitario"
                      value={det.costoUnitario}
                      onChange={(e) => {
                        const copy = [...nuevaCompra.detalles];
                        copy[idx] = { ...det, costoUnitario: e.target.value };
                        setNuevaCompra({ ...nuevaCompra, detalles: copy });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setNuevaCompra({
                          ...nuevaCompra,
                          detalles: nuevaCompra.detalles.filter((_, i) => i !== idx),
                        })
                      }
                      className="col-span-1 text-red-400 hover:text-red-300 flex justify-center"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>

              <button type="submit" className="btn btn-primary text-xs">
                Confirmar Recepción y Recalcular CPP
              </button>
            </form>

            {/* Historial de compras */}
            <div className="card p-5">
              <h3 className="text-sm font-semibold mb-3">Historial de Compras ({compras.length})</h3>
              <div className="space-y-2">
                {compras.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-zinc-800 p-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold">
                        Compra #{c.id} — {c.proveedor?.nombre || 'Proveedor directo'}{' '}
                        {c.folioFactura ? `(${c.folioFactura})` : ''}
                      </div>
                      <div className="text-zinc-400">{c.detalles.length} insumos</div>
                    </div>
                    <div className="font-bold text-emerald-400">${c.total}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CONTEO FÍSICO */}
      {activeTab === 'conteo' && (
        <div className="card p-5 space-y-4 max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Conteo Físico de Inventario</h3>
              <p className="text-xs text-zinc-400">
                Captura la existencia física real. El servidor generará movimientos AJUSTE auditados por la diferencia.
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Estado: <strong className="text-emerald-300">Disponible</strong> · <strong className="text-amber-300">Stock bajo</strong> cuando
                queda igual o menos que tu aviso configurable · <strong className="text-red-300">Agotado</strong> cuando llega a 0.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                className="input text-xs w-56"
                placeholder="Motivo del conteo (ej. Cierre semanal)"
                value={conteoNotas}
                onChange={(e) => setConteoNotas(e.target.value)}
              />
              <button
                type="button"
                disabled={savingConteo}
                onClick={handleGuardarConteoFisico}
                className="btn btn-primary text-xs shrink-0"
              >
                {savingConteo ? 'Aplicando...' : 'Aplicar Conteo Físico'}
              </button>
            </div>
          </div>

          <table className="w-full text-xs text-left">
            <thead className="border-b border-zinc-800 text-zinc-400">
              <tr>
                <th className="py-2 px-3">Insumo</th>
                <th className="py-2 px-3">Unidad</th>
                <th className="py-2 px-3">Existencia en Sistema</th>
                <th className="py-2 px-3">Estado</th>
                <th className="py-2 px-3">Avisar como &quot;bajo&quot; cuando quede</th>
                <th className="py-2 px-3">Conteo Físico Real</th>
                <th className="py-2 px-3">Diferencia Estimada</th>
              </tr>
            </thead>
            <tbody>
              {insumos.map((ins) => {
                const contado = Number(conteoValores[ins.id] ?? ins.stockActual);
                const actual = Number(ins.stockActual);
                const diff = Number.isNaN(contado) ? 0 : contado - actual;
                return (
                  <tr key={ins.id} className="border-b border-zinc-800/60">
                    <td className="py-2 px-3 font-medium">{ins.nombre}</td>
                    <td className="py-2 px-3 capitalize">
                      {formatUnidadHumana(ins.unidadMedida, ins.stockActual)}
                    </td>
                    <td className="py-2 px-3">
                      {formatCantidadConUnidad(ins.stockActual, ins.unidadMedida)}
                    </td>
                    <td className="py-2 px-3">
                      {(() => {
                        const stock = Number(ins.stockActual);
                        const minimo = Number(ins.stockMinimo);
                        const estado =
                          stock <= 0
                            ? { txt: 'Agotado', cls: 'bg-red-500/15 text-red-300 border-red-500/30' }
                            : stock <= minimo
                              ? { txt: 'Stock bajo', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' }
                              : { txt: 'Disponible', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
                        return <span className={`badge ${estado.cls}`}>{estado.txt}</span>;
                      })()}
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2">
                        <input
                          className="input text-xs w-20"
                          inputMode="decimal"
                          value={umbralValores[ins.id] ?? formatCantidad(ins.stockMinimo)}
                          onChange={(e) =>
                            setUmbralValores({ ...umbralValores, [ins.id]: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleGuardarUmbral(ins);
                            }
                          }}
                        />
                        <span className="text-zinc-400 capitalize">
                          {formatUnidadHumana(ins.unidadMedida, ins.stockMinimo)}
                        </span>
                        {umbralValores[ins.id] !== undefined && (
                          <button
                            type="button"
                            onClick={() => void handleGuardarUmbral(ins)}
                            className="btn btn-secondary text-xs py-1 px-2"
                          >
                            Guardar
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-3 w-32">
                      <input
                        className="input py-1 text-xs"
                        value={conteoValores[ins.id] ?? formatCantidad(ins.stockActual)}
                        onChange={(e) =>
                          setConteoValores({
                            ...conteoValores,
                            [ins.id]: e.target.value,
                          })
                        }
                      />
                    </td>
                    <td
                      className={`py-2 px-3 font-semibold ${
                        diff < 0
                          ? 'text-red-400'
                          : diff > 0
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                      }`}
                    >
                      {diff > 0 ? `+${formatCantidad(diff)}` : formatCantidad(diff)}{' '}
                      {formatUnidadHumana(ins.unidadMedida, diff)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: RECETAS Y FOOD COST */}
      {activeTab === 'recetas' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="card p-5 space-y-4">
            <h3 className="text-sm font-semibold">Seleccionar Platillo / Producto</h3>
            <select
              className="input"
              value={selectedProductoId ?? ''}
              onChange={(e) => setSelectedProductoId(Number(e.target.value))}
            >
              {productos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} (${p.precio})
                </option>
              ))}
            </select>

            {recetaActual && (
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Precio Venta (c/IVA):</span>
                  <span className="font-semibold">${recetaActual.precioVenta}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Venta Neta (sin IVA):</span>
                  <span className="font-semibold">${recetaActual.precioSinIva}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Costo Teórico Receta:</span>
                  <span className="font-bold text-amber-300">${recetaActual.costoReceta}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Margen Bruto:</span>
                  <span className="font-bold text-emerald-400">${recetaActual.margenBruto}</span>
                </div>
                <div className="pt-2 border-t border-indigo-500/30 flex justify-between text-sm">
                  <span className="font-semibold">Food Cost %:</span>
                  <span className="font-extrabold text-indigo-300">
                    {recetaActual.foodCostPct}%
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="card p-5 lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Escandallo / Ingredientes de la Receta</h3>
              <button
                type="button"
                onClick={() => {
                  if (insumos.length === 0) return;
                  setRecetaDraft([
                    ...recetaDraft,
                    {
                      insumoId: insumos[0].id,
                      cantidadRequerida: '0.1',
                      mermaEsperadaPct: '0',
                    },
                  ]);
                }}
                className="btn btn-secondary text-xs"
              >
                <Plus size={14} /> Agregar Insumo
              </button>
            </div>

            {recetaDraft.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/20 p-6 text-center space-y-3">
                <p className="text-sm font-medium">Este platillo aún no tiene receta</p>
                <p className="text-xs text-zinc-400">
                  Agrega los insumos que lleva cada porción para calcular su costo y descontar el inventario al vender.
                </p>
                <button
                  type="button"
                  disabled={insumos.length === 0}
                  onClick={() =>
                    setRecetaDraft([
                      { insumoId: insumos[0].id, cantidadRequerida: '0.1', mermaEsperadaPct: '0' },
                    ])
                  }
                  className="btn btn-primary text-xs"
                >
                  <Plus size={14} /> Crear receta
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-12 gap-2 text-xs text-zinc-400 px-1">
                <span className="col-span-5">Ingrediente</span>
                <span className="col-span-3">Cantidad por porción</span>
                <span className="col-span-3">Merma %</span>
                <span className="col-span-1" />
              </div>
            )}

            <div className="space-y-2">
              {recetaDraft.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                  <select
                    className="input col-span-5"
                    value={row.insumoId}
                    onChange={(e) => {
                      const copy = [...recetaDraft];
                      copy[idx] = { ...row, insumoId: Number(e.target.value) };
                      setRecetaDraft(copy);
                    }}
                  >
                    {insumos.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.nombre} ({formatUnidadHumana(i.unidadMedida)} · {formatCosto(i.costoPromedio)})
                      </option>
                    ))}
                  </select>
                  <input
                    className="input col-span-3"
                    placeholder="Cantidad neta"
                    value={row.cantidadRequerida}
                    onChange={(e) => {
                      const copy = [...recetaDraft];
                      copy[idx] = { ...row, cantidadRequerida: e.target.value };
                      setRecetaDraft(copy);
                    }}
                  />
                  <input
                    className="input col-span-3"
                    placeholder="Merma %"
                    value={row.mermaEsperadaPct}
                    onChange={(e) => {
                      const copy = [...recetaDraft];
                      copy[idx] = { ...row, mermaEsperadaPct: e.target.value };
                      setRecetaDraft(copy);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRecetaDraft(recetaDraft.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-red-400 hover:text-red-300 flex justify-center"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={savingReceta || selectedProductoId === null}
              onClick={handleGuardarReceta}
              className="btn btn-primary text-xs"
            >
              {savingReceta
                ? 'Calculando en servidor...'
                : 'Guardar Receta y Recalcular Food Cost'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 5: REPORTES DE COSTOS Y MERMAS */}
      {activeTab === 'reportes' && (
        <div className="space-y-6">
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span>Desde:</span>
              <input
                type="date"
                className="input py-1 text-xs"
                value={reporteDesde}
                onChange={(e) => setReporteDesde(e.target.value)}
              />
              <span>Hasta:</span>
              <input
                type="date"
                className="input py-1 text-xs"
                value={reporteHasta}
                onChange={(e) => setReporteHasta(e.target.value)}
              />
              <button
                type="button"
                onClick={loadReportes}
                className="btn btn-primary text-xs"
              >
                Consultar
              </button>
            </div>
            <button
              type="button"
              disabled={!reporteData}
              onClick={handleExportarReporteCsv}
              className="btn btn-secondary text-xs"
            >
              <Download size={14} /> Exportar CSV
            </button>
          </div>

          {loadingReporte || !reporteData ? (
            <div className="card p-8 text-center text-xs text-zinc-400">
              {loadingReporte ? 'Calculando reporte de costos...' : 'Sin datos disponibles'}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="card p-4">
                  <div className="text-xs text-zinc-400">Valor Inventario</div>
                  <div className="text-lg font-bold mt-1">
                    ${reporteData.valorTotalInventario}
                  </div>
                </div>
                <div className="card p-4">
                  <div className="text-xs text-zinc-400">Ventas sin IVA</div>
                  <div className="text-lg font-bold mt-1">
                    ${reporteData.foodCost.ventasSinIvaGlobal}
                  </div>
                </div>
                <div className="card p-4">
                  <div className="text-xs text-zinc-400">Costo Teórico Vendido</div>
                  <div className="text-lg font-bold text-amber-400 mt-1">
                    ${reporteData.foodCost.costoTeoricoGlobal}
                  </div>
                </div>
                <div className="card p-4">
                  <div className="text-xs text-zinc-400">Food Cost Global</div>
                  <div className="text-lg font-bold text-indigo-400 mt-1">
                    {reporteData.foodCost.foodCostGlobalPct}%
                  </div>
                </div>
              </div>

              <div className="card p-5">
                <h3 className="text-sm font-semibold mb-3">Food Cost por Producto Vendido</h3>
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="py-2 px-3">Producto</th>
                      <th className="py-2 px-3">Unidades</th>
                      <th className="py-2 px-3">Ventas sin IVA</th>
                      <th className="py-2 px-3">Costo Teórico Total</th>
                      <th className="py-2 px-3">Food Cost %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reporteData.foodCost.porProducto.map((fp) => (
                      <tr key={fp.productoId} className="border-b border-zinc-800/60">
                        <td className="py-2 px-3 font-medium">{fp.nombre}</td>
                        <td className="py-2 px-3">{fp.unidadesVendidas}</td>
                        <td className="py-2 px-3">${fp.ventasSinIva}</td>
                        <td className="py-2 px-3">${fp.costoTeorico}</td>
                        <td className="py-2 px-3 font-bold">{fp.foodCostPct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
