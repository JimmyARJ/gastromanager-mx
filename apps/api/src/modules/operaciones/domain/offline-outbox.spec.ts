import {
  clearOfflineDatabase,
  enqueueOutboxMutation,
  generateClientUuid,
  generateProvisionalFolio,
  getOfflineSession,
  isOfflineSessionExpired,
  listOutboxMutations,
  OFFLINE_SESSION_TTL_MS,
  saveOfflineSession,
} from '../../../../../../apps/web/src/lib/offline-db';

describe('Modo Offline: Almacenamiento Local, Expiración de Sesión (12 h) y Cola Outbox', () => {
  beforeEach(async () => {
    await clearOfflineDatabase();
  });

  it('1. Limita la sesión offline a la duración de un turno (12 horas) y exige reautenticación después', async () => {
    const t0 = 1_700_000_000_000;
    const saved = await saveOfflineSession(
      {
        id: '1',
        nombreCompleto: 'Pedro Mesero',
        username: 'pedro',
        rol: 'mesero',
        rolId: 3,
      },
      { id: 't-1', nombre: 'Tacos El Patrón', slug: 'tacos-el-patron' },
      t0,
    );

    // Dentro de las 12 horas (ej. 11h 59m) -> sesión válida
    const elevenHours59Min = t0 + OFFLINE_SESSION_TTL_MS - 60_000;
    expect(isOfflineSessionExpired(saved, elevenHours59Min)).toBe(false);

    // Después de 12 horas + 1 segundo -> sesión expirada
    const twelveHours1Sec = t0 + OFFLINE_SESSION_TTL_MS + 1_000;
    expect(isOfflineSessionExpired(saved, twelveHours1Sec)).toBe(true);
  });

  it('2. Borra completamente la base local al cerrar sesión (clearOfflineDatabase)', async () => {
    await saveOfflineSession(
      {
        id: '1',
        nombreCompleto: 'Pedro Mesero',
        username: 'pedro',
        rol: 'mesero',
        rolId: 3,
      },
      null,
    );
    const uuid = generateClientUuid();
    await enqueueOutboxMutation({
      clientOrderUuid: uuid,
      folioProvisional: generateProvisionalFolio(uuid),
      type: 'CREATE_ORDEN',
      payload: {},
    });

    expect(await getOfflineSession()).not.toBeNull();
    expect((await listOutboxMutations()).length).toBe(1);

    await clearOfflineDatabase();

    expect(await getOfflineSession()).toBeNull();
    expect((await listOutboxMutations()).length).toBe(0);
  });

  it('3. Mantiene orden FIFO estricto para 200 mutaciones en cola Outbox', async () => {
    const orderUuid = generateClientUuid();
    const folio = generateProvisionalFolio(orderUuid);

    for (let i = 0; i < 200; i++) {
      await enqueueOutboxMutation({
        idempotencyKey: `idem-seq-${i}`,
        clientOrderUuid: orderUuid,
        folioProvisional: folio,
        type: i === 0 ? 'CREATE_ORDEN' : 'ADD_ITEMS',
        payload: { index: i },
      });
    }

    const mutations = await listOutboxMutations();
    expect(mutations).toHaveLength(200);
    expect(mutations[0].idempotencyKey).toBe('idem-seq-0');
    expect(mutations[199].idempotencyKey).toBe('idem-seq-199');
  });
});
