import { TipoPrintJob } from '@gastromanager/shared-types';

export interface ImpresoraEstacion {
  id: number;
  nombre: string;
  tipo: string; // 'cocina' | 'barra' | 'caja'
  activa: boolean;
  esPredeterminada: boolean;
  anchoMm: number;
}

export interface RuteoModificadorInput {
  nombre: string;
  precioExtra?: string;
}

export interface RuteoItemInput {
  detalleId: string;
  productoId: number;
  nombreProducto: string;
  cantidad: number;
  notas?: string | null;
  modificadores?: RuteoModificadorInput[];
  categoriaId: number;
  categoriaNombre: string;
  categoriaImpresoraId: number | null;
}

export interface LoteEstacion {
  impresora: ImpresoraEstacion;
  items: RuteoItemInput[];
}

export function resolverImpresoraDefaultCocina(
  impresoras: ImpresoraEstacion[],
): ImpresoraEstacion | null {
  const activas = impresoras.filter(
    (imp) => imp.activa && (imp.tipo === 'cocina' || imp.tipo === 'barra'),
  );
  if (activas.length === 0) return null;

  const predeterminadaCocina = activas.find(
    (imp) => imp.esPredeterminada && imp.tipo === 'cocina',
  );
  if (predeterminadaCocina) return predeterminadaCocina;

  const predeterminadaCualquiera = activas.find((imp) => imp.esPredeterminada);
  if (predeterminadaCualquiera) return predeterminadaCualquiera;

  const primeraCocina = [...activas]
    .filter((imp) => imp.tipo === 'cocina')
    .sort((a, b) => a.id - b.id)[0];
  if (primeraCocina) return primeraCocina;

  return [...activas].sort((a, b) => a.id - b.id)[0] ?? null;
}

export function resolverImpresoraCaja(
  impresoras: ImpresoraEstacion[],
): ImpresoraEstacion | null {
  const activasCaja = impresoras.filter((imp) => imp.activa && imp.tipo === 'caja');
  if (activasCaja.length > 0) {
    return (
      activasCaja.find((imp) => imp.esPredeterminada) ??
      [...activasCaja].sort((a, b) => a.id - b.id)[0] ??
      null
    );
  }
  // Fallback si el restaurante usa una sola impresora para todo
  const activas = impresoras.filter((imp) => imp.activa);
  return (
    activas.find((imp) => imp.esPredeterminada) ??
    [...activas].sort((a, b) => a.id - b.id)[0] ??
    null
  );
}

export function ruteoPorEstacion(
  items: RuteoItemInput[],
  impresoras: ImpresoraEstacion[],
): LoteEstacion[] {
  if (items.length === 0) return [];

  const activasMap = new Map<number, ImpresoraEstacion>();
  for (const imp of impresoras) {
    if (imp.activa) {
      activasMap.set(imp.id, imp);
    }
  }

  const fallbackCocina = resolverImpresoraDefaultCocina(impresoras);
  const lotesMap = new Map<number, LoteEstacion>();

  for (const item of items) {
    let target: ImpresoraEstacion | null = null;
    if (item.categoriaImpresoraId !== null) {
      const asignada = activasMap.get(item.categoriaImpresoraId);
      if (asignada) {
        target = asignada;
      }
    }
    if (!target) {
      target = fallbackCocina;
    }
    if (!target) {
      continue;
    }

    const existente = lotesMap.get(target.id);
    if (existente) {
      existente.items.push(item);
    } else {
      lotesMap.set(target.id, {
        impresora: target,
        items: [item],
      });
    }
  }

  return Array.from(lotesMap.values());
}

export interface ReferenciaJobParams {
  ordenId?: string | bigint | number;
  ronda?: number;
  turnoId?: number;
  impresoraId?: number;
  esReimpresion?: boolean;
  reimpresionToken?: string;
}

export function construirReferenciaJob(
  tipo: TipoPrintJob,
  params: ReferenciaJobParams,
): string {
  const suffix =
    params.esReimpresion && params.reimpresionToken
      ? `:reimpresion:${params.reimpresionToken}`
      : '';

  switch (tipo) {
    case 'COMANDA':
      return `orden:${String(params.ordenId ?? '0')}:ronda:${params.ronda ?? 1}${suffix}`;
    case 'TICKET':
      return `orden:${String(params.ordenId ?? '0')}${suffix}`;
    case 'CORTE':
      return `turno:${String(params.turnoId ?? '0')}${suffix}`;
    case 'PRUEBA':
      return `prueba:${String(params.impresoraId ?? '0')}:${params.reimpresionToken ?? Date.now()}`;
  }
}
