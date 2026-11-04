import { api, ApiError, SyncOfflineMutationInput } from './api';
import {
  getOfflineOrder,
  listOutboxMutations,
  OutboxMutationRecord,
  removeOutboxMutation,
  saveOfflineOrder,
  updateOutboxMutation,
} from './offline-db';

let isSyncRunning = false;

export interface SyncCycleSummary {
  processed: number;
  succeeded: number;
  conflicts: number;
  failedPermanent: number;
  retriedLater: number;
  warnings: string[];
}

export function calculateBackoffDelayMs(attempts: number): number {
  const base = 1000 * 2 ** Math.min(attempts, 5);
  return Math.min(30_000, base);
}

/**
 * Sincroniza la cola Outbox orden por orden (FIFO estricto por clientOrderUuid)
 * con reintentos exponenciales y ruteo de errores 409/422 a la bandeja del gerente.
 */
export async function syncOutboxPendingMutations(
  forceRetryAll = false,
): Promise<SyncCycleSummary> {
  if (isSyncRunning) {
    return {
      processed: 0,
      succeeded: 0,
      conflicts: 0,
      failedPermanent: 0,
      retriedLater: 0,
      warnings: [],
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      processed: 0,
      succeeded: 0,
      conflicts: 0,
      failedPermanent: 0,
      retriedLater: 0,
      warnings: [],
    };
  }

  isSyncRunning = true;
  const summary: SyncCycleSummary = {
    processed: 0,
    succeeded: 0,
    conflicts: 0,
    failedPermanent: 0,
    retriedLater: 0,
    warnings: [],
  };

  try {
    const allMutations = await listOutboxMutations();
    const now = Date.now();

    // Agrupar mutaciones pendientes por orden para garantizar orden causal por cada cuenta
    const byOrder = new Map<string, OutboxMutationRecord[]>();
    for (const mut of allMutations) {
      if (mut.status === 'PENDING' || (forceRetryAll && mut.status === 'FAILED_PERMANENT')) {
        const list = byOrder.get(mut.clientOrderUuid) ?? [];
        list.push(mut);
        byOrder.set(mut.clientOrderUuid, list);
      }
    }

    for (const [, orderMutations] of byOrder.entries()) {
      for (const mut of orderMutations) {
        if (!forceRetryAll && mut.nextRetryAt > now) {
          summary.retriedLater += 1;
          // No ejecutar mutaciones posteriores de la MISMA orden si la previa espera backoff
          break;
        }

        summary.processed += 1;
        await updateOutboxMutation({
          ...mut,
          status: 'SYNCING',
        });

        try {
          const input: SyncOfflineMutationInput = {
            idempotencyKey: mut.idempotencyKey,
            clientOrderUuid: mut.clientOrderUuid,
            folioProvisional: mut.folioProvisional,
            type: mut.type,
            ...(mut.payload as Omit<
              SyncOfflineMutationInput,
              'idempotencyKey' | 'clientOrderUuid' | 'folioProvisional' | 'type'
            >),
          };

          const res = await api.operaciones.syncOffline(input);

          // Actualizar mapeo de folio provisional -> folio oficial del servidor
          const localOrder = await getOfflineOrder(mut.clientOrderUuid);
          if (localOrder) {
            await saveOfflineOrder({
              ...localOrder,
              serverOrderId: res.serverOrderId ?? localOrder.serverOrderId,
              serverFolio: res.serverFolio ?? localOrder.serverFolio,
              estatus:
                res.estatusOrden === 'REQUIERE_REVISION'
                  ? 'REQUIERE_REVISION'
                  : res.estatusOrden === 'cerrada'
                    ? 'cerrada'
                    : localOrder.estatus,
            });
          }

          if (res.estatusMutacion === 'CONFLICTO' || res.estatusMutacion === 'REQUIERE_REVISION') {
            summary.conflicts += 1;
            if (res.advertencia) {
              summary.warnings.push(res.advertencia);
            }
            await updateOutboxMutation({
              ...mut,
              status: 'CONFLICT',
              warningMessage:
                res.advertencia ??
                res.motivoRevision ??
                'Conflicto o revisión requerida al sincronizar.',
              errorMessage: null,
            });
          } else {
            summary.succeeded += 1;
            await removeOutboxMutation(mut.id);
          }
        } catch (err: unknown) {
          const status = err instanceof ApiError ? err.status : null;
          const message =
            err instanceof Error ? err.message : 'Error al sincronizar mutación offline';

          // Errores permanentes (409 / 422 / 400) van a la bandeja de problemas visible para gerente
          if (status === 409 || status === 422 || status === 400) {
            summary.failedPermanent += 1;
            await updateOutboxMutation({
              ...mut,
              status: 'FAILED_PERMANENT',
              httpStatus: status,
              errorMessage: message,
            });
            // Si una mutación de esta orden tiene error permanente, detenemos las siguientes de esta misma orden
            break;
          } else {
            const attempts = mut.attempts + 1;
            const delay = calculateBackoffDelayMs(attempts);
            summary.retriedLater += 1;
            await updateOutboxMutation({
              ...mut,
              status: 'PENDING',
              attempts,
              nextRetryAt: Date.now() + delay,
              httpStatus: status,
              errorMessage: message,
            });
            break;
          }
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('offline:sync-completed', { detail: summary }),
      );
    }

    return summary;
  } finally {
    isSyncRunning = false;
  }
}
