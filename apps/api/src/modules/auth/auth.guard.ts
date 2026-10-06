import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { ClsService } from 'nestjs-cls';
import { PrismaService } from '../../prisma/prisma.service';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  private usersCache = new Map<number, { data: any; expires: number }>();

  constructor(
    private authService: AuthService,
    private cls: ClsService,
    private prisma: PrismaService,
    private reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token de autenticación requerido');
    }

    const token = authHeader.split(' ')[1];
    let payload;
    try {
      payload = this.authService.verifyToken(token);
    } catch(e) {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    const userId = payload.sub;
    const now = Date.now();
    let user = this.usersCache.get(userId);

    if (!user || user.expires < now) {
      const dbUser = await this.prisma.personal.findUnique({ where: { id: userId } });
      if (!dbUser) throw new UnauthorizedException('Usuario no existe');
      
      user = { data: dbUser, expires: now + 30000 }; // 30s cache
      this.usersCache.set(userId, user);
    }

    if (!user.data.activo) throw new UnauthorizedException('Usuario inactivo');
    if (user.data.tokenVersion !== payload.tokenVersion) {
      throw new UnauthorizedException('Token revocado');
    }

    request.user = payload;
    
    // Configuración Segura CLS
    this.cls.set('TENANT_ID', payload.tenantId);

    return true;
  }
}
