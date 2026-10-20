'use client';

import { formatMXN } from '@/lib/utils';

export interface TicketItem {
  qty: number;
  nombre: string;
  total: string | number;
}

export interface TicketOrdenData {
  id: string;
  folio?: string;
  mesa: string;
  mesero: string;
  subtotal?: string | number;
  descuento?: string | number;
  impuestos?: string | number;
  total: string | number;
  items: TicketItem[];
}

interface TicketProps {
  orden: TicketOrdenData;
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
        <p>TICKET: #{orden.folio || orden.id}</p>
        <p>FECHA: {new Date().toLocaleString('es-MX')}</p>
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
          {orden.items.map((i, idx) => (
            <tr key={idx}>
              <td className="align-top py-1">{i.qty}</td>
              <td className="align-top py-1 uppercase">{i.nombre}</td>
              <td className="align-top text-right py-1">{formatMXN(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-black pt-2 mb-6 space-y-1">
        {orden.subtotal !== undefined && (
          <div className="flex justify-between text-xs">
            <span>SUBTOTAL</span>
            <span>{formatMXN(orden.subtotal)}</span>
          </div>
        )}
        {orden.impuestos !== undefined && (
          <div className="flex justify-between text-xs">
            <span>IVA</span>
            <span>{formatMXN(orden.impuestos)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-sm">
          <span>TOTAL</span>
          <span>{formatMXN(orden.total)}</span>
        </div>
      </div>

      <div className="text-center text-[10px]">
        <p>*** GRACIAS POR SU VISITA ***</p>
        <p>ESTE NO ES UN COMPROBANTE FISCAL</p>
      </div>
    </div>
  );
}