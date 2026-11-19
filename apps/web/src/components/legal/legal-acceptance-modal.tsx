'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';

interface DocumentoPendiente {
  id: number;
  tipo: string;
  version: string;
  titulo: string;
  resumen: string;
}

function LegalDocsList({ pendientes }: { pendientes: DocumentoPendiente[] }) {
  return (
    <div className="mb-4 space-y-2">
      {pendientes.map((doc) => (
        <div key={doc.id} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
          <div className="text-xs font-semibold text-zinc-100">
            {doc.titulo} <span className="text-indigo-400">({doc.version})</span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">{doc.resumen}</p>
        </div>
      ))}
    </div>
  );
}

export function LegalAcceptanceModal() {
  const [pendientes, setPendientes] = useState<DocumentoPendiente[]>([]);
  const [aceptadoCheck, setAceptadoCheck] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void api.legal
        .estado()
        .then((res) => {
          if (active && res.requiereAceptacion) setPendientes(res.pendientes);
        })
        .catch(() => undefined);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  if (pendientes.length === 0) return null;

  const handleAceptar = async () => {
    setEnviando(true);
    setError(null);
    try {
      await api.legal.aceptar(pendientes.map((d) => ({ tipo: d.tipo, version: d.version })));
      setPendientes([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la aceptación legal.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-lg rounded-xl border border-zinc-700 bg-zinc-900 p-6 text-zinc-100 shadow-2xl">
        <div className="mb-3 flex items-center gap-2 text-indigo-400">
          <ShieldCheck size={20} />
          <h2 className="text-base font-semibold">Actualización de Documentos Legales</h2>
        </div>
        <p className="mb-4 text-xs text-zinc-400">
          Para continuar operando GastroManager MX es necesario revisar y aceptar las versiones
          vigentes (borradores sujetos a revisión legal):
        </p>
        <LegalDocsList pendientes={pendientes} />
        <label className="mb-4 flex cursor-pointer items-start gap-2 text-xs text-zinc-200">
          <input
            type="checkbox"
            checked={aceptadoCheck}
            onChange={(e) => setAceptadoCheck(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Confirmo que he leído y acepto los Términos y Condiciones y el Aviso de Privacidad
            vigentes en representación de este restaurante.
          </span>
        </label>
        {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
        <button
          type="button"
          disabled={!aceptadoCheck || enviando}
          onClick={() => void handleAceptar()}
          className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {enviando ? 'Registrando aceptación...' : 'Aceptar y continuar'}
        </button>
      </div>
    </div>
  );
}
