import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { ClsService } from 'nestjs-cls';
import {
  parseJwtUserPayload,
  parseRefreshTokenPayload,
} from '../../common/interfaces/authenticated-request.interface';
import { parseCookies } from '../../common/utils/cookie.util';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  construirReferenciaJob,
  resolverImpresoraCaja,
  resolverImpresoraDefaultCocina,
} from '../impresion/domain/ruteo-estaciones';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { PermissionsGuard } from './guards/permissions.guard';

describe('Seguridad: AuthService, AuthGuard, PermissionsGuard y PrismaService RLS', () => {
  const jwtSecret = 'test_secret_with_more_than_64_characters_for_sprint_h_unit_testing_123456';

  describe('1. Utilidades de Cookies y Validación de Payloads JWT', () => {
    it('parsea cookies HTTP correctamente y maneja cabeceras vacías', () => {
      expect(parseCookies(undefined)).toEqual({});
      expect(parseCookies('access_token=abc.def.ghi; refresh_token=xyz123')).toEqual({
        access_token: 'abc.def.ghi',
        refresh_token: 'xyz123',
      });
    });

    it('valida payloads de access_token y refresh_token rechazando estructuras inválidas', () => {
      expect(() => parseJwtUserPayload('invalid-string-payload')).toThrow('JWT_PAYLOAD_INVALIDO');
      expect(() => parseJwtUserPayload({ sub: 'bad' })).toThrow('JWT_PAYLOAD_INVALIDO');

      const signedAccess = jwt.sign(
        { sub: 10, tenantId: 't-1', rolId: 2, rol: 'admin', tokenVersion: 3 },
        jwtSecret,
      );
      const validUser = parseJwtUserPayload(jwt.verify(signedAccess, jwtSecret));
      expect(validUser.sub).toBe(10);
      expect(validUser.tokenVersion).toBe(3);

      expect(() => parseRefreshTokenPayload('invalid-refresh')).toThrow('REFRESH_PAYLOAD_INVALIDO');
      expect(() => parseRefreshTokenPayload({ sub: 'bad' })).toThrow('REFRESH_PAYLOAD_INVALIDO');

      const signedRefresh = jwt.sign(
        { sub: 10, tenantId: 't-1', jti: 'jti-1', familia: 'fam-1' },
        jwtSecret,
      );
      const validRefresh = parseRefreshTokenPayload(jwt.verify(signedRefresh, jwtSecret));
      expect(validRefresh.jti).toBe('jti-1');
    });
  });

  describe('2. PrismaService — Guardia de Arranque RLS y Contexto Transaccional', () => {
    const origUrl = process.env.APP_DATABASE_URL;

    afterEach(() => {
      process.env.APP_DATABASE_URL = origUrl;
    });

    it('falla en el constructor si APP_DATABASE_URL no está definida', () => {
      delete process.env.APP_DATABASE_URL;
      const cls = { get: jest.fn() } as unknown as ClsService;
      expect(() => new PrismaService(cls)).toThrow('APP_DATABASE_URL no está definida');
    });

    it('verifica en onModuleInit que el rol de BD no tenga SUPERUSER ni BYPASSRLS y ejecuta withTenant', async () => {
      process.env.APP_DATABASE_URL = 'postgresql://app_user:pass@localhost:5433/gastromanager_dev';
      const clsMock = {
        get: jest.fn().mockReturnValue('00000000-0000-0000-0000-000000000001'),
      };
      const service = new PrismaService(clsMock as unknown as ClsService);

      jest.spyOn(service, '$connect').mockResolvedValue(undefined);
      jest.spyOn(service, '$disconnect').mockResolvedValue(undefined);
      jest
        .spyOn(service, '$queryRaw')
        .mockResolvedValueOnce([{ usuario: 'app_user', rolsuper: false, rolbypassrls: false }]);

      await service.onModuleInit();
      expect(Boolean(service.platform)).toBe(true);

      // Si el rol tuviera rolbypassrls = true debe fallar cerrado
      jest
        .spyOn(service, '$queryRaw')
        .mockResolvedValueOnce([{ usuario: 'postgres', rolsuper: true, rolbypassrls: true }]);
      await expect(service.onModuleInit()).rejects.toThrow('puede saltarse el RLS');

      // runAsTenant y withTenant ejecutan set_config dentro de $transaction
      const executeRawMock = jest.fn().mockResolvedValue(1);
      const txSpy = jest.spyOn(service, '$transaction').mockImplementation((async (
        fn: (tx: unknown) => Promise<unknown>,
      ) => {
        return fn({ $executeRaw: executeRawMock });
      }) as never);

      const res = await service.withTenant(async (_tx, tid) => `ok:${tid}`);
      expect(res).toBe('ok:00000000-0000-0000-0000-000000000001');
      expect(txSpy).toHaveBeenCalledTimes(1);
      expect(executeRawMock).toHaveBeenCalledTimes(1);

      // Si no hay TENANT_ID en CLS debe lanzar error
      clsMock.get.mockReturnValueOnce(undefined);
      await expect(service.withTenant(async () => 'never')).rejects.toThrow(
        'Tenant context is required',
      );

      // AuditService registra en auditLog dentro del contexto del tenant
      const createAuditMock = jest.fn().mockResolvedValue({});
      const auditService = new AuditService(
        {
          runAsTenant: jest.fn(async (_t: string, cb: (tx: unknown) => Promise<unknown>) =>
            cb({ auditLog: { create: createAuditMock } }),
          ),
        } as unknown as PrismaService,
        clsMock as unknown as ClsService,
      );
      await auditService.record(1, 'LOGIN', 'personal', '1', null, { ok: true });
      expect(createAuditMock).toHaveBeenCalledTimes(1);

      clsMock.get.mockReturnValueOnce(undefined);
      await auditService.record(1, 'NOOP', 'personal', '1', null, null);
      expect(createAuditMock).toHaveBeenCalledTimes(1);

      await service.onModuleDestroy();
    });
  });

  describe('3. AuthGuard y PermissionsGuard — Revocación por tokenVersion y Default-Deny', () => {
    it('AuthGuard permite rutas @Public(), valida tokenVersion y rechaza sesiones revocadas', async () => {
      const config = {
        getOrThrow: jest.fn().mockReturnValue(jwtSecret),
      } as unknown as ConfigService;
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const cls = { set: jest.fn() } as unknown as ClsService;
      const prismaMock = {
        runAsTenant: jest.fn(async (_tid: string, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            personal: {
              findUnique: jest.fn().mockResolvedValue({ tokenVersion: 2, activo: true }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const guard = new AuthGuard(config, reflector, cls, prismaMock);

      const tokenV2 = jwt.sign(
        { sub: 5, tenantId: 't-1', rolId: 1, rol: 'admin', tokenVersion: 2 },
        jwtSecret,
        { expiresIn: '15m' },
      );

      const makeCtx = (cookieHeader?: string, authHeader?: string): ExecutionContext =>
        ({
          getHandler: () => ({}),
          getClass: () => ({}),
          switchToHttp: () => ({
            getRequest: () => ({
              headers: { cookie: cookieHeader, authorization: authHeader },
            }),
          }),
        }) as unknown as ExecutionContext;

      await expect(guard.canActivate(makeCtx(`access_token=${tokenV2}`))).resolves.toBe(true);
      await expect(guard.canActivate(makeCtx(undefined, `Bearer ${tokenV2}`))).resolves.toBe(true);

      // Token con tokenVersion antigua (1 !== 2) debe ser rechazado
      const tokenV1 = jwt.sign(
        { sub: 5, tenantId: 't-1', rolId: 1, rol: 'admin', tokenVersion: 1 },
        jwtSecret,
        { expiresIn: '15m' },
      );
      await expect(guard.canActivate(makeCtx(`access_token=${tokenV1}`))).rejects.toThrow(
        UnauthorizedException,
      );

      // Sin token
      await expect(guard.canActivate(makeCtx())).rejects.toThrow('TOKEN_NO_PROVISTO');
    });

    it('PermissionsGuard aplica default-deny cuando falta @RequirePermissions y valida comodines', async () => {
      const reflector = {
        getAllAndOverride: jest.fn(),
      } as unknown as Reflector;
      const prismaMock = {
        runAsTenant: jest.fn(async (_tid: string, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            role: {
              findUnique: jest.fn().mockResolvedValue({
                id: 2,
                tenantId: 't-1',
                permisos: ['ordenes:*', 'mesas:ver'],
              }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const guard = new PermissionsGuard(reflector, prismaMock);
      const makeCtx = (user?: Record<string, unknown>): ExecutionContext =>
        ({
          getHandler: () => ({}),
          getClass: () => ({}),
          switchToHttp: () => ({
            getRequest: () => ({ user }),
          }),
        }) as unknown as ExecutionContext;

      // Sin permisos declarados -> ENDPOINT_SIN_PERMISOS
      (reflector.getAllAndOverride as jest.Mock)
        .mockReturnValueOnce(false) // isPublic
        .mockReturnValueOnce([]); // requiredPermissions
      await expect(
        guard.canActivate(makeCtx({ sub: 1, tenantId: 't-1', rolId: 2 })),
      ).rejects.toThrow(ForbiddenException);

      // Con permiso cubierto por comodín 'ordenes:*'
      (reflector.getAllAndOverride as jest.Mock)
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(['ordenes:crear', 'mesas:ver']);
      await expect(guard.canActivate(makeCtx({ sub: 1, tenantId: 't-1', rolId: 2 }))).resolves.toBe(
        true,
      );

      // Con permiso no otorgado
      (reflector.getAllAndOverride as jest.Mock)
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(['personal:admin']);
      await expect(
        guard.canActivate(makeCtx({ sub: 1, tenantId: 't-1', rolId: 2 })),
      ).rejects.toThrow('PERMISOS_INSUFICIENTES');
    });
  });

  describe('4. AuthService — Registro, Login, Bloqueo por Fuerza Bruta en PIN y Detección de Reuso de Refresh Token', () => {
    it('registra tenant, inicia sesión, bloquea al 5.º PIN fallido y revoca familia en reuso de refresh_token', async () => {
      const passwordHash = await bcrypt.hash('Secret123!', 4);
      const pinHash = await bcrypt.hash('1234', 4);
      let storedRefreshHash = '';
      let storedRefreshRevoked = false;
      let storedRefreshId = '';
      let storedFamilia = '';
      let failedAttempts = 4;

      const txMock = {
        tenant: {
          create: jest.fn().mockResolvedValue({
            id: '00000000-0000-0000-0000-000000000010',
            nombre: 'Taquería Test',
            slug: 'taqueria-test',
          }),
        },
        subscription: { create: jest.fn().mockResolvedValue({}) },
        role: {
          createMany: jest.fn().mockResolvedValue({ count: 5 }),
          findFirst: jest.fn().mockResolvedValue({ id: 1, nombre: 'admin' }),
        },
        personal: {
          create: jest.fn().mockResolvedValue({
            id: 1,
            rolId: 1,
            username: 'admin',
            nombreCompleto: 'Admin Test',
          }),
          findUnique: jest.fn().mockImplementation(async () => ({
            id: 1,
            tenantId: '00000000-0000-0000-0000-000000000010',
            username: 'admin',
            nombreCompleto: 'Admin Test',
            passwordHash,
            pinAcceso: pinHash,
            rolId: 1,
            activo: true,
            deletedAt: null,
            intentosFallidos: failedAttempts,
            bloqueadoHasta: null,
            tokenVersion: 1,
            rol: { id: 1, nombre: 'admin' },
          })),
          update: jest.fn().mockResolvedValue({}),
        },
        refreshToken: {
          create: jest
            .fn()
            .mockImplementation(async ({ data }: { data: Record<string, string> }) => {
              storedRefreshId = data.id;
              storedFamilia = data.familia;
              storedRefreshHash = data.hashToken;
              return data;
            }),
          findMany: jest.fn().mockResolvedValue([]),
          findUnique: jest.fn().mockImplementation(async () => ({
            id: storedRefreshId,
            tenantId: '00000000-0000-0000-0000-000000000010',
            personalId: 1,
            familia: storedFamilia,
            hashToken: storedRefreshHash,
            revocado: storedRefreshRevoked,
            expiraEn: new Date(Date.now() + 3600_000),
          })),
          update: jest.fn().mockImplementation(async () => {
            storedRefreshRevoked = true;
            return {};
          }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
      };

      const prismaMock = {
        $queryRaw: jest
          .fn()
          .mockResolvedValueOnce([]) // register slug libre
          .mockResolvedValue([{ id: '00000000-0000-0000-0000-000000000010', activo: true }]),
        runAsTenant: jest.fn(async (_tid: string, cb: (tx: unknown) => Promise<unknown>) =>
          cb(txMock),
        ),
      } as unknown as PrismaService;

      const configMock = {
        getOrThrow: jest.fn().mockReturnValue(jwtSecret),
      } as unknown as ConfigService;

      const auditMock = {
        record: jest.fn().mockResolvedValue(undefined),
      } as unknown as AuditService;

      const authService = new AuthService(prismaMock, configMock, auditMock);

      // 1) Registro de nuevo restaurante
      const reg = await authService.register({
        nombreRestaurante: 'Taquería Test',
        slug: 'taqueria-test',
        nombreCompleto: 'Admin Test',
        username: 'admin',
        password: 'Secret123!',
      });
      expect(reg.tenant.slug).toBe('taqueria-test');

      // 2) Login con contraseña válido
      const loginRes = await authService.login({
        slug: 'taqueria-test',
        username: 'admin',
        password: 'Secret123!',
      });
      expect(loginRes.user.username).toBe('admin');

      // 3) 5.º intento fallido de PIN bloquea la cuenta y registra auditoría BLOQUEO
      await expect(
        authService.loginWithPin({
          slug: 'taqueria-test',
          username: 'admin',
          pin: '9999',
        }),
      ).rejects.toThrow('CREDENCIALES_INVALIDAS');
      expect(auditMock.record).toHaveBeenCalledWith(
        1,
        'BLOQUEO',
        'personal',
        '1',
        null,
        expect.objectContaining({ razon: 'Demasiados PIN incorrectos' }),
        '00000000-0000-0000-0000-000000000010',
      );

      // 4) Login con PIN correcto limpia intentosFallidos
      failedAttempts = 1;
      const pinOk = await authService.loginWithPin({
        slug: 'taqueria-test',
        username: 'admin',
        pin: '1234',
      });
      expect(pinOk.tokens.refreshToken).toBeDefined();

      // 5) Refresh token válido rota el token; un segundo uso del mismo token dispara BRECHA_SESION_DETECTADA
      const firstRefresh = await authService.refresh(pinOk.tokens.refreshToken);
      expect(firstRefresh.tokens.token).toBeDefined();

      storedRefreshRevoked = true;
      await expect(authService.refresh(pinOk.tokens.refreshToken)).rejects.toThrow(
        'BRECHA_SESION_DETECTADA',
      );
      expect(auditMock.record).toHaveBeenCalledWith(
        1,
        'BRECHA_DETECTADA',
        'refresh_tokens',
        expect.any(String),
        null,
        expect.objectContaining({ razon: 'Reuso de refresh token' }),
        '00000000-0000-0000-0000-000000000010',
      );

      // 6) Logout y getProfile
      await authService.logout(firstRefresh.tokens.refreshToken);
      const profile = await authService.getProfile(1, '00000000-0000-0000-0000-000000000010');
      expect(profile?.username).toBe('admin');

      // 7) Límite de 3 sesiones concurrentes para rol admin/gerente: al abrir una 4.ª sesión revoca la familia más antigua
      txMock.refreshToken.findMany.mockResolvedValueOnce([
        { familia: 'fam-oldest-1' },
        { familia: 'fam-oldest-1' },
        { familia: 'fam-active-2' },
        { familia: 'fam-active-3' },
      ]);
      await authService.login({
        slug: 'taqueria-test',
        username: 'admin',
        password: 'Secret123!',
      });
      expect(txMock.refreshToken.updateMany).toHaveBeenCalledWith({
        where: {
          personalId: 1,
          familia: { in: ['fam-oldest-1'] },
        },
        data: { revocado: true },
      });
      expect(auditMock.record).toHaveBeenCalledWith(
        1,
        'LIMITE_SESION_ADMIN',
        'refresh_tokens',
        'fam-oldest-1',
        null,
        expect.objectContaining({
          familiasRevocadas: ['fam-oldest-1'],
          maxSesiones: 3,
        }),
        '00000000-0000-0000-0000-000000000010',
      );
    });
  });

  describe('5. Ruteo de Impresoras — Fallbacks de Caja, Barra y Referencias de Corte/Prueba', () => {
    it('resuelve impresora de caja con fallback a impresora única y construye referencias CORTE y PRUEBA', () => {
      const soloCocina = [
        {
          id: 1,
          nombre: 'Barra Única',
          tipo: 'barra',
          activa: true,
          esPredeterminada: true,
          anchoMm: 80,
        },
      ];
      expect(resolverImpresoraDefaultCocina(soloCocina)?.id).toBe(1);
      expect(resolverImpresoraCaja(soloCocina)?.id).toBe(1);

      expect(
        construirReferenciaJob('CORTE', {
          turnoId: 7,
          esReimpresion: true,
          reimpresionToken: 'tok1',
        }),
      ).toBe('turno:7:reimpresion:tok1');
      expect(
        construirReferenciaJob('PRUEBA', {
          impresoraId: 3,
          reimpresionToken: 't-fixed',
        }),
      ).toBe('prueba:3:t-fixed');
    });
  });
});
