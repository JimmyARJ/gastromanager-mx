import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRE_PERMISSIONS_KEY } from '../../../common/decorators/require-permissions.decorator';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { AuthenticatedRequest } from '../../../common/interfaces/authenticated-request.interface';

@Injectable()
export class PermissionsGuard implements CanActivate {
  private rolesCache = new Map<string, { perms: string[]; timestamp: number }>();

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      throw new ForbiddenException('ENDPOINT_SIN_PERMISOS');
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userContext = request.user;
    if (!userContext || !userContext.tenantId || !userContext.rolId) {
      throw new ForbiddenException('CONTEXTO_USUARIO_INVALIDO');
    }

    const cacheKey = `${userContext.tenantId}-${userContext.rolId}`;
    const now = Date.now();
    let cached = this.rolesCache.get(cacheKey);

    if (!cached || now - cached.timestamp > 30000) {
      const rol = await this.prisma.runAsTenant(userContext.tenantId, (tx) =>
        tx.role.findUnique({ where: { id: userContext.rolId } }),
      );
      if (!rol || rol.tenantId !== userContext.tenantId) {
        throw new ForbiddenException('ROL_INVALIDO');
      }

      const perms = Array.isArray(rol.permisos)
        ? rol.permisos.filter((p): p is string => typeof p === 'string')
        : [];
      cached = { perms, timestamp: now };
      this.rolesCache.set(cacheKey, cached);
    }

    const userPerms = cached.perms;
    const hasAccess =
      userPerms.includes('*') ||
      requiredPermissions.every(
        (reqPerm) =>
          userPerms.includes(reqPerm) || userPerms.includes(`${reqPerm.split(':')[0]}:*`),
      );

    if (!hasAccess) {
      throw new ForbiddenException('PERMISOS_INSUFICIENTES');
    }

    return true;
  }
}
