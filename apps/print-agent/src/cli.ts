import * as path from 'path';
import {
  LocalQueueStore,
  HttpCloudApiClient,
  PrintAgentRuntime,
} from './index';

async function main() {
  const apiUrl = process.env.GASTROMANAGER_API_URL ?? 'http://localhost:4000/api/v1';
  const statePath =
    process.env.GASTROMANAGER_AGENT_STATE_PATH ??
    path.join(process.cwd(), 'data', 'print-agent-state.json');
  const lanPort = Number(process.env.GASTROMANAGER_AGENT_LAN_PORT ?? '9101');
  const pairingCode = process.env.GASTROMANAGER_PAIRING_CODE;

  const store = new LocalQueueStore(statePath);
  const cloudClient = new HttpCloudApiClient(apiUrl);
  const runtime = new PrintAgentRuntime({ store, cloudClient });

  if (pairingCode && pairingCode.trim().length > 0) {
    await runtime.pairWithCode(pairingCode.trim(), { puertoLan: lanPort });
  }

  await runtime.startLanServer(lanPort, '127.0.0.1');

  const pollIntervalMs = Number(process.env.GASTROMANAGER_POLL_MS ?? '3000');
  const heartbeatIntervalMs = Number(process.env.GASTROMANAGER_HEARTBEAT_MS ?? '15000');

  setInterval(() => {
    void runtime.syncFromCloudAndProcess();
  }, pollIntervalMs);

  setInterval(() => {
    void runtime.probePrintersAndSendHeartbeat();
  }, heartbeatIntervalMs);

  await runtime.syncFromCloudAndProcess();
  await runtime.probePrintersAndSendHeartbeat();
}

if (require.main === module) {
  void main();
}
