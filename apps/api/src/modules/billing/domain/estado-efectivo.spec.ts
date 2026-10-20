import { estadoEfectivo, PLAN_CATALOG } from './estado-efectivo';

describe('estadoEfectivo (función pura de dominio de suscripción)', () => {
  const baseDate = new Date('2026-10-20T12:00:00.000Z');
  const addDays = (d: Date, days: number) =>
    new Date(d.getTime() + days * 24 * 60 * 60 * 1000);

  it('1. Devuelve TRIALING con días restantes exactos mientras el trial de 14 días está vigente', () => {
    const trialEndsAt = addDays(baseDate, 10);
    const res = estadoEfectivo(
      {
        estado: 'TRIALING',
        plan: 'PRO',
        trialEndsAt,
      },
      baseDate,
    );

    expect(res.estadoEfectivo).toBe('TRIALING');
    expect(res.enGracia).toBe(false);
    expect(res.diasRestantesTrial).toBe(10);
    expect(res.diasRestantesGracia).toBe(0);
    expect(res.limites).toEqual(PLAN_CATALOG.PRO.limites);
    expect(res.features.inventario).toBe(true);
  });

  it('2. Un trial recién vencido entra en gracia de 7 días (PAST_DUE con enGracia=true)', () => {
    const trialEndsAt = addDays(baseDate, -2); // venció hace 2 días
    const res = estadoEfectivo(
      {
        estado: 'TRIALING',
        plan: 'PRO',
        trialEndsAt,
      },
      baseDate,
    );

    expect(res.estadoEfectivo).toBe('PAST_DUE');
    expect(res.enGracia).toBe(true);
    expect(res.diasRestantesTrial).toBe(0);
    expect(res.diasRestantesGracia).toBe(5);
  });

  it('3. Un trial vencido hace 7 días o más pasa automáticamente a SUSPENDED sin cron', () => {
    const trialEndsAt = addDays(baseDate, -7); // venció hace 7 días exactos
    const res = estadoEfectivo(
      {
        estado: 'TRIALING',
        plan: 'PRO',
        trialEndsAt,
      },
      baseDate,
    );

    expect(res.estadoEfectivo).toBe('SUSPENDED');
    expect(res.enGracia).toBe(false);
    expect(res.diasRestantesTrial).toBe(0);
    expect(res.diasRestantesGracia).toBe(0);
  });

  it('4. Suscripción ACTIVE dentro de su periodo devuelve ACTIVE y respeta límites de ESENCIAL', () => {
    const currentPeriodEnd = addDays(baseDate, 20);
    const res = estadoEfectivo(
      {
        estado: 'ACTIVE',
        plan: 'ESENCIAL',
        currentPeriodEnd,
      },
      baseDate,
    );

    expect(res.estadoEfectivo).toBe('ACTIVE');
    expect(res.plan).toBe('ESENCIAL');
    expect(res.limites.maxUsuarios).toBe(5);
    expect(res.features.inventario).toBe(false);
    expect(res.features.reportes_avanzados).toBe(false);
  });

  it('5. Suscripción PAST_DUE dentro de graceUntil devuelve PAST_DUE (enGracia=true)', () => {
    const graceUntil = addDays(baseDate, 4);
    const res = estadoEfectivo(
      {
        estado: 'PAST_DUE',
        plan: 'PRO',
        graceUntil,
      },
      baseDate,
    );

    expect(res.estadoEfectivo).toBe('PAST_DUE');
    expect(res.enGracia).toBe(true);
    expect(res.diasRestantesGracia).toBe(4);
  });

  it('6. Suscripción PAST_DUE con graceUntil vencido pasa a SUSPENDED', () => {
    const graceUntil = addDays(baseDate, -1);
    const res = estadoEfectivo(
      {
        estado: 'PAST_DUE',
        plan: 'PRO',
        graceUntil,
      },
      baseDate,
    );

    expect(res.estadoEfectivo).toBe('SUSPENDED');
    expect(res.enGracia).toBe(false);
    expect(res.diasRestantesGracia).toBe(0);
  });

  it('7. Suscripción CANCELED antes de currentPeriodEnd sigue ACTIVE hasta fin de periodo; después es CANCELED', () => {
    const futureEnd = addDays(baseDate, 5);
    const activeRes = estadoEfectivo(
      {
        estado: 'CANCELED',
        plan: 'PRO',
        currentPeriodEnd: futureEnd,
        cancelAtPeriodEnd: true,
      },
      baseDate,
    );
    expect(activeRes.estadoEfectivo).toBe('ACTIVE');
    expect(activeRes.cancelAtPeriodEnd).toBe(true);

    const pastEnd = addDays(baseDate, -1);
    const canceledRes = estadoEfectivo(
      {
        estado: 'CANCELED',
        plan: 'PRO',
        currentPeriodEnd: pastEnd,
      },
      baseDate,
    );
    expect(canceledRes.estadoEfectivo).toBe('CANCELED');
  });
});
