import * as fs from 'fs';
import * as path from 'path';
import * as net from 'net';
import * as http from 'http';
import * as os from 'os';
import {
  AnchoPapelMm,
  ComandaTemplateData,
  TicketTemplateData,
  CorteZTemplateData,
  PruebaTemplateData,
  renderComandaCocina,
  renderTicketCuenta,
  renderCorteZ,
  renderPaginaPrueba,
} from '@gastromanager/print';

export interface AgentPrinterConfig {
  id: number;
  nombre: string;
  tipo: 'cocina' | 'barra' | 'caja' | string;
  conexion: 'red' | 'usb' | 'simulador' | string;
  ipAddress: string | null;
  puerto: number;
  usbDispositivo: string | null;
  anchoMm: number;
  activa: boolean;
}

export interface AgentPrintJobPayload {
  id: string;
  tenantId: string;
  impresoraId: number;
  tipo: 'COMANDA' | 'TICKET' | 'CORTE' | 'PRUEBA' | string;
  referencia: string;
  esReimpresion: boolean;
  payload: Record<string, unknown>;
  impresora?: AgentPrinterConfig;
}

export type LocalJobStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'DEAD_LETTER';

export interface PersistedQueueEntry {
  job: AgentPrintJobPayload;
  idempotencyKey: string;
  status: LocalJobStatus;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: number;
  lastError: string | null;
  ackedToCloud: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedAgentState {
  agentId: string | null;
  tenantId: string | null;
  nombre: string | null;
  credential: string | null;
  revoked: boolean;
  printers: AgentPrinterConfig[];
  jobs: PersistedQueueEntry[];
}

export function buildIdempotencyKey(job: {
  tenantId: string;
  tipo: string;
  referencia: string;
  impresoraId: number;
}): string {
  return `${job.tenantId}|${job.tipo}|${job.referencia}|${job.impresoraId}`;
}

export function computeBackoffMs(attempt: number, baseMs = 250, maxMs = 15000): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt - 1)));
  return Math.round(exp);
}

/**
 * Cola local persistente en disco con escritura atómica (write-temp + rename).
 * Sobrevive a reinicios abruptos de la PC de caja o del servicio de Windows.
 */
export class LocalQueueStore {
  private state: PersistedAgentState;

  constructor(private readonly filePath: string) {
    this.state = this.loadFromDisk();
  }

  private createEmptyState(): PersistedAgentState {
    return {
      agentId: null,
      tenantId: null,
      nombre: null,
      credential: null,
      revoked: false,
      printers: [],
      jobs: [],
    };
  }

  private loadFromDisk(): PersistedAgentState {
    try {
      if (!fs.existsSync(this.filePath)) {
        return this.createEmptyState();
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedAgentState>;
      return {
        agentId: typeof parsed.agentId === 'string' ? parsed.agentId : null,
        tenantId: typeof parsed.tenantId === 'string' ? parsed.tenantId : null,
        nombre: typeof parsed.nombre === 'string' ? parsed.nombre : null,
        credential: typeof parsed.credential === 'string' ? parsed.credential : null,
        revoked: Boolean(parsed.revoked),
        printers: Array.isArray(parsed.printers) ? parsed.printers : [],
        jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      };
    } catch {
      return this.createEmptyState();
    }
  }

  saveToDisk(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getState(): Readonly<PersistedAgentState> {
    return this.state;
  }

  setPairingCredentials(data: {
    agentId: string;
    tenantId: string;
    nombre: string;
    credential: string;
    printers?: AgentPrinterConfig[];
  }): void {
    this.state.agentId = data.agentId;
    this.state.tenantId = data.tenantId;
    this.state.nombre = data.nombre;
    this.state.credential = data.credential;
    this.state.revoked = false;
    if (data.printers) {
      this.state.printers = data.printers;
    }
    this.saveToDisk();
  }

  markCredentialRevoked(): void {
    this.state.revoked = true;
    this.saveToDisk();
  }

  updatePrinters(printers: AgentPrinterConfig[]): void {
    this.state.printers = printers;
    this.saveToDisk();
  }

  /**
   * Al arrancar el agente después de un corte de energía o reinicio a mitad de trabajo,
   * cualquier trabajo que haya quedado en IN_PROGRESS se regresa a PENDING para completarse.
   */
  recoverInterruptedJobsOnBoot(): number {
    let recovered = 0;
    const now = new Date().toISOString();
    for (const entry of this.state.jobs) {
      if (entry.status === 'IN_PROGRESS') {
        entry.status = 'PENDING';
        entry.nextRetryAt = 0;
        entry.updatedAt = now;
        recovered++;
      }
    }
    if (recovered > 0) {
      this.saveToDisk();
    }
    return recovered;
  }

  /**
   * Encola un trabajo garantizando idempotencia tanto por job.id como por
   * (tenantId, tipo, referencia, impresoraId). Si ya existe, no lo duplica.
   */
  enqueue(job: AgentPrintJobPayload, maxAttempts = 4): { added: boolean; entry: PersistedQueueEntry } {
    const idempotencyKey = buildIdempotencyKey(job);
    const existing = this.state.jobs.find(
      (e) => e.job.id === job.id || e.idempotencyKey === idempotencyKey,
    );
    if (existing) {
      return { added: false, entry: existing };
    }

    const now = new Date().toISOString();
    const entry: PersistedQueueEntry = {
      job,
      idempotencyKey,
      status: 'PENDING',
      attempts: 0,
      maxAttempts,
      nextRetryAt: 0,
      lastError: null,
      ackedToCloud: false,
      createdAt: now,
      updatedAt: now,
    };

    this.state.jobs.push(entry);
    this.saveToDisk();
    return { added: true, entry };
  }

  getRunnableJobs(nowMs = Date.now()): PersistedQueueEntry[] {
    return this.state.jobs.filter(
      (e) => e.status === 'PENDING' && e.nextRetryAt <= nowMs,
    );
  }

  markInProgress(jobId: string): PersistedQueueEntry | null {
    const entry = this.state.jobs.find((e) => e.job.id === jobId);
    if (!entry) return null;
    entry.status = 'IN_PROGRESS';
    entry.attempts += 1;
    entry.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return entry;
  }

  markCompleted(jobId: string, ackedToCloud: boolean): PersistedQueueEntry | null {
    const entry = this.state.jobs.find((e) => e.job.id === jobId);
    if (!entry) return null;
    entry.status = 'COMPLETED';
    entry.lastError = null;
    entry.ackedToCloud = ackedToCloud;
    entry.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return entry;
  }

  markFailedAttempt(
    jobId: string,
    errorMsg: string,
    baseBackoffMs = 250,
  ): PersistedQueueEntry | null {
    const entry = this.state.jobs.find((e) => e.job.id === jobId);
    if (!entry) return null;

    entry.lastError = errorMsg;
    entry.updatedAt = new Date().toISOString();

    if (entry.attempts >= entry.maxAttempts) {
      entry.status = 'DEAD_LETTER';
      entry.nextRetryAt = 0;
    } else {
      entry.status = 'PENDING';
      entry.nextRetryAt = Date.now() + computeBackoffMs(entry.attempts, baseBackoffMs);
    }

    this.saveToDisk();
    return entry;
  }

  markAckedToCloud(jobId: string): void {
    const entry = this.state.jobs.find((e) => e.job.id === jobId);
    if (entry) {
      entry.ackedToCloud = true;
      entry.updatedAt = new Date().toISOString();
      this.saveToDisk();
    }
  }
}

/**
 * Convierte el payload JSON de un PrintJob en bytes ESC/POS listos para enviar
 * a la impresora térmica usando el paquete compartido @gastromanager/print.
 */
export function renderPrintJobBytes(job: AgentPrintJobPayload): Uint8Array {
  const p = job.payload;
  const rawAncho = typeof p.anchoMm === 'number' ? p.anchoMm : job.impresora?.anchoMm ?? 80;
  const anchoMm: AnchoPapelMm = rawAncho === 58 ? 58 : 80;

  if (job.tipo === 'COMANDA') {
    const itemsRaw = Array.isArray(p.items) ? p.items : [];
    const input: ComandaTemplateData = {
      restaurante: typeof p.restaurante === 'string' ? p.restaurante : 'GastroManager MX',
      estacion: typeof p.estacion === 'string' ? p.estacion : 'Cocina',
      folio: typeof p.folio === 'string' ? p.folio : 'SIN-FOLIO',
      mesa: typeof p.mesa === 'string' ? p.mesa : 'Para llevar',
      mesero: typeof p.mesero === 'string' ? p.mesero : 'Mesero',
      ronda: typeof p.ronda === 'number' ? p.ronda : 1,
      fechaHora: typeof p.fechaHora === 'string' ? p.fechaHora : new Date().toISOString(),
      anchoMm,
      esReimpresion: Boolean(p.esReimpresion ?? job.esReimpresion),
      items: itemsRaw.map((rawItem) => {
        const obj =
          rawItem && typeof rawItem === 'object'
            ? (rawItem as Record<string, unknown>)
            : {};
        return {
          cantidad: typeof obj.cantidad === 'number' ? obj.cantidad : 1,
          nombre: typeof obj.nombre === 'string' ? obj.nombre : 'Producto',
          notas: typeof obj.notas === 'string' ? obj.notas : null,
          modificadores: Array.isArray(obj.modificadores)
            ? obj.modificadores.filter((m): m is string => typeof m === 'string')
            : [],
        };
      }),
    };
    return renderComandaCocina(input).bytes;
  }

  if (job.tipo === 'TICKET') {
    const itemsRaw = Array.isArray(p.items) ? p.items : [];
    const pagosRaw = Array.isArray(p.pagos) ? p.pagos : [];
    const pagosList = pagosRaw.map((rawPago) => {
      const obj =
        rawPago && typeof rawPago === 'object'
          ? (rawPago as Record<string, unknown>)
          : {};
      return {
        metodoPago: typeof obj.metodoPago === 'string' ? obj.metodoPago : 'efectivo',
        monto: typeof obj.monto === 'string' ? obj.monto : '0.00',
      };
    });
    const esReimpresion = Boolean(p.esReimpresion ?? job.esReimpresion);
    const tieneEfectivo = pagosList.some(
      (pg) => pg.metodoPago.toLowerCase() === 'efectivo',
    );

    const input: TicketTemplateData = {
      restaurante: typeof p.restaurante === 'string' ? p.restaurante : 'GastroManager MX',
      folio: typeof p.folio === 'string' ? p.folio : 'SIN-FOLIO',
      esFolioProvisional: Boolean(p.esFolioProvisional),
      mesa: typeof p.mesa === 'string' ? p.mesa : 'Para llevar',
      mesero: typeof p.mesero === 'string' ? p.mesero : 'Cajero',
      fechaHora: typeof p.fechaHora === 'string' ? p.fechaHora : new Date().toISOString(),
      anchoMm,
      esReimpresion,
      subtotal: typeof p.subtotal === 'string' ? p.subtotal : '0.00',
      descuento: typeof p.descuento === 'string' ? p.descuento : '0.00',
      impuestos: typeof p.impuestos === 'string' ? p.impuestos : '0.00',
      propina: typeof p.propina === 'string' ? p.propina : '0.00',
      total: typeof p.total === 'string' ? p.total : '0.00',
      qrFacturacionUrl:
        typeof p.qrFacturacionUrl === 'string' ? p.qrFacturacionUrl : undefined,
      abrirCajon: tieneEfectivo && !esReimpresion,
      items: itemsRaw.map((rawItem) => {
        const obj =
          rawItem && typeof rawItem === 'object'
            ? (rawItem as Record<string, unknown>)
            : {};
        const modsRaw = Array.isArray(obj.modificadores) ? obj.modificadores : [];
        const cantidad = typeof obj.cantidad === 'number' ? obj.cantidad : 1;
        const precioUnitario =
          typeof obj.precioUnitario === 'string' ? obj.precioUnitario : '0.00';
        const importe =
          typeof obj.importe === 'string'
            ? obj.importe
            : (Number(precioUnitario) * cantidad).toFixed(2);
        return {
          cantidad,
          nombre: typeof obj.nombre === 'string' ? obj.nombre : 'Producto',
          precioUnitario,
          importe,
          modificadores: modsRaw.map((m) => {
            const mObj =
              m && typeof m === 'object' ? (m as Record<string, unknown>) : {};
            return {
              nombre: typeof mObj.nombre === 'string' ? mObj.nombre : '',
              precioExtra:
                typeof mObj.precioExtra === 'string' ? mObj.precioExtra : '0.00',
            };
          }),
        };
      }),
      pagos: pagosList,
    };
    return renderTicketCuenta(input).bytes;
  }

  if (job.tipo === 'CORTE') {
    const desgloseRaw =
      p.desgloseZ && typeof p.desgloseZ === 'object'
        ? (p.desgloseZ as Record<string, unknown>)
        : {};
    const strField = (val: unknown, fallback = '0.00'): string =>
      typeof val === 'string'
        ? val
        : typeof val === 'number'
          ? val.toFixed(2)
          : fallback;

    const input: CorteZTemplateData = {
      restaurante: typeof p.restaurante === 'string' ? p.restaurante : 'GastroManager MX',
      turnoId: typeof p.turnoId === 'number' ? p.turnoId : 1,
      responsable: typeof p.responsable === 'string' ? p.responsable : 'Cajero',
      fechaApertura:
        typeof p.fechaApertura === 'string' ? p.fechaApertura : new Date().toISOString(),
      fechaCierre:
        typeof p.fechaCierre === 'string' ? p.fechaCierre : new Date().toISOString(),
      anchoMm,
      esReimpresion: Boolean(p.esReimpresion ?? job.esReimpresion),
      apertura: strField(desgloseRaw.fondoInicial ?? desgloseRaw.apertura),
      ventasEfectivo: strField(desgloseRaw.ventasEfectivo),
      ventasOtros: strField(desgloseRaw.ventasTarjeta ?? desgloseRaw.ventasOtros),
      ingresos: strField(desgloseRaw.entradasCaja ?? desgloseRaw.ingresos),
      retiros: strField(desgloseRaw.salidasCaja ?? desgloseRaw.retiros),
      esperado: strField(desgloseRaw.efectivoEsperado ?? desgloseRaw.esperado),
      fisico: strField(desgloseRaw.efectivoContado ?? desgloseRaw.fisico),
      diferencia: strField(desgloseRaw.diferencia),
    };
    return renderCorteZ(input).bytes;
  }

  const pruebaInput: PruebaTemplateData = {
    restaurante: typeof p.restaurante === 'string' ? p.restaurante : 'GastroManager MX',
    impresoraNombre:
      typeof p.impresoraNombre === 'string'
        ? p.impresoraNombre
        : job.impresora?.nombre ?? 'Impresora Térmica',
    tipo: typeof p.tipo === 'string' ? p.tipo : job.impresora?.tipo ?? 'cocina',
    conexion:
      typeof p.conexion === 'string' ? p.conexion : job.impresora?.conexion ?? 'red',
    ipAddress:
      typeof p.ipAddress === 'string'
        ? p.ipAddress
        : job.impresora?.ipAddress ?? '127.0.0.1',
    puerto:
      typeof p.puerto === 'number' ? p.puerto : job.impresora?.puerto ?? 9100,
    anchoMm,
    fechaHora: typeof p.fechaHora === 'string' ? p.fechaHora : new Date().toISOString(),
  };
  return renderPaginaPrueba(pruebaInput).bytes;
}

/**
 * Envío físico de bytes ESC/POS por socket TCP raw (puerto 9100).
 */
export function sendBytesOverTcp(
  host: string,
  port: number,
  payload: Uint8Array,
  timeoutMs = 3000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;
    let writeCompleted = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(err);
    };

    socket.setTimeout(timeoutMs);
    socket.once('timeout', () => fail(new Error(`TCP timeout (${host}:${port})`)));
    socket.once('error', (err) => fail(err));
    socket.once('close', (hadError) => {
      if (settled) return;
      settled = true;
      if (hadError || !writeCompleted) {
        reject(new Error(`TCP connection closed prematurely (${host}:${port})`));
      } else {
        resolve();
      }
    });

    socket.connect(port, host, () => {
      socket.write(Buffer.from(payload), (err) => {
        if (err) {
          fail(err);
          return;
        }
        writeCompleted = true;
        socket.end();
      });
    });
  });
}

/**
 * Envío físico de bytes ESC/POS a impresora USB en Windows.
 * En Windows, una impresora térmica USB compartida localmente en el spooler
 * acepta flujos raw en `\\localhost\<NombreCompartido>` (o ruta de dispositivo/archivo spool).
 */
export async function sendBytesOverWindowsUsb(
  usbDeviceOrShare: string,
  payload: Uint8Array,
): Promise<void> {
  const trimmed = usbDeviceOrShare.trim();
  if (!trimmed) {
    throw new Error('Dispositivo USB no configurado');
  }
  const targetPath =
    trimmed.startsWith('\\\\') || path.isAbsolute(trimmed)
      ? trimmed
      : `\\\\localhost\\${trimmed}`;

  await fs.promises.writeFile(targetPath, Buffer.from(payload));
}

export function checkTcpReachability(
  host: string,
  port: number,
  timeoutMs = 1500,
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host, () => finish(true));
  });
}

export interface CloudApiClient {
  redeemPairingCode(input: {
    codigo: string;
    hostname: string;
    version: string;
    ipLocal: string;
    puertoLan: number;
  }): Promise<{
    agentId: string;
    tenantId: string;
    nombre: string;
    credencial: string;
    impresoras: AgentPrinterConfig[];
  }>;

  fetchPendingWork(credential: string): Promise<{
    agentId: string;
    tenantId: string;
    jobs: AgentPrintJobPayload[];
    impresoras: AgentPrinterConfig[];
  }>;

  ackJob(
    credential: string,
    jobId: string,
    body: { estado: 'OK' | 'ERROR'; error?: string; intentos?: number },
  ): Promise<void>;

  sendHeartbeat(
    credential: string,
    body: {
      hostname?: string;
      version?: string;
      ipLocal?: string;
      puertoLan?: number;
      impresoras?: Array<{
        impresoraId: number;
        estadoConexion: 'ONLINE' | 'OFFLINE' | 'ERROR';
      }>;
    },
  ): Promise<void>;
}

export class CloudUnauthorizedError extends Error {
  constructor(message = 'CREDENCIAL_AGENTE_INVALIDA_O_REVOCADA') {
    super(message);
    this.name = 'CloudUnauthorizedError';
  }
}

export class HttpCloudApiClient implements CloudApiClient {
  constructor(private readonly baseUrl: string) {}

  private async requestJson<T>(
    method: string,
    endpointPath: string,
    options?: { credential?: string; body?: unknown },
  ): Promise<T> {
    const url = `${this.baseUrl.replace(/\/$/, '')}${endpointPath}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options?.credential) {
      headers['X-Print-Agent-Token'] = options.credential;
    }

    const res = await fetch(url, {
      method,
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    if (res.status === 401 || res.status === 403) {
      throw new CloudUnauthorizedError(`HTTP ${res.status}`);
    }

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Cloud API error (${res.status}): ${text}`);
    }

    return (await res.json()) as T;
  }

  redeemPairingCode(input: {
    codigo: string;
    hostname: string;
    version: string;
    ipLocal: string;
    puertoLan: number;
  }) {
    return this.requestJson<{
      agentId: string;
      tenantId: string;
      nombre: string;
      credencial: string;
      impresoras: AgentPrinterConfig[];
    }>('POST', '/impresion/agente/canjear', { body: input });
  }

  fetchPendingWork(credential: string) {
    return this.requestJson<{
      agentId: string;
      tenantId: string;
      jobs: AgentPrintJobPayload[];
      impresoras: AgentPrinterConfig[];
    }>('GET', '/impresion/agente/trabajo-pendiente', { credential });
  }

  async ackJob(
    credential: string,
    jobId: string,
    body: { estado: 'OK' | 'ERROR'; error?: string; intentos?: number },
  ): Promise<void> {
    await this.requestJson('POST', `/impresion/agente/jobs/${jobId}/ack`, {
      credential,
      body,
    });
  }

  async sendHeartbeat(
    credential: string,
    body: {
      hostname?: string;
      version?: string;
      ipLocal?: string;
      puertoLan?: number;
      impresoras?: Array<{
        impresoraId: number;
        estadoConexion: 'ONLINE' | 'OFFLINE' | 'ERROR';
      }>;
    },
  ): Promise<void> {
    await this.requestJson('POST', '/impresion/agente/heartbeat', {
      credential,
      body,
    });
  }
}

export interface PrintAgentRuntimeOptions {
  store: LocalQueueStore;
  cloudClient: CloudApiClient;
  tcpTimeoutMs?: number;
  baseBackoffMs?: number;
  maxAttempts?: number;
  usbSender?: (usbDevice: string, payload: Uint8Array) => Promise<void>;
}

/**
 * Motor principal del Agente Local de Impresión (servicio Windows + receptor LAN).
 */
export class PrintAgentRuntime {
  private readonly tcpTimeoutMs: number;
  private readonly baseBackoffMs: number;
  private readonly maxAttempts: number;
  private readonly usbSender: (usbDevice: string, payload: Uint8Array) => Promise<void>;
  private lanServer: http.Server | null = null;

  constructor(private readonly options: PrintAgentRuntimeOptions) {
    this.tcpTimeoutMs = options.tcpTimeoutMs ?? 2500;
    this.baseBackoffMs = options.baseBackoffMs ?? 200;
    this.maxAttempts = options.maxAttempts ?? 4;
    this.usbSender = options.usbSender ?? sendBytesOverWindowsUsb;

    // Al iniciar el runtime, recuperamos trabajos que quedaron IN_PROGRESS antes de un reinicio
    this.options.store.recoverInterruptedJobsOnBoot();
  }

  getState(): Readonly<PersistedAgentState> {
    return this.options.store.getState();
  }

  async pairWithCode(
    codigo: string,
    metadata?: { hostname?: string; version?: string; ipLocal?: string; puertoLan?: number },
  ): Promise<void> {
    const response = await this.options.cloudClient.redeemPairingCode({
      codigo,
      hostname: metadata?.hostname ?? os.hostname(),
      version: metadata?.version ?? '0.1.0',
      ipLocal: metadata?.ipLocal ?? '127.0.0.1',
      puertoLan: metadata?.puertoLan ?? 9101,
    });

    this.options.store.setPairingCredentials({
      agentId: response.agentId,
      tenantId: response.tenantId,
      nombre: response.nombre,
      credential: response.credencial,
      printers: response.impresoras,
    });
  }

  private resolvePrinterForJob(job: AgentPrintJobPayload): AgentPrinterConfig {
    if (job.impresora) {
      return job.impresora;
    }
    const found = this.options.store
      .getState()
      .printers.find((p) => p.id === job.impresoraId);
    if (!found) {
      throw new Error(`Impresora ID ${job.impresoraId} no encontrada en configuración local`);
    }
    return found;
  }

  private async dispatchToPhysicalPrinter(
    printer: AgentPrinterConfig,
    bytes: Uint8Array,
  ): Promise<void> {
    if (printer.conexion === 'usb') {
      if (!printer.usbDispositivo) {
        throw new Error(`Impresora USB "${printer.nombre}" sin usbDispositivo configurado`);
      }
      await this.usbSender(printer.usbDispositivo, bytes);
      return;
    }

    const host = printer.ipAddress || '127.0.0.1';
    const port = printer.puerto || 9100;
    await sendBytesOverTcp(host, port, bytes, this.tcpTimeoutMs);
  }

  /**
   * Sincroniza con la nube: descarga trabajos pendientes y procesa la cola local.
   * Si la credencial fue revocada (401/403), marca el estado como `revoked = true`.
   */
  async syncFromCloudAndProcess(): Promise<{
    fetched: number;
    processed: number;
    revoked: boolean;
  }> {
    const state = this.options.store.getState();
    if (!state.credential || state.revoked) {
      return { fetched: 0, processed: 0, revoked: state.revoked };
    }

    let fetchedCount = 0;
    try {
      const work = await this.options.cloudClient.fetchPendingWork(state.credential);
      if (Array.isArray(work.impresoras) && work.impresoras.length > 0) {
        this.options.store.updatePrinters(work.impresoras);
      }
      for (const job of work.jobs) {
        const { added } = this.options.store.enqueue(job, this.maxAttempts);
        if (added) {
          fetchedCount++;
        }
      }
    } catch (err) {
      if (err instanceof CloudUnauthorizedError) {
        this.options.store.markCredentialRevoked();
        return { fetched: 0, processed: 0, revoked: true };
      }
      // Si la nube está caída (sin internet), igual procesamos lo que esté en la cola local
    }

    const processed = await this.processLocalQueue();
    return {
      fetched: fetchedCount,
      processed,
      revoked: this.options.store.getState().revoked,
    };
  }

  /**
   * Procesa los trabajos ejecutables de la cola local, aplicando reintentos con backoff
   * y moviendo a DEAD_LETTER cuando se agotan los intentos.
   */
  async processLocalQueue(nowMs = Date.now()): Promise<number> {
    const state = this.options.store.getState();
    if (state.revoked) {
      return 0;
    }

    const runnable = this.options.store.getRunnableJobs(nowMs);
    let processedCount = 0;

    for (const entry of runnable) {
      const inProg = this.options.store.markInProgress(entry.job.id);
      if (!inProg) continue;

      try {
        const printer = this.resolvePrinterForJob(inProg.job);
        const bytes = renderPrintJobBytes(inProg.job);
        await this.dispatchToPhysicalPrinter(printer, bytes);

        this.options.store.markCompleted(inProg.job.id, false);
        processedCount++;

        if (state.credential) {
          try {
            await this.options.cloudClient.ackJob(state.credential, inProg.job.id, {
              estado: 'OK',
              intentos: inProg.attempts,
            });
            this.options.store.markAckedToCloud(inProg.job.id);
          } catch (ackErr) {
            if (ackErr instanceof CloudUnauthorizedError) {
              this.options.store.markCredentialRevoked();
              break;
            }
          }
        }
      } catch (printErr) {
        const message =
          printErr instanceof Error ? printErr.message : 'Error desconocido de impresión';
        const updated = this.options.store.markFailedAttempt(
          inProg.job.id,
          message,
          this.baseBackoffMs,
        );

        if (updated && updated.status === 'DEAD_LETTER' && state.credential) {
          try {
            await this.options.cloudClient.ackJob(state.credential, inProg.job.id, {
              estado: 'ERROR',
              error: `DEAD_LETTER tras ${updated.attempts} intentos: ${message}`,
              intentos: updated.attempts,
            });
            this.options.store.markAckedToCloud(inProg.job.id);
          } catch (ackErr) {
            if (ackErr instanceof CloudUnauthorizedError) {
              this.options.store.markCredentialRevoked();
              break;
            }
          }
        }
      }
    }

    return processedCount;
  }

  /**
   * Verifica la conectividad real de cada impresora configurada y reporta el heartbeat a la nube.
   */
  async probePrintersAndSendHeartbeat(): Promise<
    Array<{ impresoraId: number; estadoConexion: 'ONLINE' | 'OFFLINE' | 'ERROR' }>
  > {
    const state = this.options.store.getState();
    const statuses: Array<{
      impresoraId: number;
      estadoConexion: 'ONLINE' | 'OFFLINE' | 'ERROR';
    }> = [];

    for (const printer of state.printers) {
      if (printer.conexion === 'usb') {
        const ok = Boolean(printer.usbDispositivo && printer.usbDispositivo.trim().length > 0);
        statuses.push({
          impresoraId: printer.id,
          estadoConexion: ok ? 'ONLINE' : 'ERROR',
        });
      } else {
        const host = printer.ipAddress || '127.0.0.1';
        const port = printer.puerto || 9100;
        const reachable = await checkTcpReachability(host, port, 1200);
        statuses.push({
          impresoraId: printer.id,
          estadoConexion: reachable ? 'ONLINE' : 'OFFLINE',
        });
      }
    }

    if (state.credential && !state.revoked) {
      try {
        await this.options.cloudClient.sendHeartbeat(state.credential, {
          hostname: os.hostname(),
          version: '0.1.0',
          impresoras: statuses,
        });
      } catch (err) {
        if (err instanceof CloudUnauthorizedError) {
          this.options.store.markCredentialRevoked();
        }
      }
    }

    return statuses;
  }

  /**
   * Inicia el servidor HTTP LAN del agente local (para la PC de caja o tablets en LAN).
   * Exige la credencial del agente en `X-Print-Agent-Token` o `Authorization: Bearer`
   * y valida que `job.tenantId` coincida estrictamente con el tenant emparejado.
   */
  startLanServer(port = 0, host = '127.0.0.1'): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Print-Agent-Token',
        );
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const state = this.options.store.getState();
        const headerToken =
          (typeof req.headers['x-print-agent-token'] === 'string'
            ? req.headers['x-print-agent-token']
            : undefined) ??
          (typeof req.headers.authorization === 'string' &&
          req.headers.authorization.startsWith('Bearer ')
            ? req.headers.authorization.slice(7)
            : undefined);

        if (
          !state.credential ||
          state.revoked ||
          !headerToken ||
          headerToken.trim() !== state.credential
        ) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              code: 'CREDENCIAL_AGENTE_INVALIDA_O_REVOCADA',
              message: 'Credencial de agente ausente, inválida o revocada.',
            }),
          );
          return;
        }

        if (req.method === 'GET' && req.url === '/lan/status') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              agentId: state.agentId,
              tenantId: state.tenantId,
              revoked: state.revoked,
              queuedJobs: state.jobs.length,
            }),
          );
          return;
        }

        if (req.method === 'POST' && req.url === '/lan/print-jobs') {
          const chunks: Buffer[] = [];
          req.on('data', (chunk: Buffer) => chunks.push(chunk));
          req.on('end', async () => {
            try {
              const rawBody = Buffer.concat(chunks).toString('utf8');
              const parsed = JSON.parse(rawBody) as Partial<AgentPrintJobPayload>;

              if (!parsed.tenantId || parsed.tenantId !== state.tenantId) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(
                  JSON.stringify({
                    code: 'TENANT_NO_COINCIDE',
                    message:
                      'El agente local solo acepta trabajos del restaurante emparejado.',
                  }),
                );
                return;
              }

              if (
                !parsed.id ||
                typeof parsed.impresoraId !== 'number' ||
                !parsed.tipo ||
                !parsed.referencia ||
                !parsed.payload
              ) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ code: 'JOB_INVALIDO' }));
                return;
              }

              const jobPayload: AgentPrintJobPayload = {
                id: parsed.id,
                tenantId: parsed.tenantId,
                impresoraId: parsed.impresoraId,
                tipo: parsed.tipo,
                referencia: parsed.referencia,
                esReimpresion: Boolean(parsed.esReimpresion),
                payload: parsed.payload,
                impresora: parsed.impresora,
              };

              const { added, entry } = this.options.store.enqueue(
                jobPayload,
                this.maxAttempts,
              );
              await this.processLocalQueue();

              res.writeHead(added ? 201 : 200, { 'Content-Type': 'application/json' });
              res.end(
                JSON.stringify({
                  added,
                  jobId: entry.job.id,
                  status: entry.status,
                }),
              );
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(
                JSON.stringify({
                  code: 'ERROR_INTERNO_AGENTE',
                  message: err instanceof Error ? err.message : 'Error',
                }),
              );
            }
          });
          return;
        }

        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: 'RUTA_NO_ENCONTRADA' }));
      });

      server.once('error', reject);
      server.listen(port, host, () => {
        this.lanServer = server;
        const addr = server.address();
        const assignedPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve(assignedPort);
      });
    });
  }

  stopLanServer(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.lanServer) {
        resolve();
        return;
      }
      this.lanServer.close(() => {
        this.lanServer = null;
        resolve();
      });
    });
  }
}
