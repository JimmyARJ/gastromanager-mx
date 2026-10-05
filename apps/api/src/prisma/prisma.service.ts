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

import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(private readonly cls: ClsService) {
    // ¿POR QUÉ DOS CONEXIONES DISTINTAS?
    // - DATABASE_URL     → usuario ADMINISTRADOR. Solo lo usan las migraciones
    //                      y el seed (crean tablas, se saltan el RLS).
    // - APP_DATABASE_URL → usuario app_user. Es el que usa la API en cada
    //                      request, y PostgreSQL le aplica el RLS siempre.
    //
    // A propósito NO hay "fallback" a DATABASE_URL: si faltara la variable
    // y la API usara al administrador, el RLS dejaría de proteger en
    // silencio. Es mejor que la app no arranque.
    const url = process.env.APP_DATABASE_URL;
    if (!url) {
      throw new Error(
        'APP_DATABASE_URL no está definida. La API debe conectarse con el rol ' +
          'app_user (sujeto a RLS), nunca con el administrador.',
      );
    }

    // super() llama al constructor de PrismaClient.
    super({
      datasourceUrl: url,
      log:
        process.env.NODE_ENV === 'development'
          ? ['query', 'warn', 'error']
          : ['error'],
    });
  }

  async onModuleInit() {
    await this.$connect();
    await this.assertRlsEnforced();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  // ─────────────────────────────────────────────────
  // GUARDIA DE ARRANQUE: "fallar cerrado"
  // ─────────────────────────────────────────────────
  // Un superusuario o un rol con BYPASSRLS ignora TODAS las políticas.
  // Si alguien pone por error la URL del administrador en producción,
  // preferimos que la API se niegue a arrancar antes que exponer datos
  // de un restaurante a otro.
  private async assertRlsEnforced() {
    const [role] = await this.$queryRaw<
      { usuario: string; rolsuper: boolean; rolbypassrls: boolean }[]
    >`SELECT current_user AS usuario, rolsuper, rolbypassrls
        FROM pg_roles WHERE rolname = current_user`;

    if (!role || role.rolsuper || role.rolbypassrls) {
      throw new Error(
        `El rol de base de datos "${role?.usuario}" puede saltarse el RLS ` +
          '(SUPERUSER o BYPASSRLS). Configura APP_DATABASE_URL con app_user.',
      );
    }
    this.logger.log(`Conectado como "${role.usuario}" (RLS activo)`);
  }

  // ─────────────────────────────────────────────────
  // MÉTODO CLAVE: Ejecuta queries con contexto de tenant
  // ─────────────────────────────────────────────────
  // ¿CÓMO FUNCIONA EL MULTI-TENANT CON RLS?
  //
  // 1. El AuthGuard guarda el tenantId del JWT en el contexto CLS
  // 2. withTenant() lee ese tenantId del contexto CLS
  // 3. Dentro de una transacción, ejecuta set_config('app.current_tenant_id', ...)
  // 4. Las políticas RLS (migración rls_tenant_isolation) comparan cada fila
  //    contra ese valor: PostgreSQL filtra AUTOMÁTICAMENTE.
  //
  // Resultado: aunque la tabla "ordenes" tiene datos de 100 restaurantes,
  // cada query solo ve los de SU restaurante. Y si se olvida el contexto,
  // la función app_current_tenant() devuelve NULL → cero filas.
  //
  // ¿POR QUÉ set_config con true (is_local)?
  // El tercer parámetro `true` significa "esta configuración solo dura
  // dentro de esta transacción". Con false, se quedaría pegada a la
  // conexión y, con un pool (PgBouncer), el siguiente request que usara
  // esa conexión vería datos del restaurante anterior. Con true,
  // al terminar la transacción se borra automáticamente. SEGURIDAD.

  /**
   * Ejecuta un callback dentro de una transacción con el tenant del request
   * actual (lo pone el AuthGuard en CLS). Usar en TODOS los servicios.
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

    return this.runAsTenant(tenantId, callback);
  }

  /**
   * Igual que withTenant(), pero recibe el tenantId EXPLÍCITO.
   * Solo para flujos donde todavía no hay JWT (login, login con PIN):
   * primero se busca el restaurante por slug y luego se entra a su contexto.
   */
  async runAsTenant<T>(
    tenantId: string,
    callback: (tx: Prisma.TransactionClient, tenantId: string) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      // Inyecta el tenant_id en la sesión de PostgreSQL para RLS
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      return callback(tx, tenantId);
    });
  }

  /**
   * Acceso SIN contexto de tenant.
   * Con RLS activo, aquí solo son visibles las tablas sin políticas
   * (hoy: "tenants"). Cualquier tabla operativa devolverá cero filas.
   */
  get platform() {
    return this as PrismaClient;
  }
}
