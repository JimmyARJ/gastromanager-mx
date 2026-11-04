import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ImpresionService } from './impresion.service';
import { ImpresionController } from './impresion.controller';
import { REQUIRE_PERMISSIONS_KEY } from '../../common/decorators/require-permissions.decorator';
import { ROLES_DEFAULT } from '@gastromanager/shared-types';

describe('ImpresionService & Matriz de Permisos (Paso 2)', () => {
  const tenantA = '11111111-1111-4111-8111-111111111111';
  const tenantB = '22222222-2222-4222-8222-222222222222';

  const createMocks = (activeTenantId = tenantA) => {
    const upsertedJobs: Array<{
      key: string;
      tenantId: string;
      impresoraId: number;
      tipo: string;
      referencia: string;
      esReimpresion: boolean;
      payload: Prisma.InputJsonValue;
    }> = [];

    const txMock = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: activeTenantId,
          nombre: 'Tacos El Patrón',
          slug: 'tacos-el-patron',
          impresionAutoComanda: true,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      impresora: {
        findMany: jest
          .fn()
          .mockImplementation(
            async (args?: { where?: { tenantId?: string; id?: { in?: number[] } } }) => {
              const allPrinters = [
                {
                  id: 10,
                  tenantId: tenantA,
                  nombre: 'Cocina Caliente',
                  tipo: 'cocina',
                  conexion: 'red',
                  ipAddress: '192.168.1.50',
                  puerto: 9100,
                  usbDispositivo: null,
                  anchoMm: 80,
                  esPredeterminada: true,
                  activa: true,
                },
                {
                  id: 11,
                  tenantId: tenantA,
                  nombre: 'Barra Bebidas',
                  tipo: 'barra',
                  conexion: 'red',
                  ipAddress: '192.168.1.51',
                  puerto: 9100,
                  usbDispositivo: null,
                  anchoMm: 58,
                  esPredeterminada: false,
                  activa: true,
                },
                {
                  id: 12,
                  tenantId: tenantA,
                  nombre: 'Caja Principal',
                  tipo: 'caja',
                  conexion: 'usb',
                  ipAddress: null,
                  puerto: 9100,
                  usbDispositivo: 'EPSON_TM_T20',
                  anchoMm: 80,
                  esPredeterminada: true,
                  activa: true,
                },
                {
                  id: 99,
                  tenantId: tenantB,
                  nombre: 'Impresora Otro Tenant',
                  tipo: 'cocina',
                  conexion: 'red',
                  ipAddress: '10.0.0.50',
                  puerto: 9100,
                  usbDispositivo: null,
                  anchoMm: 80,
                  esPredeterminada: true,
                  activa: true,
                },
              ];

              const reqTenant = args?.where?.tenantId ?? activeTenantId;
              const inIds = args?.where?.id?.in;
              return allPrinters.filter(
                (p) => p.tenantId === reqTenant && (!inIds || inIds.includes(p.id)),
              );
            },
          ),
      },
      categoria: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({ id: 1, tenantId: activeTenantId }),
        update: jest.fn().mockResolvedValue({}),
      },
      orden: {
        findUnique: jest.fn().mockResolvedValue({
          id: BigInt(500),
          tenantId: activeTenantId,
          folio: 'ORD-000500',
          subtotal: new Prisma.Decimal('130.00'),
          descuento: new Prisma.Decimal('0.00'),
          impuestos: new Prisma.Decimal('17.93'),
          total: new Prisma.Decimal('130.00'),
          mesa: { id: 1, numeroMesa: 'T-01' },
          mesero: { id: 3, nombreCompleto: 'Pedro Martínez' },
          pagos: [{ metodoPago: 'efectivo', monto: new Prisma.Decimal('130.00') }],
          propinas: [{ montoTotal: new Prisma.Decimal('15.00') }],
          detalles: [
            {
              id: BigInt(1001),
              productoId: 1,
              cantidad: 2,
              precioUnitario: new Prisma.Decimal('25.00'),
              notas: 'Sin cebolla',
              modificadores: [{ nombre: 'Con queso', precioExtra: '15.00' }],
              ronda: 1,
              producto: {
                id: 1,
                nombre: 'Taco al Pastor',
                categoriaId: 1,
                categoria: { id: 1, nombre: 'Tacos', impresoraId: 10 },
              },
            },
            {
              id: BigInt(1002),
              productoId: 2,
              cantidad: 1,
              precioUnitario: new Prisma.Decimal('50.00'),
              notas: null,
              modificadores: [],
              ronda: 1,
              producto: {
                id: 2,
                nombre: 'Piña Colada',
                categoriaId: 2,
                categoria: { id: 2, nombre: 'Bebidas', impresoraId: 11 },
              },
            },
          ],
        }),
      },
      printJob: {
        upsert: jest.fn().mockImplementation(
          async (args: {
            where: {
              tenantId_tipo_referencia_impresoraId: {
                tenantId: string;
                tipo: string;
                referencia: string;
                impresoraId: number;
              };
            };
            create: {
              tenantId: string;
              impresoraId: number;
              tipo: string;
              referencia: string;
              esReimpresion: boolean;
              payload: Prisma.InputJsonValue;
            };
          }) => {
            const w = args.where.tenantId_tipo_referencia_impresoraId;
            const compositeKey = `${w.tenantId}|${w.tipo}|${w.referencia}|${w.impresoraId}`;
            const existing = upsertedJobs.find((j) => j.key === compositeKey);
            if (existing) {
              return {
                id: 'job-existing-' + existing.impresoraId,
                ...existing,
              };
            }
            const created = {
              key: compositeKey,
              tenantId: args.create.tenantId,
              impresoraId: args.create.impresoraId,
              tipo: args.create.tipo,
              referencia: args.create.referencia,
              esReimpresion: args.create.esReimpresion,
              payload: args.create.payload,
            };
            upsertedJobs.push(created);
            return {
              id: 'job-new-' + upsertedJobs.length,
              ...created,
            };
          },
        ),
      },
    };

    const prismaMock = {
      withTenant: jest
        .fn()
        .mockImplementation(
          async <T>(cb: (tx: typeof txMock, tenantId: string) => Promise<T>): Promise<T> =>
            cb(txMock, activeTenantId),
        ),
    };

    const auditMock = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const realtimeMock = {
      emit: jest.fn(),
    };

    const service = new ImpresionService(
      prismaMock as never,
      auditMock as never,
      realtimeMock as never,
    );
    return { service, txMock, auditMock, realtimeMock, upsertedJobs };
  };

  it('rutea por estación creando un PrintJob por impresora en la misma transacción y es idempotente ante doble envío de ronda', async () => {
    const { service, txMock, upsertedJobs } = createMocks(tenantA);

    const jobsPrimeraVez = await service.encolarComandaEnTx(
      txMock as never,
      tenantA,
      BigInt(500),
      1,
    );

    expect(jobsPrimeraVez).toHaveLength(2);
    expect(upsertedJobs).toHaveLength(2);
    expect(upsertedJobs.map((j) => j.impresoraId).sort()).toEqual([10, 11]);
    expect(upsertedJobs[0].referencia).toBe('orden:500:ronda:1');
    expect(upsertedJobs[0].esReimpresion).toBe(false);

    // Segunda llamada para la misma ronda -> no duplica registros por clave compuesta
    const jobsSegundaVez = await service.encolarComandaEnTx(
      txMock as never,
      tenantA,
      BigInt(500),
      1,
    );
    expect(jobsSegundaVez).toHaveLength(2);
    expect(upsertedJobs).toHaveLength(2);
  });

  it('marca las reimpresiones con esReimpresion=true y registra en AuditService', async () => {
    const { service, auditMock, upsertedJobs } = createMocks(tenantA);

    await service.encolarTicketOrden(500, 1);
    expect(upsertedJobs).toHaveLength(1);
    expect(upsertedJobs[0].esReimpresion).toBe(false);
    expect(auditMock.record).not.toHaveBeenCalled();

    const reimpreso = await service.reimprimir(
      { tipo: 'TICKET', ordenId: 500, motivo: 'Papel atascado' },
      2,
    );
    expect(upsertedJobs).toHaveLength(2);
    expect((reimpreso as { esReimpresion: boolean }).esReimpresion).toBe(true);
    expect(auditMock.record).toHaveBeenCalledWith(
      2,
      'REIMPRIMIR',
      'print_jobs',
      expect.any(String),
      null,
      expect.objectContaining({
        tipo: 'TICKET',
        ordenId: '500',
        motivo: 'Papel atascado',
      }),
      tenantA,
    );
  });

  it('aislamiento entre tenants: bloquea asignar en ruteo una impresora de otro tenant', async () => {
    const { service } = createMocks(tenantA);

    await expect(
      service.updateRuteoEstaciones(
        {
          asignaciones: [{ categoriaId: 1, impresoraId: 99 }],
        },
        1,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('matriz de permisos: roles y endpoints de ImpresionController cumplen con RBAC', () => {
    expect(ROLES_DEFAULT.gerente).toEqual(
      expect.arrayContaining(['impresoras:ver', 'impresoras:configurar', 'imprimir:reimprimir']),
    );
    expect(ROLES_DEFAULT.cajero).toEqual(
      expect.arrayContaining(['impresoras:ver', 'imprimir:reimprimir']),
    );
    expect(ROLES_DEFAULT.cajero).not.toContain('impresoras:configurar');
    expect(ROLES_DEFAULT.mesero).toContain('impresoras:ver');
    expect(ROLES_DEFAULT.mesero).not.toContain('impresoras:configurar');
    expect(ROLES_DEFAULT.mesero).not.toContain('imprimir:reimprimir');

    const proto = ImpresionController.prototype;
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.findAllImpresoras)).toEqual([
      'impresoras:ver',
    ]);
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.createImpresora)).toEqual([
      'impresoras:configurar',
    ]);
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.updateImpresora)).toEqual([
      'impresoras:configurar',
    ]);
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.deleteImpresora)).toEqual([
      'impresoras:configurar',
    ]);
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.updateRuteoEstaciones)).toEqual([
      'impresoras:configurar',
    ]);
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.reimprimir)).toEqual([
      'imprimir:reimprimir',
    ]);
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.listarAgentes)).toEqual([
      'impresoras:ver',
    ]);
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.crearEmparejamientoAgente)).toEqual([
      'impresoras:configurar',
    ]);
    expect(Reflect.getMetadata(REQUIRE_PERMISSIONS_KEY, proto.revocarAgente)).toEqual([
      'impresoras:configurar',
    ]);
  });
});
