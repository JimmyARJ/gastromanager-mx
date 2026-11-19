'use client';

import { useCallback, useEffect, useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AsistenteFiscalPanel } from '@/components/facturacion/asistente-fiscal-panel';
import { CfdiListaPanel, CfdiRowItem } from '@/components/facturacion/cfdi-lista-panel';
import { FacturarOrdenModal } from '@/components/facturacion/facturar-orden-modal';
import { GlobalExportPanel } from '@/components/facturacion/global-export-panel';

interface FiltrosCfdi {
  estado: string;
  rfc: string;
  desde: string;
  hasta: string;
}

function FacturacionFiltrosBar({
  filtros,
  onChange,
}: {
  filtros: FiltrosCfdi;
  onChange: (next: FiltrosCfdi) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
      <select
        value={filtros.estado}
        onChange={(e) => onChange({ ...filtros, estado: e.target.value })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      >
        <option value="">Todos los estados</option>
        <option value="TIMBRADO">TIMBRADO</option>
        <option value="PENDIENTE">PENDIENTE</option>
        <option value="ERROR">ERROR</option>
        <option value="PENDIENTE_CANCELACION">PENDIENTE_CANCELACION</option>
        <option value="CANCELADO">CANCELADO</option>
      </select>
      <input
        placeholder="Filtrar por RFC"
        value={filtros.rfc}
        onChange={(e) => onChange({ ...filtros, rfc: e.target.value.toUpperCase() })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
      <input
        type="date"
        value={filtros.desde}
        onChange={(e) => onChange({ ...filtros, desde: e.target.value })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
      <input
        type="date"
        value={filtros.hasta}
        onChange={(e) => onChange({ ...filtros, hasta: e.target.value })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
    </div>
  );
}

function FacturacionTabsBar({
  tab,
  isAdmin,
  onSelect,
}: {
  tab: 'cfdis' | 'global' | 'config';
  isAdmin: boolean;
  onSelect: (t: 'cfdis' | 'global' | 'config') => void;
}) {
  const cls = (active: boolean) =>
    `rounded-lg px-3 py-1.5 ${active ? 'bg-indigo-600 text-white' : 'bg-zinc-900 text-zinc-400'}`;
  return (
    <div className="flex gap-2 border-b border-zinc-800 pb-2 text-xs">
      <button type="button" onClick={() => onSelect('cfdis')} className={cls(tab === 'cfdis')}>
        Comprobantes CFDI
      </button>
      <button type="button" onClick={() => onSelect('global')} className={cls(tab === 'global')}>
        Factura Global y ZIP
      </button>
      {isAdmin && (
        <button type="button" onClick={() => onSelect('config')} className={cls(tab === 'config')}>
          Configuración Fiscal y CSD
        </button>
      )}
    </div>
  );
}

export default function FacturacionPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'cfdis' | 'global' | 'config'>('cfdis');
  const [cfdis, setCfdis] = useState<CfdiRowItem[]>([]);
  const [regimenes, setRegimenes] = useState<Array<{ clave: string; descripcion: string }>>([]);
  const [filtros, setFiltros] = useState<FiltrosCfdi>({
    estado: '',
    rfc: '',
    desde: '',
    hasta: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const isAdmin = user?.rol === 'admin';
  const canCancel = isAdmin || user?.rol === 'gerente';

  const cargarCfdis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, cats] = await Promise.all([
        api.facturacion.cfdis(filtros),
        api.facturacion.catalogos('c_RegimenFiscal'),
      ]);
      setCfdis(rows);
      setRegimenes(Array.isArray(cats) ? cats : (cats.c_RegimenFiscal ?? []));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los comprobantes.');
    } finally {
      setLoading(false);
    }
  }, [filtros]);

  useEffect(() => {
    const t = setTimeout(() => void cargarCfdis(), 0);
    return () => clearTimeout(t);
  }, [cargarCfdis]);

  return (
    <div className="space-y-5 p-6 text-zinc-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <FileText size={22} className="text-indigo-400" /> Facturación CFDI 4.0
          </h1>
          <p className="text-xs text-zinc-400">
            Emisión individual, factura global, cancelaciones SAT y exportación mensual.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Plus size={15} /> Facturar Orden
        </button>
      </div>
      <FacturacionTabsBar tab={tab} isAdmin={isAdmin} onSelect={setTab} />
      {tab === 'cfdis' && (
        <div className="space-y-3">
          <FacturacionFiltrosBar filtros={filtros} onChange={setFiltros} />
          <CfdiListaPanel
            cfdis={cfdis}
            loading={loading}
            error={error}
            canCancel={canCancel}
            onRefresh={() => void cargarCfdis()}
          />
        </div>
      )}
      {tab === 'global' && <GlobalExportPanel onEmitido={() => void cargarCfdis()} />}
      {tab === 'config' && isAdmin && (
        <AsistenteFiscalPanel regimenes={regimenes} onUpdated={() => void cargarCfdis()} />
      )}
      <FacturarOrdenModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={() => void cargarCfdis()}
      />
    </div>
  );
}
