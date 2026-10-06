'use client';

// Este componente usa CSS media queries de impresion para renderizarse 
// a 80mm de ancho (formato ESC/POS web termico).

interface TicketProps {
  orden: any;
  empresa: { nombre: string; direccion: string; rfc: string };
}

export function TicketImpreso({ orden, empresa }: TicketProps) {
  return (
    <div className="hidden print:block w-[80mm] text-black font-mono text-xs bg-white">
      <div className="text-center mb-4">
        <h1 className="font-bold text-lg uppercase">{empresa.nombre}</h1>
        <p>{empresa.direccion}</p>
        <p>RFC: {empresa.rfc}</p>
      </div>

      <div className="border-t border-black border-dashed py-2 mb-2">
        <p>TICKET: #{orden.id}</p>
        <p>FECHA: {new Date().toLocaleString()}</p>
        <p>MESA: {orden.mesa}</p>
        <p>MESERO: {orden.mesero}</p>
      </div>

      <table className="w-full mb-4">
        <thead>
          <tr className="border-b border-black">
            <th className="text-left w-8">CANT</th>
            <th className="text-left">DESC</th>
            <th className="text-right">IMPORTE</th>
          </tr>
        </thead>
        <tbody>
          {orden.items.map((i: any, idx: number) => (
            <tr key={idx}>
              <td className="align-top py-1">{i.qty}</td>
              <td className="align-top py-1 uppercase">{i.nombre}</td>
              <td className="align-top text-right py-1">$ {i.total.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-black pt-2 mb-6">
        <div className="flex justify-between font-bold text-sm">
          <span>TOTAL</span>
          <span>$ {orden.total.toFixed(2)}</span>
        </div>
      </div>

      <div className="text-center text-[10px]">
        <p>*** GRACIAS POR SU VISITA ***</p>
        <p>ESTE NO ES UN COMPROBANTE FISCAL</p>
      </div>
    </div>
  );
}