import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as net from 'net';
import { decodeCp858 } from '@gastromanager/print';
import {
  AgentPrinterConfig,
  AgentPrintJobPayload,
  CloudApiClient,
  CloudUnauthorizedError,
  LocalQueueStore,
  PrintAgentRuntime,
} from './index';

class SimulatedTcpPrinter {
  private server: net.Server | null = null;
  public port = 0;
  public receivedPayloads: Buffer[] = [];

  async start(fixedPort = 0): Promise<number> {
    return new Promise((resolve, reject) => {
      const srv = net.createServer((socket) => {
        const chunks: Buffer[] = [];
        socket.on('data', (chunk: Buffer) => chunks.push(chunk));
        socket.on('end', () => {
          if (chunks.length > 0) {
            this.receivedPayloads.push(Buffer.concat(chunks));
          }
          socket.end();
        });
      });
      srv.once('error', reject);
      srv.listen(fixedPort, '127.0.0.1', () => {
        this.server = srv;
        const addr = srv.address();
        this.port = typeof addr === 'object' && addr ? addr.port : fixedPort;
        resolve(this.port);
      });
    });
  }

  async setOnline(online: boolean): Promise<void> {
    if (online && !this.server) {
      await this.start(this.port);
    } else if (!online && this.server) {
      await this.stop();
    }
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.server) {
        resolve();
        return;
      }
      this.server.close(() => {
        this.server = null;
        resolve();
      });
    });
  }
}

describe('PrintAgentRuntime — Resiliencia, Idempotencia y Seguridad (Paso 4)', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111';
  const tenantB = '22222222-2222-4222-8222-222222222222';
  let tmpDir: string;
  let stateFile: string;
  let simPrinter: SimulatedTcpPrinter;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-agent-test-'));
    stateFile = path.join(tmpDir, 'state.json');
    simPrinter = new SimulatedTcpPrinter();
    await simPrinter.start();
  });

  afterEach(async () => {
    await simPrinter.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const buildSamplePrinter = (port: number): AgentPrinterConfig => ({
    id: 10,
    nombre: 'Cocina Caliente',
    tipo: 'cocina',
    conexion: 'red',
    ipAddress: '127.0.0.1',
    puerto: port,
    usbDispositivo: null,
    anchoMm: 80,
    activa: true,
  });

  const buildSampleJob = (
    jobId: string,
    port: number,
    ronda = 1,
    tenantId = tenantA,
  ): AgentPrintJobPayload => ({
    id: jobId,
    tenantId,
    impresoraId: 10,
    tipo: 'COMANDA',
    referencia: `orden:500:ronda:${ronda}`,
    esReimpresion: false,
    impresora: buildSamplePrinter(port),
    payload: {
      restaurante: 'Tacos El Patrón',
      estacion: 'Cocina Caliente',
      folio: 'ORD-000500',
      mesa: 'M-04',
      mesero: 'Pedro Martínez',
      ronda,
      fechaHora: '2026-11-03 17:00',
      anchoMm: 80,
      items: [
        {
          cantidad: 2,
          nombre: 'Piña colada',
          notas: 'Con Jalapeño extra',
          modificadores: ['Cuenta N.º 1'],
        },
      ],
    },
  });

  const createMockCloud = (options?: {
    pendingJobs?: AgentPrintJobPayload[];
    revoked?: boolean;
  }) => {
    const ackedJobs: Array<{
      jobId: string;
      estado: 'OK' | 'ERROR';
      error?: string;
      intentos?: number;
    }> = [];
    let isRevoked = Boolean(options?.revoked);
    const pendingJobs = options?.pendingJobs ?? [];

    const client: CloudApiClient = {
      redeemPairingCode: jest.fn().mockResolvedValue({
        agentId: 'agent-001',
        tenantId: tenantA,
        nombre: 'PC Caja Principal',
        credencial: 'gmpa_secret_cred_tenant_a',
        impresoras: [buildSamplePrinter(simPrinter.port)],
      }),
      fetchPendingWork: jest.fn().mockImplementation(async () => {
        if (isRevoked) {
          throw new CloudUnauthorizedError('CREDENCIAL_REVOCADA');
        }
        return {
          agentId: 'agent-001',
          tenantId: tenantA,
          jobs: pendingJobs,
          impresoras: [buildSamplePrinter(simPrinter.port)],
        };
      }),
      ackJob: jest
        .fn()
        .mockImplementation(
          async (
            _cred: string,
            jobId: string,
            body: { estado: 'OK' | 'ERROR'; error?: string; intentos?: number },
          ) => {
            if (isRevoked) {
              throw new CloudUnauthorizedError('CREDENCIAL_REVOCADA');
            }
            ackedJobs.push({ jobId, ...body });
          },
        ),
      sendHeartbeat: jest.fn().mockImplementation(async () => {
        if (isRevoked) {
          throw new CloudUnauthorizedError('CREDENCIAL_REVOCADA');
        }
      }),
    };

    return {
      client,
      ackedJobs,
      setRevoked: (val: boolean) => {
        isRevoked = val;
      },
    };
  };

  it('1. Caída de red hacia la impresora: reintenta con backoff y al recuperar conexión imprime y hace ACK; si falla todos pasa a DEAD_LETTER', async () => {
    const job1 = buildSampleJob('job-net-1', simPrinter.port, 1);
    const { client, ackedJobs } = createMockCloud({ pendingJobs: [job1] });
    const store = new LocalQueueStore(stateFile);
    const runtime = new PrintAgentRuntime({
      store,
      cloudClient: client,
      tcpTimeoutMs: 400,
      baseBackoffMs: 10,
      maxAttempts: 3,
    });

    await runtime.pairWithCode('GM-ABC123');

    // Simulamos caída de la impresora en el primer intento
    await simPrinter.setOnline(false);
    await runtime.syncFromCloudAndProcess();

    expect(simPrinter.receivedPayloads).toHaveLength(0);
    const afterFirstFail = store.getState().jobs[0];
    expect(afterFirstFail.status).toBe('PENDING');
    expect(afterFirstFail.attempts).toBe(1);

    // La impresora vuelve en línea
    await simPrinter.setOnline(true);
    await runtime.processLocalQueue(Date.now() + 5000);

    expect(simPrinter.receivedPayloads).toHaveLength(1);
    const decodedText = decodeCp858(new Uint8Array(simPrinter.receivedPayloads[0]));
    expect(decodedText).toContain('Piña colada');
    expect(decodedText).toContain('Jalapeño');
    expect(decodedText).toContain('Cuenta N.º 1');
    expect(ackedJobs).toEqual([
      expect.objectContaining({ jobId: 'job-net-1', estado: 'OK', intentos: 2 }),
    ]);

    // Ahora probamos un trabajo hacia una impresora permanentemente caída -> DEAD_LETTER
    const deadJob = buildSampleJob('job-dead-2', 65431, 2);
    store.enqueue(deadJob, 2);
    await runtime.processLocalQueue(Date.now() + 10000);
    await runtime.processLocalQueue(Date.now() + 20000);

    const deadEntry = store.getState().jobs.find((e) => e.job.id === 'job-dead-2');
    expect(deadEntry?.status).toBe('DEAD_LETTER');
    expect(ackedJobs).toContainEqual(
      expect.objectContaining({ jobId: 'job-dead-2', estado: 'ERROR', intentos: 2 }),
    );
  });

  it('2. Reinicio a mitad de trabajo: recupera en el arranque un trabajo en IN_PROGRESS desde disco y completa la impresión', async () => {
    const jobCrash = buildSampleJob('job-crash-1', simPrinter.port, 1);

    // Primera instancia: encola y marca IN_PROGRESS justo antes de que se apague la PC
    const storeBeforeCrash = new LocalQueueStore(stateFile);
    storeBeforeCrash.setPairingCredentials({
      agentId: 'agent-001',
      tenantId: tenantA,
      nombre: 'PC Caja Principal',
      credential: 'gmpa_secret_cred_tenant_a',
      printers: [buildSamplePrinter(simPrinter.port)],
    });
    storeBeforeCrash.enqueue(jobCrash, 3);
    storeBeforeCrash.markInProgress('job-crash-1');
    expect(storeBeforeCrash.getState().jobs[0].status).toBe('IN_PROGRESS');

    // Segunda instancia tras reinicio de Windows: lee el mismo archivo de estado
    const { client, ackedJobs } = createMockCloud({ pendingJobs: [] });
    const storeAfterReboot = new LocalQueueStore(stateFile);
    const runtimeAfterReboot = new PrintAgentRuntime({
      store: storeAfterReboot,
      cloudClient: client,
    });

    // El constructor de PrintAgentRuntime ya recuperó IN_PROGRESS -> PENDING
    expect(storeAfterReboot.getState().jobs[0].status).toBe('PENDING');

    await runtimeAfterReboot.processLocalQueue();
    expect(simPrinter.receivedPayloads).toHaveLength(1);
    expect(storeAfterReboot.getState().jobs[0].status).toBe('COMPLETED');
    expect(ackedJobs).toHaveLength(1);
    expect(ackedJobs[0].estado).toBe('OK');
  });

  it('3. Trabajo duplicado: descarta duplicados por jobId o por clave idempotente (tenant, tipo, referencia, impresora)', async () => {
    const jobOriginal = buildSampleJob('job-dup-1', simPrinter.port, 1);
    const jobSameCompositeDifferentId = buildSampleJob('job-dup-2', simPrinter.port, 1);

    const { client } = createMockCloud({
      pendingJobs: [jobOriginal, jobOriginal, jobSameCompositeDifferentId],
    });
    const store = new LocalQueueStore(stateFile);
    const runtime = new PrintAgentRuntime({ store, cloudClient: client });

    await runtime.pairWithCode('GM-DUP123');
    const firstSync = await runtime.syncFromCloudAndProcess();
    const secondSync = await runtime.syncFromCloudAndProcess();

    expect(firstSync.fetched).toBe(1);
    expect(secondSync.fetched).toBe(0);
    expect(simPrinter.receivedPayloads).toHaveLength(1);
  });

  it('4. Credencial revocada y aislamiento de endpoint LAN por tenant', async () => {
    const { client, setRevoked } = createMockCloud();
    const store = new LocalQueueStore(stateFile);
    const runtime = new PrintAgentRuntime({ store, cloudClient: client });

    await runtime.pairWithCode('GM-LAN123');
    const lanPort = await runtime.startLanServer(0, '127.0.0.1');

    try {
      // 4a. Petición LAN sin credencial -> 401
      const resNoAuth = await fetch(`http://127.0.0.1:${lanPort}/lan/status`);
      expect(resNoAuth.status).toBe(401);

      // 4b. Petición LAN con credencial válida pero de OTRO tenant -> 403
      const jobOtroTenant = buildSampleJob('job-tenant-b', simPrinter.port, 1, tenantB);
      const resWrongTenant = await fetch(`http://127.0.0.1:${lanPort}/lan/print-jobs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Print-Agent-Token': 'gmpa_secret_cred_tenant_a',
        },
        body: JSON.stringify(jobOtroTenant),
      });
      expect(resWrongTenant.status).toBe(403);
      expect(simPrinter.receivedPayloads).toHaveLength(0);

      // 4c. Petición LAN con credencial válida y tenant correcto -> 201 e imprime
      const jobTenantA = buildSampleJob('job-lan-ok', simPrinter.port, 1, tenantA);
      const resOkLan = await fetch(`http://127.0.0.1:${lanPort}/lan/print-jobs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Print-Agent-Token': 'gmpa_secret_cred_tenant_a',
        },
        body: JSON.stringify(jobTenantA),
      });
      expect(resOkLan.status).toBe(201);
      expect(simPrinter.receivedPayloads).toHaveLength(1);

      // 4d. El gerente revoca la credencial en la nube -> sync detecta 401 y bloquea el agente
      setRevoked(true);
      const syncAfterRevoke = await runtime.syncFromCloudAndProcess();
      expect(syncAfterRevoke.revoked).toBe(true);
      expect(store.getState().revoked).toBe(true);

      // Una vez revocado, incluso el endpoint LAN rechaza con 401
      const resAfterRevoke = await fetch(`http://127.0.0.1:${lanPort}/lan/status`, {
        headers: { 'X-Print-Agent-Token': 'gmpa_secret_cred_tenant_a' },
      });
      expect(resAfterRevoke.status).toBe(401);
    } finally {
      await runtime.stopLanServer();
    }
  });
});
