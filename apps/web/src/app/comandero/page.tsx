'use client';
import { useState } from 'react';
import { CobroModal } from '@/components/comandero/cobro-modal';

export default function ComanderoPage() {
  const [isCobroOpen, setIsCobroOpen] = useState(false);
  const totalDemo = 1250.50; // TODO: Reemplazar con datos reales del estado de la orden

  return (
    <div className="flex h-screen bg-neutral-900 text-white overflow-hidden font-sans selection:bg-blue-500/30">
      
      {/* Panel Principal: Categorías y Productos */}
      <div className="flex-1 p-6 lg:p-8 overflow-y-auto">
         <header className="flex justify-between items-center mb-10">
           <div>
             <h1 className="text-3xl font-light tracking-tight">Comandero</h1>
             <p className="text-white/50 text-sm mt-1">Selecciona productos para agregar a la mesa</p>
           </div>
           
           {/* Categorias Tabs (Mock) */}
           <div className="flex gap-2 p-1 bg-white/5 rounded-xl border border-white/10">
             {['Bebidas', 'Entradas', 'Plato Fuerte', 'Postres'].map((cat, i) => (
               <button key={cat} className={px-4 py-2 rounded-lg text-sm transition-colors }>
                 {cat}
               </button>
             ))}
           </div>
         </header>

         {/* Grid de Productos */}
         <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((item) => (
              <button key={item} className="group relative bg-white/5 border border-white/10 rounded-2xl p-6 aspect-square flex flex-col items-center justify-center hover:bg-white/10 hover:border-white/20 active:scale-[0.98] transition-all overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                <span className="text-lg font-medium text-center z-10">Ribeye 400g</span>
                <span className="text-emerald-400 mt-3 font-medium tabular-nums z-10">.00</span>
              </button>
            ))}
         </div>
      </div>

      {/* Panel Lateral: Carrito / Cuenta */}
      <aside className="w-[400px] bg-black/40 border-l border-white/10 backdrop-blur-2xl p-6 flex flex-col shadow-[-20px_0_40px_rgba(0,0,0,0.3)] z-10 relative">
        <header className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-light">Mesa 4</h2>
          <span className="bg-emerald-500/20 text-emerald-400 px-3 py-1 rounded-full text-xs font-medium border border-emerald-500/20">Abierta</span>
        </header>

        {/* Lista de Items */}
        <div className="flex-1 overflow-y-auto space-y-3 -mx-2 px-2 pb-4 custom-scrollbar">
           {/* Item Pendiente */}
           <div className="flex justify-between items-start bg-white/5 p-4 rounded-xl border border-white/10 relative overflow-hidden">
             <div className="absolute left-0 top-0 bottom-0 w-1 bg-amber-500" />
             <div>
               <div className="font-medium text-white/90">2x Ribeye 400g</div>
               <div className="text-sm text-white/50 mt-1">Término medio, puré</div>
             </div>
             <div className="font-medium text-emerald-400 tabular-nums">,700.00</div>
           </div>

           {/* Item Enviado */}
           <div className="flex justify-between items-start p-4 rounded-xl border border-transparent opacity-60">
             <div>
               <div className="font-medium text-white/90">1x Guacamole</div>
             </div>
             <div className="font-medium text-emerald-400 tabular-nums">.00</div>
           </div>
        </div>

        {/* Totales y Acciones Táctiles */}
        <div className="pt-6 border-t border-white/10 mt-auto">
           <div className="flex justify-between text-lg mb-6">
             <span className="text-white/60">Total</span>
             <span className="tabular-nums font-medium text-2xl tracking-tight text-white/90">,850.00</span>
           </div>
           <div className="grid grid-cols-2 gap-3">
             <button className="py-5 rounded-2xl bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 border border-amber-500/20 font-medium transition-all active:scale-[0.96]">
               Marchar
             </button>
             <button onClick={() => setIsCobroOpen(true)} className="py-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium shadow-[0_0_20px_rgba(16,185,129,0.2)] hover:shadow-[0_0_30px_rgba(16,185,129,0.4)] transition-all active:scale-[0.96] border border-emerald-500/50">
               Cobrar
             </button>
           </div>
        </div>
      </aside>

      {/* Modal de Cobro (Glassmorphism Premium) */}
      <CobroModal 
        isOpen={isCobroOpen}
        onClose={() => setIsCobroOpen(false)}
        totalOriginal={totalDemo}
        onCobrar={async (payload) => {
          console.log('Cobrando', payload);
          // TODO: fetchApi a POST /pagos
          await new Promise(r => setTimeout(r, 1000));
        }}
      />
    </div>
  );
}