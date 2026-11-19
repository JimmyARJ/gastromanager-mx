'use client';

import { useState } from 'react';
import { Archive, Calculator } from 'lucide-react';
import { api } from '@/lib/api';

function PeriodoSelectores({
  anio,
  mes,
  periodicidad,
  onAnio,
  onMes,
  onPeriodicidad,
}: {
  anio: number;
  mes: string;
  periodicidad: '01' | '02' | '03' | '04';
  onAnio: (v: number) => void;
  onMes: (v: string) => void;
  onPeriodicidad: (v: '01' | '02' | '03' | '04') => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      <input
        type="number"
        value={anio}
        onChange={(e) => onAnio(Number(e.target.value))}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
      />
      <select
        value={mes}
        onChange={(e) => onMes(e.target.value)}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
      >
        {Array.from({ length: 12 }, (_, idx) => String(idx + 1).padStart(2, '0')).map((m) => (
          <option key={m} value={m}>
            Mes {m}
          </option>
        ))}
      </select>
      <select
        value={periodicidad}
        onChange={(e) => onPeriodicidad(e.target.value as '01' | '02' | '03' | '04')}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
      >
        <option value="01">01 - Diario</option>
        <option value="02">02 - Semanal</option>
        <option value="03">03 - Quincenal</option>
        <option value="04">04 - Mensual</option>
      </select>
    </div>
  );
}

export function GlobalExportPanel({ onEmitido }: { onEmitido: () => void }) {
  const now = new Date();
  const [anio, setAnio] = useState(now.getUTCFullYear());
  const [mes, setMes] = useState(String(now.getUTCMonth() + 1).padStart(2, '0'));
  const [periodicidad, setPeriodicidad] = useState<'01' | '02' | '03' | '04'>('04');
  const [resumen, setResumen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buildRange = () => ({
    fechaInicio: new Date(Date.UTC(anio, Number(mes) - 1, 1, 0, 0, 0)).toISOString(),
    fechaFin: new Date(Date.UTC(anio, Number(mes), 0, 23, 59, 59)).toISOString(),
  });

  const handleConciliar = async () => {
    setError(null);
    setResumen(null);
    try {
      const { fechaInicio, fechaFin } = buildRange();
      const c = await api.facturacion.conciliarGlobal(fechaInicio, fechaFin);
      setResumen(
        `Ventas: $${c.totalVentasCobradas} (${c.ordenesCobradasCount}) · Individual: $${c.totalFacturadoIndividual} · Global: $${c.totalFacturadoGlobal} · Pendiente: $${c.totalPendienteGlobal} · Cuadre: ${c.cuadreExacto ? 'OK' : 'Revisar'}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al conciliar periodo.');
    }
  };

  const handleEmitirGlobal = async () => {
    setError(null);
    setResumen(null);
    try {
      const { fechaInicio, fechaFin } = buildRange();
      const r = await api.facturacion.emitirGlobal({
        periodicidad,
        mes,
        anio,
        fechaInicio,
        fechaFin,
      });
      setResumen(`Global timbrada (${r.ordenesIncluidas} órdenes, $${r.cfdi.total} MXN).`);
      onEmitido();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible emitir la factura global.');
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-xs">
      <h3 className="text-sm font-semibold text-white">Factura Global y Exportación Mensual</h3>
      <PeriodoSelectores
        anio={anio}
        mes={mes}
        periodicidad={periodicidad}
        onAnio={setAnio}
        onMes={setMes}
        onPeriodicidad={setPeriodicidad}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void handleConciliar()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 text-zinc-200 hover:bg-zinc-800"
        >
          <Calculator size={14} /> Conciliar Periodo
        </button>
        <button
          type="button"
          onClick={() => void handleEmitirGlobal()}
          className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-500"
        >
          Emitir Factura Global
        </button>
        <a
          href={api.facturacion.exportZipUrl(anio, mes)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500"
        >
          <Archive size={14} /> Descargar ZIP Mensual (XML + PDF + CSV)
        </a>
      </div>
      {resumen && <p className="rounded bg-emerald-500/15 p-2.5 text-emerald-200">{resumen}</p>}
      {error && <p className="rounded bg-red-500/15 p-2.5 text-red-300">{error}</p>}
    </div>
  );
}
