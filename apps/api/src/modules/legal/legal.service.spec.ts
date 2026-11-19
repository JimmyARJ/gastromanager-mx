import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { LegalAcceptanceGuard } from './guards/legal-acceptance.guard';
import { LegalService } from './legal.service';

function createLegalTestHarness() {
  const docsVigentes = [
    {
      id: 1,
      tipo: 'TERMINOS',
      version: 'v1.0',
      titulo: 'Términos v1.0',
      resumen: 'Resumen términos',
      vigente: true,
      fechaPublicacion: new Date('2026-11-19T00:00:00Z'),
    },
    {
      id: 2,
      tipo: 'PRIVACIDAD',
      version: 'v1.0',
      titulo: 'Privacidad v1.0',
      resumen: 'Resumen privacidad',
      vigente: true,
      fechaPublicacion: new Date('2026-11-19T00:00:00Z'),
    },
  ];
  const aceptacionesDb: Array<Record<string, unknown>> = [];

  const prismaMock = {
    documentoLegal: {
      findMany: jest.fn(
        async (args?: { where?: { vigente?: boolean; tipo?: string; version?: string } }) =>
          docsVigentes.filter(
            (d) =>
              (args?.where?.vigente === undefined || d.vigente === args.where.vigente) &&
              (args?.where?.tipo === undefined || d.tipo === args.where.tipo) &&
              (args?.where?.version === undefined || d.version === args.where.version),
          ),
      ),
      updateMany: jest.fn(async ({ where }: { where: { tipo: string; vigente: boolean } }) => {
        docsVigentes.forEach((d) => {
          if (d.tipo === where.tipo && d.vigente === where.vigente) d.vigente = false;
        });
        return { count: 1 };
      }),
      create: jest.fn(async ({ data }: { data: Record<string, string> }) => {
        const nuevo = {
          id: docsVigentes.length + 1,
          tipo: data.tipo,
          version: data.version,
          titulo: data.titulo,
          resumen: data.resumen,
          vigente: true,
          fechaPublicacion: new Date(),
        };
        docsVigentes.push(nuevo);
        return nuevo;
      }),
    },
    runAsTenant: jest.fn(async (tenantId: string, cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        aceptacionLegal: {
          findMany: jest.fn(async () => aceptacionesDb.filter((a) => a.tenantId === tenantId)),
          create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
            const row = {
              id: BigInt(aceptacionesDb.length + 1),
              ...data,
              fechaAceptacion: new Date(),
            };
            aceptacionesDb.push(row);
            return row;
          }),
        },
      }),
    ),
  } as unknown as PrismaService;

  const auditMock = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  return { service: new LegalService(prismaMock, auditMock), auditMock, aceptacionesDb };
}

function makeHttpCtx(url: string, user?: { sub: number; tenantId: string }): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ url, user }) }),
  } as unknown as ExecutionContext;
}

describe('Módulo Legal: Aceptación Versionada y Bloqueo Operativo', () => {
  const tenantId = '00000000-0000-0000-0000-000000000099';

  it('detecta pendientes, rechaza versión obsoleta, acepta vigentes y valida versión duplicada', async () => {
    const { service, auditMock, aceptacionesDb } = createLegalTestHarness();
    const inicial = await service.obtenerEstado(tenantId);
    expect(inicial.requiereAceptacion).toBe(true);
    expect(inicial.pendientes).toHaveLength(2);

    await expect(
      service.aceptarDocumentos(tenantId, 7, [{ tipo: 'TERMINOS', version: 'v0.1' }]),
    ).rejects.toThrow(BadRequestException);

    const trasAceptar = await service.aceptarDocumentos(tenantId, 7, undefined, {
      ipAddress: '127.0.0.1',
      userAgent: 'JestTest/1.0',
    });
    expect(trasAceptar.requiereAceptacion).toBe(false);
    expect(aceptacionesDb).toHaveLength(2);
    expect(auditMock.record).toHaveBeenCalledWith(
      7,
      'ACEPTAR_TERMINOS',
      'aceptaciones_legales',
      expect.stringContaining('TERMINOS:v1.0'),
      null,
      expect.objectContaining({ versiones: expect.any(Array) }),
      tenantId,
    );

    await expect(
      service.publicarNuevaVersion(7, tenantId, {
        tipo: 'TERMINOS',
        version: 'v1.0',
        titulo: 'Duplicado',
        resumen: 'No debe permitirse versión duplicada',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('exige re-aceptación tras nueva versión y bloquea endpoints operativos en LegalAcceptanceGuard', async () => {
    const { service } = createLegalTestHarness();
    await service.aceptarDocumentos(tenantId, 7);
    await service.publicarNuevaVersion(7, tenantId, {
      tipo: 'TERMINOS',
      version: 'v1.1',
      titulo: 'Términos v1.1',
      resumen: 'Actualización de cláusula de modo offline',
    });

    const estado = await service.obtenerEstado(tenantId);
    expect(estado.requiereAceptacion).toBe(true);
    expect(estado.pendientes[0].version).toBe('v1.1');

    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const guard = new LegalAcceptanceGuard(reflector, service);

    await expect(
      guard.canActivate(makeHttpCtx('/api/v1/legal/estado', { sub: 7, tenantId })),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(makeHttpCtx('/api/v1/auth/me', { sub: 7, tenantId })),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(makeHttpCtx('/api/v1/operaciones/ordenes', { sub: 7, tenantId })),
    ).rejects.toThrow(ForbiddenException);

    await service.aceptarDocumentos(tenantId, 7, [{ tipo: 'TERMINOS', version: 'v1.1' }]);
    await expect(
      guard.canActivate(makeHttpCtx('/api/v1/operaciones/ordenes', { sub: 7, tenantId })),
    ).resolves.toBe(true);
    expect(await service.obtenerHistorialTenant(tenantId)).toHaveLength(3);
  });
});
