'use client';

import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';

interface CatalogoItem {
  clave: string;
  descripcion: string;
}

interface EmisorFormState {
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  codigoPostal: string;
  serie: string;
  serieGlobal: string;
  periodicidadGlobal: string;
}

function EmisorFieldsGrid({
  form,
  regimenes,
  onChange,
}: {
  form: EmisorFormState;
  regimenes: CatalogoItem[];
  onChange: (patch: Partial<EmisorFormState>) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <input
        required
        placeholder="RFC Emisor (12 o 13 chars)"
        maxLength={13}
        value={form.rfc}
        onChange={(e) => onChange({ rfc: e.target.value.toUpperCase() })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
      <input
        required
        placeholder="Razón Social (exacta SAT)"
        value={form.razonSocial}
        onChange={(e) => onChange({ razonSocial: e.target.value.toUpperCase() })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
      <select
        value={form.regimenFiscal}
        onChange={(e) => onChange({ regimenFiscal: e.target.value })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      >
        {regimenes.map((r) => (
          <option key={r.clave} value={r.clave}>
            {r.clave} - {r.descripcion}
          </option>
        ))}
      </select>
      <input
        required
        placeholder="CP Expedición (5 dígitos)"
        maxLength={5}
        value={form.codigoPostal}
        onChange={(e) => onChange({ codigoPostal: e.target.value.replace(/\D/g, '') })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
      <input
        placeholder="Serie Individual (ej. A)"
        value={form.serie}
        onChange={(e) => onChange({ serie: e.target.value.toUpperCase() })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      />
      <select
        value={form.periodicidadGlobal}
        onChange={(e) => onChange({ periodicidadGlobal: e.target.value })}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
      >
        <option value="01">Global: 01 - Diario</option>
        <option value="02">Global: 02 - Semanal</option>
        <option value="03">Global: 03 - Quincenal</option>
        <option value="04">Global: 04 - Mensual</option>
      </select>
    </div>
  );
}

function EmisorDatosForm({
  regimenes,
  onSaved,
}: {
  regimenes: CatalogoItem[];
  onSaved: () => void;
}) {
  const [form, setForm] = useState<EmisorFormState>({
    rfc: '',
    razonSocial: '',
    regimenFiscal: '601',
    codigoPostal: '',
    serie: 'A',
    serieGlobal: 'G',
    periodicidadGlobal: '04',
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await api.facturacion.guardarEmisor({ ...form });
      setMsg('Datos fiscales del emisor guardados correctamente.');
      onSaved();
    } catch (eObj) {
      setErr(eObj instanceof Error ? eObj.message : 'Error al guardar emisor.');
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4"
    >
      <h3 className="text-sm font-semibold text-white">Paso 1: Datos del Emisor Fiscal</h3>
      <EmisorFieldsGrid
        form={form}
        regimenes={regimenes}
        onChange={(p) => setForm((prev) => ({ ...prev, ...p }))}
      />
      {msg && <p className="text-xs text-emerald-400">{msg}</p>}
      {err && <p className="text-xs text-red-400">{err}</p>}
      <button
        type="submit"
        className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
      >
        Guardar Emisor
      </button>
    </form>
  );
}

function CsdUploadForm({ onSaved }: { onSaved: () => void }) {
  const [cerBase64, setCerBase64] = useState('');
  const [keyBase64, setKeyBase64] = useState('');
  const [csdPassword, setCsdPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const readFileB64 = (file: File | undefined, setter: (v: string) => void) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      setter(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.readAsDataURL(file);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await api.facturacion.cargarCsd({ cerBase64, keyBase64, csdPassword });
      setCsdPassword('');
      setMsg('CSD cargado y protegido correctamente.');
      onSaved();
    } catch (eObj) {
      setErr(eObj instanceof Error ? eObj.message : 'Error al cargar CSD.');
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4"
    >
      <h3 className="text-sm font-semibold text-white">
        Paso 2: Certificado de Sello Digital (CSD — Solo Admin)
      </h3>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <label className="text-xs text-zinc-400">
          Archivo .cer
          <input
            type="file"
            accept=".cer"
            onChange={(e) => readFileB64(e.target.files?.[0], setCerBase64)}
            className="mt-1 block w-full text-xs text-zinc-300"
          />
        </label>
        <label className="text-xs text-zinc-400">
          Archivo .key
          <input
            type="file"
            accept=".key"
            onChange={(e) => readFileB64(e.target.files?.[0], setKeyBase64)}
            className="mt-1 block w-full text-xs text-zinc-300"
          />
        </label>
        <input
          type="password"
          required
          placeholder="Contraseña de llave privada CSD"
          value={csdPassword}
          onChange={(e) => setCsdPassword(e.target.value)}
          className="self-end rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
        />
      </div>
      {msg && <p className="text-xs text-emerald-400">{msg}</p>}
      {err && <p className="text-xs text-red-400">{err}</p>}
      <button
        type="submit"
        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
      >
        Cargar CSD Seguro
      </button>
    </form>
  );
}

export function AsistenteFiscalPanel({
  regimenes,
  onUpdated,
}: {
  regimenes: CatalogoItem[];
  onUpdated: () => void;
}) {
  return (
    <div className="space-y-4">
      <EmisorDatosForm regimenes={regimenes} onSaved={onUpdated} />
      <CsdUploadForm onSaved={onUpdated} />
    </div>
  );
}
