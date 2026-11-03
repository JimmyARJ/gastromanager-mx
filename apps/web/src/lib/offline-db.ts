import type { AuthUser, Categoria, Mesa, Producto, TenantInfo, Zona } from './api';
import { calcularOrdenCompartida, ExactDecimal } from '@gastromanager/shared-types';

export const OFFLINE_DB_NAME = 'gastromanager_offline_db';
export const OFFLINE_DB_VERSION = 1;
export const OFFLINE_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas (1 turno máximo)

export interface OfflineSessionRecord {
  id: 'active_session';
  user: AuthUser;
  tenant: TenantInfo | null;
  sessionIssuedAt: number;
}

export interface OfflineCatalogCache {
  id: 'active_catalog';
  categorias: Categoria[];
  productos: Producto[];
  mesas: Mesa[];
  zonas: Zona[];
  catalogoVersion: number;
  ivaTasa: string;
  updatedAt: number;
}

export interface OfflineOrderLine {
  clientLineUuid: string;
  productoId: number;
  nombre: string;
  cantidad: number;
  precioUnitario: string;
  notas?: string | null;
  ronda: number;
  enviadoACocina: boolean;
  version: number;
  modificadores?: Array<{ id?: number; nombre: string; precioExtra: string }>;
}

export interface OfflinePagoRecord {
  idempotencyKey: string;
  monto: string;
  propina: string;
  metodoPago: 'efectivo';
  createdAt: string;
}

export interface OfflineOrderRecord {
  clientOrderUuid: string;
  folioProvisional: string;
  serverOrderId?: string | null;
  serverFolio?: string | null;
  mesaId: number | null;
  mesaNumero?: string;
  numComensales: number;
  estatus: 'abierta' | 'cerrada' | 'REQUIERE_REVISION';
  subtotal: string;
  descuento: string;
  impuestos: string;
  total: string;
  catalogoVersion: number;
  createdAt: string;
  detalles: OfflineOrderLine[];
  pagos: OfflinePagoRecord[];
}

export type OutboxMutationType =
  | 'CREATE_ORDEN'
  | 'ADD_ITEMS'
  | 'UPDATE_ITEM'
  | 'ENVIAR_COCINA'
  | 'REGISTRAR_PAGO'
  | 'CERRAR_ORDEN';

export type OutboxMutationStatus =
  | 'PENDING'
  | 'SYNCING'
  | 'SYNCED'
  | 'CONFLICT'
  | 'FAILED_PERMANENT';

export interface OutboxMutationRecord {
  id: string;
  idempotencyKey: string;
  clientOrderUuid: string;
  folioProvisional: string;
  type: OutboxMutationType;
  payload: Record<string, unknown>;
  status: OutboxMutationStatus;
  attempts: number;
  nextRetryAt: number;
  createdAt: number;
  sequence: number;
  errorMessage?: string | null;
  warningMessage?: string | null;
  httpStatus?: number | null;
}

// Almacenamiento en memoria de respaldo para entornos sin IndexedDB (SSR / tests Node)
const memoryStore = {
  session: null as OfflineSessionRecord | null,
  catalog: null as OfflineCatalogCache | null,
  orders: new Map<string, OfflineOrderRecord>(),
  outbox: new Map<string, OutboxMutationRecord>(),
  sequenceCounter: 0,
};

function hasIndexedDB(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('session')) {
        db.createObjectStore('session', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('catalog')) {
        db.createObjectStore('catalog', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('orders')) {
        db.createObjectStore('orders', { keyPath: 'clientOrderUuid' });
      }
      if (!db.objectStoreNames.contains('outbox')) {
        const outboxStore = db.createObjectStore('outbox', { keyPath: 'id' });
        outboxStore.createIndex('by_order', 'clientOrderUuid', { unique: false });
        outboxStore.createIndex('by_status', 'status', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function generateClientUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const hex = '0123456789abcdef';
  let uuid = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      uuid += '-';
    } else if (i === 14) {
      uuid += '4';
    } else if (i === 19) {
      uuid += hex[(Math.floor(Math.random() * 4) + 8)];
    } else {
      uuid += hex[Math.floor(Math.random() * 16)];
    }
  }
  return uuid;
}

export function generateProvisionalFolio(clientOrderUuid: string): string {
  const shortSuffix = clientOrderUuid.replace(/-/g, '').slice(0, 6).toUpperCase();
  return `PROV-${shortSuffix}`;
}

export async function saveOfflineSession(
  user: AuthUser,
  tenant: TenantInfo | null,
  issuedAt = Date.now(),
): Promise<OfflineSessionRecord> {
  const record: OfflineSessionRecord = {
    id: 'active_session',
    user,
    tenant,
    sessionIssuedAt: issuedAt,
  };
  memoryStore.session = record;

  if (!hasIndexedDB()) return record;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('session', 'readwrite');
    tx.objectStore('session').put(record);
    tx.oncomplete = () => {
      db.close();
      resolve(record);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getOfflineSession(): Promise<OfflineSessionRecord | null> {
  if (!hasIndexedDB()) return memoryStore.session;
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('session', 'readonly');
      const req = tx.objectStore('session').get('active_session');
      req.onsuccess = () => {
        db.close();
        resolve((req.result as OfflineSessionRecord | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return memoryStore.session;
  }
}

export function isOfflineSessionExpired(
  session: OfflineSessionRecord | null,
  now = Date.now(),
): boolean {
  if (!session) return true;
  return now - session.sessionIssuedAt > OFFLINE_SESSION_TTL_MS;
}

export async function saveOfflineCatalog(
  data: Omit<OfflineCatalogCache, 'id' | 'updatedAt'>,
): Promise<OfflineCatalogCache> {
  const record: OfflineCatalogCache = {
    id: 'active_catalog',
    ...data,
    updatedAt: Date.now(),
  };
  memoryStore.catalog = record;

  if (!hasIndexedDB()) return record;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('catalog', 'readwrite');
    tx.objectStore('catalog').put(record);
    tx.oncomplete = () => {
      db.close();
      resolve(record);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getOfflineCatalog(): Promise<OfflineCatalogCache | null> {
  if (!hasIndexedDB()) return memoryStore.catalog;
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('catalog', 'readonly');
      const req = tx.objectStore('catalog').get('active_catalog');
      req.onsuccess = () => {
        db.close();
        resolve((req.result as OfflineCatalogCache | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return memoryStore.catalog;
  }
}

export function recalculateOfflineOrderTotals(
  detalles: OfflineOrderLine[],
  ivaTasa = '0.16',
): { subtotal: string; descuento: string; impuestos: string; total: string } {
  const calc = calcularOrdenCompartida({
    ivaIncluido: true,
    ivaTasa,
    items: detalles.map((d) => ({
      precioOriginal: d.precioUnitario,
      cantidad: d.cantidad,
      modificadores: d.modificadores ?? [],
    })),
  });
  return {
    subtotal: calc.subtotal.toFixed(2),
    descuento: calc.descuento.toFixed(2),
    impuestos: calc.impuestos.toFixed(2),
    total: calc.total.toFixed(2),
  };
}

export async function saveOfflineOrder(order: OfflineOrderRecord): Promise<OfflineOrderRecord> {
  memoryStore.orders.set(order.clientOrderUuid, order);
  if (!hasIndexedDB()) return order;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('orders', 'readwrite');
    tx.objectStore('orders').put(order);
    tx.oncomplete = () => {
      db.close();
      resolve(order);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getOfflineOrder(
  clientOrderUuid: string,
): Promise<OfflineOrderRecord | null> {
  if (!hasIndexedDB()) {
    return memoryStore.orders.get(clientOrderUuid) ?? null;
  }
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('orders', 'readonly');
    const req = tx.objectStore('orders').get(clientOrderUuid);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as OfflineOrderRecord | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function listOfflineOrders(): Promise<OfflineOrderRecord[]> {
  if (!hasIndexedDB()) {
    return Array.from(memoryStore.orders.values());
  }
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('orders', 'readonly');
    const req = tx.objectStore('orders').getAll();
    req.onsuccess = () => {
      db.close();
      resolve((req.result as OfflineOrderRecord[]) ?? []);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function enqueueOutboxMutation(params: {
  id?: string;
  idempotencyKey?: string;
  clientOrderUuid: string;
  folioProvisional: string;
  type: OutboxMutationType;
  payload: Record<string, unknown>;
}): Promise<OutboxMutationRecord> {
  const id = params.id ?? generateClientUuid();
  const idempotencyKey = params.idempotencyKey ?? `idem-${id}`;
  memoryStore.sequenceCounter += 1;

  const record: OutboxMutationRecord = {
    id,
    idempotencyKey,
    clientOrderUuid: params.clientOrderUuid,
    folioProvisional: params.folioProvisional,
    type: params.type,
    payload: params.payload,
    status: 'PENDING',
    attempts: 0,
    nextRetryAt: 0,
    createdAt: Date.now(),
    sequence: memoryStore.sequenceCounter,
  };

  memoryStore.outbox.set(record.id, record);

  if (hasIndexedDB()) {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('outbox', 'readwrite');
      tx.objectStore('outbox').put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('offline:outbox-updated'));
  }

  return record;
}

export async function updateOutboxMutation(
  mutation: OutboxMutationRecord,
): Promise<OutboxMutationRecord> {
  memoryStore.outbox.set(mutation.id, mutation);
  if (hasIndexedDB()) {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('outbox', 'readwrite');
      tx.objectStore('outbox').put(mutation);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('offline:outbox-updated'));
  }
  return mutation;
}

export async function removeOutboxMutation(id: string): Promise<void> {
  memoryStore.outbox.delete(id);
  if (hasIndexedDB()) {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('outbox', 'readwrite');
      tx.objectStore('outbox').delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('offline:outbox-updated'));
  }
}

export async function listOutboxMutations(): Promise<OutboxMutationRecord[]> {
  let items: OutboxMutationRecord[];
  if (!hasIndexedDB()) {
    items = Array.from(memoryStore.outbox.values());
  } else {
    const db = await openDatabase();
    items = await new Promise<OutboxMutationRecord[]>((resolve, reject) => {
      const tx = db.transaction('outbox', 'readonly');
      const req = tx.objectStore('outbox').getAll();
      req.onsuccess = () => {
        db.close();
        resolve((req.result as OutboxMutationRecord[]) ?? []);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  }
  return items.sort((a, b) => a.sequence - b.sequence || a.createdAt - b.createdAt);
}

/**
 * Borra completamente el almacenamiento local al cerrar sesión (requisito de seguridad).
 */
export async function clearOfflineDatabase(): Promise<void> {
  memoryStore.session = null;
  memoryStore.catalog = null;
  memoryStore.orders.clear();
  memoryStore.outbox.clear();
  memoryStore.sequenceCounter = 0;

  if (!hasIndexedDB()) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['session', 'catalog', 'orders', 'outbox'], 'readwrite');
      tx.objectStore('session').clear();
      tx.objectStore('catalog').clear();
      tx.objectStore('orders').clear();
      tx.objectStore('outbox').clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignorar errores al limpiar DB
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('offline:outbox-updated'));
  }
}

export function formatDecimalMultiply(a: string | number, b: string | number): string {
  return new ExactDecimal(a).times(b).toFixed(2);
}

export function formatDecimalSum(values: Array<string | number>): string {
  return values
    .reduce((acc, v) => acc.plus(new ExactDecimal(v || 0)), new ExactDecimal(0))
    .toFixed(2);
}
