// ─────────────────────────────────────────────────
// prisma.service.ts — Servicio de Prisma con inyección de tenant
// ─────────────────────────────────────────────────
// ¿QUÉ HACE ESTE ARCHIVO?
// Crea una instancia de PrismaClient (la conexión a PostgreSQL)
// y la extiende para que AUTOMÁTICAMENTE aplique RLS en cada query.
//
// ¿QUÉ ES @Injectable()?
// Le dice a NestJS: "esta clase puede ser inyectada como dependencia".
// Cuando un servicio necesita Prisma, NestJS se la entrega automáticamente.
// Esto se llama "Inyección de Dependencias" (DI) y es un patrón fundamental:
//
//   class OrdenesService {
//     constructor(private prisma: PrismaService) {} // NestJS inyecta esto
//   }
//
// No necesitas crear `new PrismaService()` — NestJS lo hace por ti.
//
// ¿QUÉ ES OnModuleInit / OnModuleDestroy?
// Son "lifecycle hooks" (ganchos de ciclo de vida). NestJS los llama
// automáticamente cuando el módulo se inicia o se destruye.
// Los usamos para conectar/desconectar la base de datos limpiamente.

import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(private readonly cls: ClsService) {
    // super() llama al constructor de PrismaClient.
    // Le pasamos configuración de logging para desarrollo.
    super({
      log:
        process.env.NODE_ENV === 'development'
          ? ['query', 'warn', 'error']
          : ['error'],
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  // ─────────────────────────────────────────────────
  // MÉTODO CLAVE: Ejecuta queries con contexto de tenant
  // ─────────────────────────────────────────────────
  // ¿CÓMO FUNCIONA EL MULTI-TENANT CON RLS?
  //
  // 1. El middleware CLS guarda el tenantId del request actual
  // 2. Este método lee ese tenantId del contexto CLS
  // 3. Dentro de una transacción, ejecuta SET app.current_tenant_id = '...'
  // 4. PostgreSQL usa ese valor para filtrar AUTOMÁTICAMENTE todas las filas
  //    gracias a las políticas RLS definidas en la base de datos
  //
  // Resultado: aunque la tabla "ordenes" tiene datos de 100 restaurantes,
  // cada query solo ve los datos de SU restaurante. Imposible ver datos ajenos.
  //
  // ¿POR QUÉ set_config con true (is_local)?
  // El tercer parámetro `true` significa "esta configuración solo dura
  // dentro de esta transacción". Si usas false, la configuración se queda
  // en la conexión y podría filtrarse al siguiente request. Con true,
  // al terminar la transacción se borra automáticamente. SEGURIDAD.

  /**
   * Ejecuta un callback dentro de una transacción con contexto de tenant.
   * Usar para TODAS las queries que necesitan aislamiento multi-tenant.
   *
   * @example
   * const ordenes = await this.prisma.withTenant(async (tx) => {
   *   return tx.orden.findMany({ where: { estatus: 'abierta' } });
   * });
   */
  async withTenant<T>(
    callback: (tx: Prisma.TransactionClient, tenantId: string) => Promise<T>,
  ): Promise<T> {
    const tenantId = this.cls.get<string>('TENANT_ID');

    if (!tenantId) {
      throw new Error(
        'Tenant context is required but was not found. ' +
          'Ensure the request includes tenant identification.',
      );
    }

    return this.$transaction(async (tx) => {
      // Inyecta el tenant_id en la sesión de PostgreSQL para RLS
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      return callback(tx, tenantId);
    });
  }

  /**
   * Ejecuta queries SIN contexto de tenant.
   * Solo para operaciones de plataforma (crear tenants, admin global, etc.)
   * ⚠️ USAR CON PRECAUCIÓN — no tiene filtrado RLS.
   */
  get platform() {
    return this as PrismaClient;
  }
}
