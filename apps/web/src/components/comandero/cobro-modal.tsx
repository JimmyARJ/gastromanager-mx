'use client';

import { useState } from 'react';
import { formatMXN } from '@/lib/utils';
import { ExactDecimal } from '@gastromanager/shared-types';

export interface CobroSubmitPayload {
  monto: number;
  metodoPago: 'efectivo' | 'tarjeta' | 'transferencia';
  propinaMonto: number;
  divisiones: number;
}

interface CobroModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalOriginal: string | number;
  isOffline?: boolean;
  onCobrar: (payload: CobroSubmitPayload) => Promise<void>;
}

const METODOS_PAGO: Array<'efectivo' | 'tarjeta' | 'transferencia'> = [
  'efectivo',
  'tarjeta',
  'transferencia',
];

export function CobroModal({
  isOpen,
  onClose,
  totalOriginal,
  isOffline = false,
  onCobrar,
}: CobroModalProps) {
  const [propinaPct, setPropinaPct] = useState<number>(0);
  const [customPropina, setCustomPropina] = useState<string>('');
  const [divisiones, setDivisiones] = useState<number>(1);
  const [metodo, setMetodo] = useState<'efectivo' | 'tarjeta' | 'transferencia'>('efectivo');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const baseDecimal = new ExactDecimal(totalOriginal);
  const propinaDecimal = customPropina
    ? new ExactDecimal(customPropina || '0').toDecimalPlaces(2)
    : baseDecimal.times(propinaPct).dividedBy(100).toDecimalPlaces(2);

  const granTotalDecimal = baseDecimal.plus(propinaDecimal);
  const montoPorPersonaDecimal = granTotalDecimal
    .dividedBy(divisiones > 0 ? divisiones : 1)
    .toDecimalPlaces(2);

  const metodoEfectivo = isOffline ? 'efectivo' : metodo;

  const handleSubmit = async () => {
    setIsLoading(true);
    try {
      await onCobrar({
        monto: parseFloat(baseDecimal.toFixed(2)),
        metodoPago: metodoEfectivo,
        propinaMonto: parseFloat(propinaDecimal.toFixed(2)),
        divisiones,
      });
      onClose();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white/10 border border-white/20 rounded-2xl shadow-2xl p-6 w-full max-w-lg backdrop-blur-xl text-white">
        <h2 className="text-2xl font-light mb-6 tracking-tight">Cobrar Cuenta</h2>

        <div className="space-y-6">
          <div className="bg-black/20 p-4 rounded-xl border border-white/5 flex flex-col gap-2">
            <div className="flex justify-between text-white/60">
              <span>Saldo de orden</span>
              <span className="tabular-nums">{formatMXN(baseDecimal.toFixed(2))}</span>
            </div>
            <div className="flex justify-between text-white/60">
              <span>Propina</span>
              <span className="tabular-nums">{formatMXN(propinaDecimal.toFixed(2))}</span>
            </div>
            <div className="flex justify-between text-xl font-medium pt-2 border-t border-white/10">
              <span>Total a cobrar</span>
              <span className="tabular-nums">{formatMXN(granTotalDecimal.toFixed(2))}</span>
            </div>
          </div>

          <div>
            <label className="block text-sm text-white/60 mb-2">Propina Sugerida</label>
            <div className="grid grid-cols-4 gap-2">
              {[0, 10, 15, 20].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    setPropinaPct(pct);
                    setCustomPropina('');
                  }}
                  className={`py-3 rounded-xl transition-all active:scale-[0.98] ${
                    propinaPct === pct && !customPropina
                      ? 'bg-blue-600 text-white'
                      : 'bg-white/5 hover:bg-white/10'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm text-white/60 mb-2">
              Dividir Cuenta ({divisiones} personas)
            </label>
            <div className="flex gap-4 items-center">
              <input
                type="range"
                min="1"
                max="10"
                value={divisiones}
                onChange={(e) => setDivisiones(parseInt(e.target.value, 10))}
                className="flex-1 accent-blue-500"
              />
              <span className="tabular-nums font-medium bg-white/10 px-3 py-1 rounded-lg">
                {formatMXN(montoPorPersonaDecimal.toFixed(2))}{' '}
                <span className="text-white/40 text-sm">c/u</span>
              </span>
            </div>
          </div>

          <div>
            <label className="block text-sm text-white/60 mb-2">Método de Pago</label>
            {isOffline && (
              <p className="mb-2 text-xs text-amber-300 bg-amber-500/15 border border-amber-500/30 rounded-lg px-3 py-1.5">
                Modo Offline activo: únicamente se permite cobro en efectivo. Tarjeta y
                transferencia requieren conexión en línea.
              </p>
            )}
            <div className="grid grid-cols-3 gap-2">
              {METODOS_PAGO.map((m) => {
                const disabledByOffline = isOffline && m !== 'efectivo';
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={disabledByOffline}
                    onClick={() => setMetodo(m)}
                    className={`py-3 rounded-xl capitalize transition-all active:scale-[0.98] ${
                      metodoEfectivo === m
                        ? 'bg-blue-600 text-white'
                        : 'bg-white/5 hover:bg-white/10'
                    } ${disabledByOffline ? 'opacity-35 cursor-not-allowed' : ''}`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex gap-3 mt-8">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isLoading}
            className="flex-1 py-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-medium shadow-[0_0_20px_rgba(37,99,235,0.4)] transition-all active:scale-[0.98] disabled:opacity-50"
          >
            {isLoading ? 'Procesando...' : 'Confirmar Pago'}
          </button>
        </div>
      </div>
    </div>
  );
}
