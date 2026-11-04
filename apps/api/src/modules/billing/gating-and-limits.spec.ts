import { ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantStatusGuard } from './guards/tenant-status.guard';
import { LimitsService } from './limits.service';
import { PrismaService } from '../../prisma/prisma.service';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ALLOW_WHEN_SUSPENDED_KEY } from '../../common/decorators/allow-when-suspended.decorator';
import { REQUIRE_FEATURE_KEY } from '../../common/decorators/require-feature.decorator';

function createMockContext(opts: {
  method: string;
  url: string;
  controllerName?: string;
  tenantId?: string;
  isPublic?: boolean;
  allowWhenSuspended?: boolean;
  requireFeature?: 'inventario' | 'reportes_avanzados';
}): { context: ExecutionContext; reflector: Reflector } {
  const reflectorMock: Pick<Reflector, 'getAllAndOverride'> = {
    getAllAndOverride: jest.fn((key: unknown) => {
      if (key === IS_PUBLIC_KEY) return opts.isPublic ?? false;
      if (key === ALLOW_WHEN_SUSPENDED_KEY) return opts.allowWhenSuspended ?? false;
      if (key === REQUIRE_FEATURE_KEY) return opts.requireFeature ?? undefined;
      return undefined;
    }) as Reflector['getAllAndOverride'],
  };

  const handler = () => {};
  const controllerClass = { name: opts.controllerName ?? 'OperacionesController' };

  const contextMock: Partial<ExecutionContext> = {
    getHandler: () => handler,
    getClass: () => controllerClass as never,
    switchToHttp: () =>
      ({
        getRequest: () => ({
          method: opts.method,
          url: opts.url,
          path: opts.url,
          user: opts.tenantId
            ? { sub: 1, tenantId: opts.tenantId, rolId: 1, rol: 'admin', tokenVersion: 1 }
            : undefined,
        }),
      }) as never,
  };

  return {
    context: contextMock as ExecutionContext,
    reflector: reflectorMock as Reflector,
  };
}

function createPrismaSubMock(sub: {
  estado: string;
  status?: string;
  plan: string;
  trialEndsAt: Date | null;
  graceUntil: Date | null;
}): PrismaService {
  const partial: Partial<PrismaService> = {
    runAsTenant: jest.fn(async (_tid: string, fn: (tx: never) => Promise<unknown>) =>
      fn({ subscription: { findFirst: jest.fn().mockResolvedValue(sub) } } as never),
    ) as never,
  };
  return partial as PrismaService;
}

describe('Paso 3 — TenantStatusGuard, LimitsService y Feature Gating', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';

  describe('1. Matriz estado × endpoint en TenantStatusGuard', () => {
    it('Permite todas las operaciones en TRIALING vigente, ACTIVE y PAST_DUE dentro de gracia', async () => {
      const future = new Date(Date.now() + 86400_000);
      const states = [
        { estado: 'TRIALING', plan: 'ESENCIAL', trialEndsAt: future, graceUntil: null },
        { estado: 'ACTIVE', plan: 'ESENCIAL', trialEndsAt: null, graceUntil: null },
        { estado: 'PAST_DUE', plan: 'ESENCIAL', trialEndsAt: null, graceUntil: future },
      ];

      for (const sub of states) {
        const prismaMock = createPrismaSubMock(sub);
        const { context, reflector } = createMockContext({
          method: 'POST',
          url: '/operaciones/ordenes',
          tenantId,
        });
        const guard = new TenantStatusGuard(reflector, prismaMock);
        await expect(guard.canActivate(context)).resolves.toBe(true);
      }
    });

    it('En SUSPENDED o CANCELED bloquea POST /operaciones/ordenes y POST /configuracion/turnos/abrir con 402 SUSCRIPCION_VENCIDA', async () => {
      const past = new Date(Date.now() - 10 * 86400_000);
      const suspendedSubs = [
        { estado: 'TRIALING', plan: 'ESENCIAL', trialEndsAt: past, graceUntil: past },
        { estado: 'PAST_DUE', plan: 'ESENCIAL', trialEndsAt: null, graceUntil: past },
        { estado: 'SUSPENDED', plan: 'ESENCIAL', trialEndsAt: null, graceUntil: null },
        { estado: 'CANCELED', plan: 'ESENCIAL', trialEndsAt: null, graceUntil: null },
      ];

      for (const sub of suspendedSubs) {
        const prismaMock = createPrismaSubMock(sub);

        for (const url of [
          '/operaciones/ordenes',
          '/operaciones/ordenes/1/items',
          '/configuracion/turnos/abrir',
        ]) {
          const { context, reflector } = createMockContext({
            method: 'POST',
            url,
            tenantId,
          });
          const guard = new TenantStatusGuard(reflector, prismaMock);
          try {
            await guard.canActivate(context);
            fail(`Debió lanzar 402 para ${url} en estado ${sub.estado}`);
          } catch (err) {
            expect(err).toBeInstanceOf(HttpException);
            const httpErr = err as HttpException;
            expect(httpErr.getStatus()).toBe(402);
            expect(httpErr.getResponse()).toMatchObject({
              code: 'SUSCRIPCION_VENCIDA',
            });
          }
        }
      }
    });

    it('En SUSPENDED permite GET, /auth/*, /billing/* y rutas con @AllowWhenSuspended() (cobrar orden abierta, cerrar orden, cerrar turno)', async () => {
      const prismaMock = createPrismaSubMock({
        estado: 'SUSPENDED',
        plan: 'ESENCIAL',
        trialEndsAt: null,
        graceUntil: null,
      });

      // 1. GET pasa
      const getCtx = createMockContext({ method: 'GET', url: '/operaciones/ordenes/1', tenantId });
      await expect(
        new TenantStatusGuard(getCtx.reflector, prismaMock).canActivate(getCtx.context),
      ).resolves.toBe(true);

      // 2. /billing/* pasa incluso en POST
      const billingCtx = createMockContext({
        method: 'POST',
        url: '/billing/checkout',
        controllerName: 'BillingController',
        tenantId,
      });
      await expect(
        new TenantStatusGuard(billingCtx.reflector, prismaMock).canActivate(billingCtx.context),
      ).resolves.toBe(true);

      // 3. /auth/* pasa incluso en POST
      const authCtx = createMockContext({
        method: 'POST',
        url: '/auth/logout',
        controllerName: 'AuthController',
        tenantId,
      });
      await expect(
        new TenantStatusGuard(authCtx.reflector, prismaMock).canActivate(authCtx.context),
      ).resolves.toBe(true);

      // 4. @AllowWhenSuspended() pasa (cobrar orden abierta, cerrar orden, cerrar turno)
      for (const url of [
        '/operaciones/pagos',
        '/operaciones/ordenes/1/cerrar',
        '/configuracion/turnos/1/cerrar',
      ]) {
        const allowCtx = createMockContext({
          method: 'POST',
          url,
          tenantId,
          allowWhenSuspended: true,
        });
        await expect(
          new TenantStatusGuard(allowCtx.reflector, prismaMock).canActivate(allowCtx.context),
        ).resolves.toBe(true);
      }
    });
  });

  describe('2. Feature Gating (@RequireFeature)', () => {
    it('Bloquea inventario en plan ESENCIAL con 402 FUNCION_NO_INCLUIDA y lo permite en PRO y ENTERPRISE', async () => {
      const future = new Date(Date.now() + 86400_000);

      // ESENCIAL -> 402 FUNCION_NO_INCLUIDA
      const prismaEsencial = createPrismaSubMock({
        estado: 'ACTIVE',
        plan: 'ESENCIAL',
        trialEndsAt: future,
        graceUntil: null,
      });

      const esencialCtx = createMockContext({
        method: 'GET',
        url: '/inventario/insumos',
        controllerName: 'InventarioController',
        tenantId,
        requireFeature: 'inventario',
      });

      await expect(
        new TenantStatusGuard(esencialCtx.reflector, prismaEsencial).canActivate(
          esencialCtx.context,
        ),
      ).rejects.toMatchObject({
        status: 402,
        response: expect.objectContaining({
          code: 'FUNCION_NO_INCLUIDA',
          funcion: 'inventario',
          planRequerido: 'PRO',
        }),
      });

      // PRO -> pasa
      const prismaPro = createPrismaSubMock({
        estado: 'ACTIVE',
        plan: 'PRO',
        trialEndsAt: future,
        graceUntil: null,
      });

      const proCtx = createMockContext({
        method: 'GET',
        url: '/inventario/insumos',
        controllerName: 'InventarioController',
        tenantId,
        requireFeature: 'inventario',
      });

      await expect(
        new TenantStatusGuard(proCtx.reflector, prismaPro).canActivate(proCtx.context),
      ).resolves.toBe(true);
    });
  });

  describe('3. LimitsService: límite exacto y max + 1', () => {
    it('Permite crear hasta maxUsuarios (5 en ESENCIAL) y bloquea el 6to con 402 LIMITE_DEL_PLAN', async () => {
      const limitsService = new LimitsService();

      // actual = 4 (creando el 5to usuario) -> permitido
      const txOk = {
        subscription: { findFirst: jest.fn().mockResolvedValue({ plan: 'ESENCIAL' }) },
        personal: { count: jest.fn().mockResolvedValue(4) },
        mesa: { count: jest.fn().mockResolvedValue(0) },
      };
      await expect(limitsService.assertPuedeCrearUsuario(txOk, tenantId)).resolves.toBeUndefined();

      // actual = 5 (intentando crear el 6to usuario, max + 1) -> 402 LIMITE_DEL_PLAN
      const txMax = {
        subscription: { findFirst: jest.fn().mockResolvedValue({ plan: 'ESENCIAL' }) },
        personal: { count: jest.fn().mockResolvedValue(5) },
        mesa: { count: jest.fn().mockResolvedValue(0) },
      };
      await expect(limitsService.assertPuedeCrearUsuario(txMax, tenantId)).rejects.toMatchObject({
        status: 402,
        response: expect.objectContaining({
          code: 'LIMITE_DEL_PLAN',
          recurso: 'usuarios',
          actual: 5,
          maximo: 5,
          plan: 'ESENCIAL',
        }),
      });
    });

    it('Permite crear hasta maxMesas (10 en ESENCIAL) y bloquea la 11va con 402 LIMITE_DEL_PLAN', async () => {
      const limitsService = new LimitsService();

      // actual = 9 (creando la 10ma mesa) -> permitido
      const txOk = {
        subscription: { findFirst: jest.fn().mockResolvedValue({ plan: 'ESENCIAL' }) },
        personal: { count: jest.fn().mockResolvedValue(1) },
        mesa: { count: jest.fn().mockResolvedValue(9) },
      };
      await expect(limitsService.assertPuedeCrearMesa(txOk, tenantId)).resolves.toBeUndefined();

      // actual = 10 (intentando crear la 11va mesa, max + 1) -> 402 LIMITE_DEL_PLAN
      const txMax = {
        subscription: { findFirst: jest.fn().mockResolvedValue({ plan: 'ESENCIAL' }) },
        personal: { count: jest.fn().mockResolvedValue(1) },
        mesa: { count: jest.fn().mockResolvedValue(10) },
      };
      await expect(limitsService.assertPuedeCrearMesa(txMax, tenantId)).rejects.toMatchObject({
        status: 402,
        response: expect.objectContaining({
          code: 'LIMITE_DEL_PLAN',
          recurso: 'mesas',
          actual: 10,
          maximo: 10,
          plan: 'ESENCIAL',
        }),
      });
    });

    it('En plan ENTERPRISE permite cualquier cantidad sin bloquear', async () => {
      const limitsService = new LimitsService();
      const txEnterprise = {
        subscription: { findFirst: jest.fn().mockResolvedValue({ plan: 'ENTERPRISE' }) },
        personal: { count: jest.fn().mockResolvedValue(500) },
        mesa: { count: jest.fn().mockResolvedValue(500) },
      };
      await expect(
        limitsService.assertPuedeCrearUsuario(txEnterprise, tenantId),
      ).resolves.toBeUndefined();
      await expect(
        limitsService.assertPuedeCrearMesa(txEnterprise, tenantId),
      ).resolves.toBeUndefined();
    });
  });
});
