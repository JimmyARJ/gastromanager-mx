'use client';

import { useState } from 'react';

export default function CocinaPage() {
  const [tickets] = useState([
    {
      id: 1,
      mesa: 'Mesa 4',
      ronda: 1,
      tiempo: '10:45', // mock de tiempo activo
      items: [
        { id: 101, qty: 2, nombre: 'Ribeye 400g', notas: 'Término medio, puré', estado: 'PENDIENTE' },
        { id: 102, qty: 1, nombre: 'Guacamole', notas: '', estado: 'PREPARANDO' }
      ]
    },
    {
      id: 2,
      mesa: 'Barra 2',
      ronda: 1,
      tiempo: '02:15',
      items: [
        { id: 103, qty: 1, nombre: 'Margarita Clásica', notas: 'Sin sal', estado: 'PENDIENTE' }
      ]
    }
  ]);

  return (
    <div className="min-h-screen bg-black text-white p-6 font-sans">
      <header className="flex justify-between items-center mb-8 border-b border-white/10 pb-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tighter text-white">KDS <span className="font-light text-white/50">Kitchen Display</span></h1>
          <div className="flex gap-4 mt-2">
            <span className="flex items-center gap-2 text-sm"><div className="w-3 h-3 rounded-full bg-red-500 animate-pulse"></div> En vivo (SSE)</span>
            <span className="text-sm text-white/50">2 Tickets activos</span>
          </div>
        </div>
        <div className="flex gap-2">
           <button className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 transition-colors font-medium">
             Filtros
           </button>
        </div>
      </header>

      {/* Grid de Tickets */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
        {tickets.map(ticket => (
          <div key={ticket.id} className="bg-neutral-900 border border-white/10 rounded-2xl overflow-hidden flex flex-col shadow-2xl">
            {/* Cabecera del Ticket */}
            <div className="bg-neutral-800 p-4 border-b border-white/10 flex justify-between items-center">
              <div>
                <h3 className="text-2xl font-bold">{ticket.mesa}</h3>
                <p className="text-sm text-white/50">Ronda {ticket.ronda}</p>
              </div>
              <div className="text-right">
                <div className="text-xl font-mono text-amber-500">{ticket.tiempo}</div>
              </div>
            </div>

            {/* Lista de Items */}
            <div className="flex-1 p-4 space-y-3">
              {ticket.items.map(item => (
                <button key={item.id} className={w-full text-left flex items-start gap-3 p-4 rounded-xl transition-all active:scale-[0.98] }>
                  <div className="bg-white/10 w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0">
                    {item.qty}
                  </div>
                  <div>
                    <div className="font-bold text-lg leading-tight">{item.nombre}</div>
                    {item.notas && <div className="text-sm text-amber-400/90 mt-1 uppercase font-medium">{item.notas}</div>}
                  </div>
                </button>
              ))}
            </div>

            {/* Acción de Ronda Completa */}
            <div className="p-4 border-t border-white/10 bg-neutral-950/50">
              <button className="w-full py-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-lg tracking-wide transition-all active:scale-[0.98]">
                MARCAR RONDA LISTA
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}