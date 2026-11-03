'use client';

import { formatMXN } from '@/lib/utils';

export interface TicketItem {
  qty: number;
  nombre: string;
  total: string | number;
  notas?: string | null;
}

export interface TicketOrdenData {
  id: string;
  folio?: string;
  mesa: string;
  mesero: string;
  subtotal?: string | number;
  descuento?: string | number;
  impuestos?: string | number;
  propina?: string | number;
  total: string | number;
  esReimpresion?: boolean;
  esFolioProvisional?: boolean;
  qrFacturacionUrl?: string;
  items: TicketItem[];
}

interface TicketProps {
  orden: TicketOrdenData;
  empresa: { nombre: string; direccion: string; rfc: string };
  visiblePreview?: boolean;
}

export function TicketImpreso({ orden, empresa, visiblePreview = false }: TicketProps) {
  const qrUrl =
    orden.qrFacturacionUrl ||
    `https://facturacion.gastromanager.mx/autofactura/${orden.folio || orden.id}`;

  return (
    <div
      className={`${
        visiblePreview ? 'block' : 'hidden print:block'
      } w-[80mm] max-w-full text-black font-mono text-xs bg-white p-3 mx-auto`}
    >
      {orden.esReimpresion && (
        <div className="bg-black text-white text-center font-bold py-1 mb-2 tracking-widest uppercase">
          *** REIMPRESIÓN ***
        </div>
      )}

      {orden.esFolioProvisional && (
        <div className="border border-black text-center font-bold py-0.5 mb-2 text-[10px] uppercase">
          * FOLIO PROVISIONAL OFFLINE *
        </div>
      )}

      <div className="text-center mb-3">
        <h1 className="font-bold text-base uppercase">{empresa.nombre}</h1>
        <p className="text-[11px]">{empresa.direccion}</p>
        <p className="text-[11px]">RFC: {empresa.rfc}</p>
      </div>

      <div className="border-t border-black border-dashed py-2 mb-2 space-y-0.5">
        <p>TICKET: #{orden.folio || orden.id}</p>
        <p>FECHA: {new Date().toLocaleString('es-MX')}</p>
        <p>MESA: {orden.mesa}</p>
        <p>MESERO: {orden.mesero}</p>
      </div>

      <table className="w-full mb-3">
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
              <td className="align-top py-1 uppercase">
                <div>{i.nombre}</div>
                {i.notas && <div className="text-[10px] italic">Nota: {i.notas}</div>}
              </td>
              <td className="align-top text-right py-1">{formatMXN(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-black pt-2 mb-4 space-y-1">
        {orden.subtotal !== undefined && (
          <div className="flex justify-between text-xs">
            <span>SUBTOTAL</span>
            <span>{formatMXN(orden.subtotal)}</span>
          </div>
        )}
        {orden.descuento !== undefined && Number(orden.descuento) > 0 && (
          <div className="flex justify-between text-xs">
            <span>DESCUENTO</span>
            <span>-{formatMXN(orden.descuento)}</span>
          </div>
        )}
        {orden.impuestos !== undefined && (
          <div className="flex justify-between text-xs">
            <span>IVA (16%)</span>
            <span>{formatMXN(orden.impuestos)}</span>
          </div>
        )}
        {orden.propina !== undefined && Number(orden.propina) > 0 && (
          <div className="flex justify-between text-xs">
            <span>PROPINA</span>
            <span>{formatMXN(orden.propina)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-sm border-t border-black pt-1">
          <span>TOTAL</span>
          <span>{formatMXN(orden.total)}</span>
        </div>
      </div>

      {/* Espacio reservado para QR de autofacturación CFDI 4.0 */}
      <div className="border border-dashed border-black p-2 mb-3 text-center">
        <p className="font-bold text-[10px] uppercase mb-1">[ QR FACTURACIÓN / VERIFICACIÓN ]</p>
        <div className="mx-auto my-1 flex h-16 w-16 items-center justify-center border border-black text-[9px] font-bold">
          QR CFDI
        </div>
        <p className="text-[9px] break-all">{qrUrl}</p>
      </div>

      <div className="text-center text-[10px]">
        <p>*** GRACIAS POR SU VISITA ***</p>
        <p>ESTE NO ES UN COMPROBANTE FISCAL</p>
      </div>
    </div>
  );
}
