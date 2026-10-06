'use client';

import { useState } from 'react';

interface CobroModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalOriginal: number;
  onCobrar: (payload: any) => Promise<void>;
}

export function CobroModal({ isOpen, onClose, totalOriginal, onCobrar }: CobroModalProps) {
  const [propinaPct, setPropinaPct] = useState<number>(0);
  const [customPropina, setCustomPropina] = useState<string>('');
  const [divisiones, setDivisiones] = useState<number>(1);
  const [metodo, setMetodo] = useState<'efectivo' | 'tarjeta' | 'transferencia'>('efectivo');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const propinaCalculada = customPropina 
    ? parseFloat(customPropina) || 0
    : (totalOriginal * propinaPct) / 100;
    
  const granTotal = totalOriginal + propinaCalculada;
  const montoPorPersona = granTotal / divisiones;

  const formatMXN = (val: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val);

  const handleSubmit = async () => {
    setIsLoading(true);
    await onCobrar({
      monto: granTotal,
      metodoPago: metodo,
      propinaMonto: propinaCalculada,
      divisiones // opcional informativo
    });
    setIsLoading(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white/10 border border-white/20 rounded-2xl shadow-2xl p-6 w-full max-w-lg backdrop-blur-xl text-white">
        <h2 className="text-2xl font-light mb-6 tracking-tight">Cobrar Cuenta</h2>
        
        <div className="space-y-6">
          {/* Resumen */}
          <div className="bg-black/20 p-4 rounded-xl border border-white/5 flex flex-col gap-2">
            <div className="flex justify-between text-white/60">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatMXN(totalOriginal)}</span>
            </div>
            <div className="flex justify-between text-white/60">
              <span>Propina</span>
              <span className="tabular-nums">{formatMXN(propinaCalculada)}</span>
            </div>
            <div className="flex justify-between text-xl font-medium pt-2 border-t border-white/10">
              <span>Total</span>
              <span className="tabular-nums">{formatMXN(granTotal)}</span>
            </div>
          </div>

          {/* Propina */}
          <div>
            <label className="block text-sm text-white/60 mb-2">Propina Sugerida</label>
            <div className="grid grid-cols-4 gap-2">
              {[0, 10, 15, 20].map((pct) => (
                <button
                  key={pct}
                  onClick={() => { setPropinaPct(pct); setCustomPropina(''); }}
                  className={py-3 rounded-xl transition-all active:scale-[0.98] }
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          {/* Dividir Cuenta */}
          <div>
            <label className="block text-sm text-white/60 mb-2">Dividir Cuenta ({divisiones} personas)</label>
            <div className="flex gap-4 items-center">
              <input 
                type="range" min="1" max="10" 
                value={divisiones} 
                onChange={e => setDivisiones(parseInt(e.target.value))}
                className="flex-1 accent-blue-500"
              />
              <span className="tabular-nums font-medium bg-white/10 px-3 py-1 rounded-lg">
                {formatMXN(montoPorPersona)} <span className="text-white/40 text-sm">c/u</span>
              </span>
            </div>
          </div>

          {/* Metodo Pago */}
          <div>
            <label className="block text-sm text-white/60 mb-2">Método de Pago</label>
            <div className="grid grid-cols-3 gap-2">
              {['efectivo', 'tarjeta', 'transferencia'].map((m) => (
                <button
                  key={m}
                  onClick={() => setMetodo(m as any)}
                  className={py-3 rounded-xl capitalize transition-all active:scale-[0.98] }
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

        </div>

        {/* Acciones */}
        <div className="flex gap-3 mt-8">
          <button onClick={onClose} className="flex-1 py-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-colors">
            Cancelar
          </button>
          <button onClick={handleSubmit} disabled={isLoading} className="flex-1 py-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-medium shadow-[0_0_20px_rgba(37,99,235,0.4)] transition-all active:scale-[0.98] disabled:opacity-50">
            {isLoading ? 'Procesando...' : 'Confirmar Pago'}
          </button>
        </div>
      </div>
    </div>
  );
}