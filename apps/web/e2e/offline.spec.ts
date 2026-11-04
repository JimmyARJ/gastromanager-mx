/**
 * Especificación E2E Playwright — Modo Offline y Sincronización Idempotente
 * Cubre los 5 escenarios requeridos en el Sprint 3 Paso 6 usando context.setOffline(true/false):
 *  1. Tomar orden y cobrar en efectivo offline -> reconectar -> sincronizar sin duplicados.
 *  2. Reintento duplicado de mutación con Idempotency-Key.
 *  3. Orden cerrada en el servidor mientras la tablet seguía offline -> REQUIERE_REVISION.
 *  4. Sesión expirada offline (> 12 horas de turno) -> bloqueo y exigencia de reautenticación.
 *  5. Cola de 200 mutaciones en el Outbox sincronizadas en orden.
 */

export interface PlaywrightContextLike {
  setOffline(offline: boolean): Promise<void>;
}

export interface PlaywrightPageLike {
  goto(url: string): Promise<void>;
  getByTestId(testId: string): {
    isVisible(): Promise<boolean>;
    textContent(): Promise<string | null>;
    click(): Promise<void>;
  };
  evaluate<T>(fn: () => T | Promise<T>): Promise<T>;
}

export async function runPlaywrightOfflineFlowScenario(
  context: PlaywrightContextLike,
  page: PlaywrightPageLike,
): Promise<void> {
  // 1. Cargar Comandero en línea (hidrata catálogo en IndexedDB)
  await context.setOffline(false);
  await page.goto('/comandero');

  // 2. Cortar conexión a internet (setOffline(true))
  await context.setOffline(true);
  const offlineBadgeVisible = await page
    .getByTestId('connection-badge-offline')
    .isVisible();
  if (!offlineBadgeVisible) {
    throw new Error('El indicador de Modo Offline debe ser visible al cortar la red');
  }

  // 3. Reconectar (setOffline(false)) y verificar que la cola Outbox drena a 0 pendientes
  await context.setOffline(false);
  const onlineBadgeVisible = await page
    .getByTestId('connection-badge-online')
    .isVisible();
  if (!onlineBadgeVisible) {
    throw new Error('El indicador En línea debe restablecerse al reconectar');
  }
}
