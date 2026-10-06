'use client';

export default function DashboardPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8 text-neutral-800">
      <header className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reportes y Corte Z</h1>
          <p className="text-neutral-500">Métricas en tiempo real del turno actual</p>
        </div>
        <button className="bg-neutral-900 text-white px-6 py-2 rounded-xl font-medium shadow-lg hover:shadow-xl transition-all">
          Exportar PDF
        </button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-neutral-200 p-6 rounded-2xl shadow-sm">
          <h3 className="text-sm font-medium text-neutral-500 mb-2">Ventas Totales</h3>
          <p className="text-4xl font-bold tabular-nums">$12,450.00</p>
          <span className="text-emerald-500 text-sm font-medium mt-2 block">+14% vs ayer</span>
        </div>
        <div className="bg-white border border-neutral-200 p-6 rounded-2xl shadow-sm">
          <h3 className="text-sm font-medium text-neutral-500 mb-2">Efectivo en Caja (Esperado)</h3>
          <p className="text-4xl font-bold tabular-nums">$4,200.00</p>
        </div>
        <div className="bg-white border border-neutral-200 p-6 rounded-2xl shadow-sm">
          <h3 className="text-sm font-medium text-neutral-500 mb-2">Tickets Abiertos</h3>
          <p className="text-4xl font-bold tabular-nums">8</p>
        </div>
      </div>

      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="p-6 border-b border-neutral-200">
          <h3 className="text-lg font-bold">Desglose de Métodos de Pago</h3>
        </div>
        <table className="w-full text-left">
          <thead className="bg-neutral-50 text-neutral-500 text-sm">
            <tr>
              <th className="p-4 font-medium">Método</th>
              <th className="p-4 font-medium text-right">Transacciones</th>
              <th className="p-4 font-medium text-right">Monto Neto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            <tr>
              <td className="p-4 font-medium">Tarjeta de Crédito</td>
              <td className="p-4 text-right tabular-nums">45</td>
              <td className="p-4 text-right tabular-nums font-medium">$8,250.00</td>
            </tr>
            <tr>
              <td className="p-4 font-medium">Efectivo</td>
              <td className="p-4 text-right tabular-nums">12</td>
              <td className="p-4 text-right tabular-nums font-medium">$4,200.00</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}