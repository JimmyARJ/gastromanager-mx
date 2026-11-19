'use client';

import { useState } from 'react';
import { Download, FileText, RefreshCw, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';

export interface CfdiRowItem {
  id: string;
  ordenId: string | null;
  tipo: string;
  estado: string;
  serie: string;
  folioFiscal: number;
  uuidFiscal: string | null;
  formaPago: string;
  receptorRfc: string;
  receptorNombre: string;
  total: string;
  intentos: number;
  ultimoErrorCodigo: string | null;
  ultimoErrorMensaje: string | null;
  motivoCancelacion: string | null;
  fechaTimbrado: string | null;
  createdAt: string;
}

function CancelarCfdiInline({ cfdiId, onDone }: { cfdiId: string; onDone: () => void }) {
  const [motivo, setMotivo] = useState<'01' | '02' | '03' | '04'>('02');
  const [folioSustitucion, setFolioSustitucion] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleCancel = async () => {
    setError(null);
    try {
      await api.facturacion.cancelarCfdi(cfdiId, {
        motivo,
        ...(motivo === '01' ? { folioSustitucion } : {}),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cancelar CFDI.');
    }
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-red-500/10 p-2 text-xs">
      <select
        value={motivo}
        onChange={(e) => setMotivo(e.target.value as '01' | '02' | '03' | '04')}
        className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-white"
      >
        <option value="01">01 - Errores con relación</option>
        <option value="02">02 - Errores sin relación</option>
        <option value="03">03 - Operación no realizada</option>
        <option value="04">04 - Operación en global</option>
      </select>
      {motivo === '01' && (
        <input
          placeholder="UUID sustituto"
          value={folioSustitucion}
          onChange={(e) => setFolioSustitucion(e.target.value)}
          className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-white"
        />
      )}
      <button
        type="button"
        onClick={() => void handleCancel()}
        className="rounded bg-red-600 px-2.5 py-1 font-semibold text-white"
      >
        Confirmar cancelación
      </button>
      {error && <span className="text-red-300">{error}</span>}
    </div>
  );
}

function CfdiCardActions({
  c,
  canCancel,
  onToggleCancel,
  onSatMsg,
  onRefresh,
}: {
  c: CfdiRowItem;
  canCancel: boolean;
  onToggleCancel: () => void;
  onSatMsg: (msg: string) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {c.estado === 'TIMBRADO' && (
        <>
          <a
            href={api.facturacion.xmlUrl(c.id)}
            className="inline-flex items-center gap-1 rounded bg-zinc-800 px-2.5 py-1.5 text-white"
          >
            <Download size={13} /> XML
          </a>
          <a
            href={api.facturacion.pdfUrl(c.id)}
            className="inline-flex items-center gap-1 rounded bg-zinc-800 px-2.5 py-1.5 text-white"
          >
            <FileText size={13} /> PDF
          </a>
          <button
            type="button"
            onClick={() =>
              void api.facturacion
                .estatusSat(c.id)
                .then((r) =>
                  onSatMsg(`SAT ${r.uuidFiscal}: ${r.sat.estado} (${r.sat.esCancelable})`),
                )
            }
            className="rounded border border-zinc-700 px-2.5 py-1.5 text-zinc-200"
          >
            Estatus SAT
          </button>
          {canCancel && (
            <button
              type="button"
              onClick={onToggleCancel}
              className="inline-flex items-center gap-1 rounded bg-red-600/20 px-2.5 py-1.5 text-red-300"
            >
              <ShieldAlert size={13} /> Cancelar
            </button>
          )}
        </>
      )}
      {(c.estado === 'ERROR' || c.estado === 'PENDIENTE') && (
        <button
          type="button"
          onClick={() => void api.facturacion.reintentarCfdi(c.id).then(onRefresh)}
          className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1.5 text-white"
        >
          <RefreshCw size={13} /> Reintentar
        </button>
      )}
    </div>
  );
}

function CfdiCardRow({
  c,
  canCancel,
  isCanceling,
  onToggleCancel,
  onSatMsg,
  onRefresh,
}: {
  c: CfdiRowItem;
  canCancel: boolean;
  isCanceling: boolean;
  onToggleCancel: () => void;
  onSatMsg: (msg: string) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-bold text-white">
            {c.serie}-{c.folioFiscal} ({c.tipo})
          </span>{' '}
          · <span className="text-indigo-300">{c.estado}</span>
          <div className="text-zinc-400">
            {c.receptorRfc} · {c.receptorNombre} · Total: <strong>${c.total} MXN</strong>
          </div>
          {c.uuidFiscal && (
            <div className="font-mono text-[11px] text-zinc-500">UUID: {c.uuidFiscal}</div>
          )}
          {c.ultimoErrorMensaje && <div className="text-red-400">{c.ultimoErrorMensaje}</div>}
        </div>
        <CfdiCardActions
          c={c}
          canCancel={canCancel}
          onToggleCancel={onToggleCancel}
          onSatMsg={onSatMsg}
          onRefresh={onRefresh}
        />
      </div>
      {isCanceling && (
        <CancelarCfdiInline
          cfdiId={c.id}
          onDone={() => {
            onToggleCancel();
            onRefresh();
          }}
        />
      )}
    </div>
  );
}

export function CfdiListaPanel({
  cfdis,
  loading,
  error,
  canCancel,
  onRefresh,
}: {
  cfdis: CfdiRowItem[];
  loading: boolean;
  error: string | null;
  canCancel: boolean;
  onRefresh: () => void;
}) {
  const [cancelandoId, setCancelandoId] = useState<string | null>(null);
  const [satMsg, setSatMsg] = useState<string | null>(null);

  if (loading)
    return <div className="p-6 text-sm text-zinc-400">Cargando comprobantes CFDI...</div>;
  if (error)
    return <div className="rounded-lg bg-red-500/15 p-4 text-sm text-red-300">{error}</div>;
  if (cfdis.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-8 text-center text-sm text-zinc-400">
        No hay comprobantes CFDI registrados con los filtros seleccionados.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {satMsg && (
        <div className="rounded bg-indigo-500/15 p-2 text-xs text-indigo-200">{satMsg}</div>
      )}
      {cfdis.map((c) => (
        <CfdiCardRow
          key={c.id}
          c={c}
          canCancel={canCancel}
          isCanceling={cancelandoId === c.id}
          onToggleCancel={() => setCancelandoId(cancelandoId === c.id ? null : c.id)}
          onSatMsg={setSatMsg}
          onRefresh={onRefresh}
        />
      ))}
    </div>
  );
}
