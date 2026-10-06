import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRE_PERMISSIONS_KEY } from '../../../common/decorators/require-permissions.decorator';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PermissionsGuard implements CanActivate {
  private rolesCache = new Map<string, string[]>();

  constructor(private reflector: Reflector, private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(REQUIRE_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermissions) {
      throw new ForbiddenException('Endpoint cerrado por defecto (Requiere permisos)');
    }

    const request = context.switchToHttp().getRequest();
    const userContext = request.user;
    if (!userContext || !userContext.tenantId || !userContext.rolId) return false;

    const cacheKey = `${userContext.tenantId}-${userContext.rolId}`;
    let userPerms = this.rolesCache.get(cacheKey);

    if (!userPerms) {
      const rol = await this.prisma.role.findUnique({ where: { id: userContext.rolId } });
      if (!rol || rol.tenantId !== userContext.tenantId) throw new ForbiddenException('Rol inválido');
      
      userPerms = rol.permisos as string[];
      this.rolesCache.set(cacheKey, userPerms);
    }

    const hasAccess = userPerms.includes('*') || requiredPermissions.every(p => userPerms!.includes(p));
    if (!hasAccess) throw new ForbiddenException('Permisos insuficientes');
    
    return true;
  }
}
