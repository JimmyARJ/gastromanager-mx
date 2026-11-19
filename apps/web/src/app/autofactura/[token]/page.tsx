'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, Download, FileText, ShieldCheck } from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface CatalogoItem {
  clave: string;
  descripcion: string;
}

interface TicketInfo {
  estadoTicket: string;
  restaurante: string;
  folio: string;
  fecha: string;
  total: string;
  cfdi?: {
    id: string;
    uuidFiscal: string | null;
    estado: string;
    xmlPath: string;
    pdfPath: string;
  };
}

interface EmisionResult {
  uuidFiscal: string | null;
  serie: string;
  folioFiscal: number;
  total: string;
  xmlPath: string;
  pdfPath: string;
}

interface ReceptorFormState {
  rfc: string;
  nombre: string;
  codigoPostal: string;
  regimenFiscal: string;
  usoCfdi: string;
}

async function fetchAutofacturaInit(token: string) {
  const [tResp, cResp] = await Promise.all([
    fetch(`${API_BASE}/facturacion/publico/autofactura/${token}`),
    fetch(`${API_BASE}/facturacion/catalogos`),
  ]);
  const tData = (await tResp.json()) as TicketInfo & { mensaje?: string };
  if (!tResp.ok) throw new Error(tData.mensaje || 'Ticket no disponible para autofactura.');
  const cData = (await cResp.json()) as Record<string, CatalogoItem[]>;
  const existingResult =
    tData.estadoTicket === 'YA_FACTURADO' && tData.cfdi
      ? {
          uuidFiscal: tData.cfdi.uuidFiscal,
          serie: 'CFDI',
          folioFiscal: 0,
          total: tData.total,
          xmlPath: tData.cfdi.xmlPath,
          pdfPath: tData.cfdi.pdfPath,
        }
      : null;
  return {
    ticket: tData,
    regimenes: cData.c_RegimenFiscal ?? [],
    usos: cData.c_UsoCFDI ?? [],
    existingResult,
  };
}

function DescargaCfdiCard({ result }: { result: EmisionResult }) {
  return (
    <div className="space-y-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center">
      <CheckCircle2 size={36} className="mx-auto text-emerald-400" />
      <h2 className="text-lg font-semibold text-white">Factura Timbrada (CFDI 4.0)</h2>
      <p className="text-xs text-zinc-300">
        Folio: {result.serie}-{result.folioFiscal} · Total: ${result.total} MXN
      </p>
      {result.uuidFiscal && (
        <p className="break-all rounded bg-zinc-950 p-2 font-mono text-[11px] text-emerald-300">
          UUID: {result.uuidFiscal}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <a
          href={`${API_BASE}${result.xmlPath}`}
          className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          <Download size={16} /> XML
        </a>
        <a
          href={`${API_BASE}${result.pdfPath}`}
          className="flex items-center justify-center gap-2 rounded-lg bg-zinc-800 px-3 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700"
        >
          <FileText size={16} /> PDF
        </a>
      </div>
    </div>
  );
}

function SelectCatalogo({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: string;
  items: CatalogoItem[];
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs text-zinc-400">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
      >
        {items.map((item) => (
          <option key={item.clave} value={item.clave}>
            {item.clave} - {item.descripcion}
          </option>
        ))}
      </select>
    </div>
  );
}

function CamposReceptor({
  form,
  regimenes,
  usos,
  onChange,
}: {
  form: ReceptorFormState;
  regimenes: CatalogoItem[];
  usos: CatalogoItem[];
  onChange: (field: keyof ReceptorFormState, value: string) => void;
}) {
  return (
    <>
      <div>
        <label className="mb-1 block text-xs text-zinc-400">RFC (como aparece en tu CSF)</label>
        <input
          required
          value={form.rfc}
          onChange={(e) => onChange('rfc', e.target.value.toUpperCase())}
          placeholder="GOMJ850101AB1"
          maxLength={13}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs text-zinc-400">Nombre o Razón Social</label>
        <input
          required
          value={form.nombre}
          onChange={(e) => onChange('nombre', e.target.value.toUpperCase())}
          placeholder="JUAN GOMEZ LOPEZ"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs text-zinc-400">Código Postal Fiscal</label>
          <input
            required
            value={form.codigoPostal}
            onChange={(e) =>
              onChange('codigoPostal', e.target.value.replace(/\D/g, '').slice(0, 5))
            }
            placeholder="06600"
            maxLength={5}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
        </div>
        <SelectCatalogo
          label="Uso de CFDI"
          value={form.usoCfdi}
          items={usos}
          onChange={(v) => onChange('usoCfdi', v)}
        />
      </div>
      <SelectCatalogo
        label="Régimen Fiscal"
        value={form.regimenFiscal}
        items={regimenes}
        onChange={(v) => onChange('regimenFiscal', v)}
      />
    </>
  );
}

function FormularioAutofactura({
  token,
  regimenes,
  usos,
  onSuccess,
}: {
  token: string;
  regimenes: CatalogoItem[];
  usos: CatalogoItem[];
  onSuccess: (res: EmisionResult) => void;
}) {
  const [form, setForm] = useState<ReceptorFormState>({
    rfc: '',
    nombre: '',
    codigoPostal: '',
    regimenFiscal: '612',
    usoCfdi: 'G03',
  });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const resp = await fetch(`${API_BASE}/facturacion/publico/autofactura/${token}/emitir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = (await resp.json()) as EmisionResult & { mensaje?: string };
      if (!resp.ok) throw new Error(data.mensaje || 'No fue posible timbrar tu factura.');
      onSuccess(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inesperado al facturar.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
      <CamposReceptor
        form={form}
        regimenes={regimenes}
        usos={usos}
        onChange={(f, v) => setForm((prev) => ({ ...prev, [f]: v }))}
      />
      {error && <p className="rounded bg-red-500/15 p-2 text-xs text-red-300">{error}</p>}
      <button
        type="submit"
        disabled={enviando}
        className="w-full rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
      >
        {enviando ? 'Timbrando CFDI 4.0...' : 'Generar Factura CFDI 4.0'}
      </button>
    </form>
  );
}

function TicketBody({
  ticket,
  token,
  regimenes,
  usos,
  result,
  onSuccess,
}: {
  ticket: TicketInfo;
  token: string;
  regimenes: CatalogoItem[];
  usos: CatalogoItem[];
  result: EmisionResult | null;
  onSuccess: (res: EmisionResult) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs">
        <div className="font-semibold text-white">{ticket.restaurante}</div>
        <div className="text-zinc-400">
          Ticket #{ticket.folio} · Total: <strong>${ticket.total} MXN</strong>
        </div>
      </div>
      {result ? (
        <DescargaCfdiCard result={result} />
      ) : ticket.estadoTicket === 'DISPONIBLE' ? (
        <FormularioAutofactura
          token={token}
          regimenes={regimenes}
          usos={usos}
          onSuccess={onSuccess}
        />
      ) : (
        <p className="rounded-lg bg-amber-500/15 p-3 text-xs text-amber-200">
          Estado del ticket: <strong>{ticket.estadoTicket}</strong>. Si necesitas apoyo, comunícate
          con el restaurante.
        </p>
      )}
    </div>
  );
}

export default function AutofacturaPublicaPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';
  const [ticket, setTicket] = useState<TicketInfo | null>(null);
  const [regimenes, setRegimenes] = useState<CatalogoItem[]>([]);
  const [usos, setUsos] = useState<CatalogoItem[]>([]);
  const [result, setResult] = useState<EmisionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void fetchAutofacturaInit(token)
      .then((res) => {
        if (!active) return;
        setTicket(res.ticket);
        setRegimenes(res.regimenes);
        setUsos(res.usos);
        if (res.existingResult) setResult(res.existingResult);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Enlace inválido.');
      })
      .finally(() => {
        if (active) setCargando(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-8 text-zinc-100">
      <div className="mx-auto max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl">
        <div className="mb-4 flex items-center gap-2 text-indigo-400">
          <ShieldCheck size={22} />
          <h1 className="text-base font-bold">Autofacturación CFDI 4.0</h1>
        </div>
        {cargando && <p className="text-sm text-zinc-400">Validando ticket...</p>}
        {error && <p className="rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
        {!cargando && ticket && (
          <TicketBody
            ticket={ticket}
            token={token}
            regimenes={regimenes}
            usos={usos}
            result={result}
            onSuccess={setResult}
          />
        )}
        <p className="mt-6 border-t border-zinc-800 pt-3 text-center text-[11px] text-zinc-500">
          Tus datos fiscales se usan únicamente para emitir el CFDI 4.0 conforme a nuestro Aviso de
          Privacidad (LFPDPPP).
        </p>
      </div>
    </div>
  );
}
