'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import { api } from '@/lib/api';

interface ClienteItem {
  id: number;
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  usoCfdi: string;
  codigoPostal: string;
  correo: string;
}

interface CatalogoItem {
  clave: string;
  descripcion: string;
}

interface FormState {
  ordenId: string;
  rfc: string;
  nombre: string;
  codigoPostal: string;
  regimenFiscal: string;
  usoCfdi: string;
  guardarCliente: boolean;
}

function ClientesFrecuentesBar({
  clientes,
  onSelect,
}: {
  clientes: ClienteItem[];
  onSelect: (c: ClienteItem) => void;
}) {
  if (clientes.length === 0) return null;
  return (
    <div className="mb-3">
      <div className="mb-1 text-[11px] text-zinc-400">Clientes fiscales frecuentes:</div>
      <div className="flex flex-wrap gap-1.5">
        {clientes.slice(0, 6).map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelect(c)}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200 hover:border-indigo-500"
          >
            {c.rfc} · {c.razonSocial.slice(0, 18)}
          </button>
        ))}
      </div>
    </div>
  );
}

function ReceptorSelectsRow({
  form,
  regimenes,
  usos,
  onChange,
}: {
  form: FormState;
  regimenes: CatalogoItem[];
  usos: CatalogoItem[];
  onChange: (patch: Partial<FormState>) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <input
        required
        placeholder="CP (5 dígitos)"
        maxLength={5}
        value={form.codigoPostal}
        onChange={(e) => onChange({ codigoPostal: e.target.value.replace(/\D/g, '') })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
      <select
        value={form.regimenFiscal}
        onChange={(e) => onChange({ regimenFiscal: e.target.value })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs text-white"
      >
        {regimenes.map((r) => (
          <option key={r.clave} value={r.clave}>
            {r.clave} - {r.descripcion}
          </option>
        ))}
      </select>
      <select
        value={form.usoCfdi}
        onChange={(e) => onChange({ usoCfdi: e.target.value })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs text-white"
      >
        {usos.map((u) => (
          <option key={u.clave} value={u.clave}>
            {u.clave} - {u.descripcion}
          </option>
        ))}
      </select>
    </div>
  );
}

function ReceptorInputs({
  form,
  regimenes,
  usos,
  onChange,
}: {
  form: FormState;
  regimenes: CatalogoItem[];
  usos: CatalogoItem[];
  onChange: (patch: Partial<FormState>) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        <input
          required
          placeholder="ID de Orden pagada"
          value={form.ordenId}
          onChange={(e) => onChange({ ordenId: e.target.value.replace(/\D/g, '') })}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
        />
        <input
          required
          placeholder="RFC Receptor"
          maxLength={13}
          value={form.rfc}
          onChange={(e) => onChange({ rfc: e.target.value.toUpperCase() })}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
        />
      </div>
      <input
        required
        placeholder="Nombre o Razón Social (CSF)"
        value={form.nombre}
        onChange={(e) => onChange({ nombre: e.target.value.toUpperCase() })}
        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
      <ReceptorSelectsRow form={form} regimenes={regimenes} usos={usos} onChange={onChange} />
      <label className="flex items-center gap-2 text-xs text-zinc-300">
        <input
          type="checkbox"
          checked={form.guardarCliente}
          onChange={(e) => onChange({ guardarCliente: e.target.checked })}
        />
        Guardar como cliente fiscal frecuente
      </label>
    </div>
  );
}

function TimbradoSuccessBox({
  timbrado,
}: {
  timbrado: { id: string; uuidFiscal: string | null; total: string };
}) {
  return (
    <div className="space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs">
      <div className="font-semibold text-emerald-300">CFDI timbrado correctamente</div>
      <div className="font-mono">UUID: {timbrado.uuidFiscal ?? 'Pendiente en cola'}</div>
      <div className="flex gap-2">
        <a
          href={api.facturacion.xmlUrl(timbrado.id)}
          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 text-white"
        >
          <Download size={14} /> XML
        </a>
        <a
          href={api.facturacion.pdfUrl(timbrado.id)}
          className="inline-flex items-center gap-1 rounded bg-zinc-800 px-3 py-1.5 text-white"
        >
          <FileText size={14} /> PDF
        </a>
      </div>
    </div>
  );
}

function ModalFormBody({
  meta,
  ordenIdInicial,
  onTimbrado,
}: {
  meta: { clientes: ClienteItem[]; regimenes: CatalogoItem[]; usos: CatalogoItem[] };
  ordenIdInicial: string;
  onTimbrado: (t: { id: string; uuidFiscal: string | null; total: string }) => void;
}) {
  const [form, setForm] = useState<FormState>({
    ordenId: ordenIdInicial,
    rfc: '',
    nombre: '',
    codigoPostal: '',
    regimenFiscal: '612',
    usoCfdi: 'G03',
    guardarCliente: true,
  });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const res = await api.facturacion.emitirOrden(form.ordenId, form);
      onTimbrado({ id: res.id, uuidFiscal: res.uuidFiscal, total: res.total });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al emitir CFDI 4.0.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <ClientesFrecuentesBar
        clientes={meta.clientes}
        onSelect={(c) =>
          setForm((p) => ({
            ...p,
            rfc: c.rfc,
            nombre: c.razonSocial,
            codigoPostal: c.codigoPostal,
            regimenFiscal: c.regimenFiscal,
            usoCfdi: c.usoCfdi,
          }))
        }
      />
      <ReceptorInputs
        form={form}
        regimenes={meta.regimenes}
        usos={meta.usos}
        onChange={(patch) => setForm((p) => ({ ...p, ...patch }))}
      />
      {error && <p className="mt-2 rounded bg-red-500/15 p-2 text-xs text-red-300">{error}</p>}
      <button
        type="submit"
        disabled={enviando}
        className="mt-3 w-full rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
      >
        {enviando ? 'Timbrando...' : 'Timbrar CFDI 4.0'}
      </button>
    </form>
  );
}

export function FacturarOrdenModal({
  open,
  ordenIdInicial = '',
  onClose,
  onSuccess,
}: {
  open: boolean;
  ordenIdInicial?: string;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const [meta, setMeta] = useState<{
    clientes: ClienteItem[];
    regimenes: CatalogoItem[];
    usos: CatalogoItem[];
  }>({ clientes: [], regimenes: [], usos: [] });
  const [timbrado, setTimbrado] = useState<{
    id: string;
    uuidFiscal: string | null;
    total: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all([api.facturacion.clientes(), api.facturacion.catalogos()])
      .then(([cl, cat]) => {
        if (active) {
          setMeta({
            clientes: cl,
            regimenes: cat.c_RegimenFiscal ?? [],
            usos: cat.c_UsoCFDI ?? [],
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Emitir Factura CFDI 4.0</h3>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
            <X size={18} />
          </button>
        </div>
        {timbrado ? (
          <TimbradoSuccessBox timbrado={timbrado} />
        ) : (
          <ModalFormBody
            meta={meta}
            ordenIdInicial={ordenIdInicial}
            onTimbrado={(t) => {
              setTimbrado(t);
              onSuccess?.();
            }}
          />
        )}
      </div>
    </div>
  );
}
