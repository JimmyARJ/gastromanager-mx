import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { ClsService } from 'nestjs-cls';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { parseCookies } from '../../common/utils/cookie.util';

@Injectable()
export class AuthGuard implements CanActivate {
  private cache = new Map<number, { version: number; activo: boolean; timestamp: number }>();

  constructor(
    private config: ConfigService,
    private reflector: Reflector,
    private cls: ClsService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const cookies = parseCookies(request.headers.cookie);
    const token = cookies['access_token'] || this.extractTokenFromHeader(request);

    if (!token) throw new UnauthorizedException('Token no provisto');

    try {
      const secret = this.config.get<string>('JWT_SECRET');
      const payload: any = jwt.verify(token, secret!);

      const now = Date.now();
      let cached = this.cache.get(payload.sub);

      if (!cached || now - cached.timestamp > 30000) {
        const user = await this.prisma.runAsTenant(payload.tenantId, (tx) => 
          tx.personal.findUnique({ where: { id: payload.sub }, select: { tokenVersion: true, activo: true } })
        );
        if (!user) throw new UnauthorizedException('Usuario eliminado');
        cached = { version: user.tokenVersion || 1, activo: user.activo, timestamp: now };
        this.cache.set(payload.sub, cached);
      }

      if (!cached.activo || cached.version !== payload.tokenVersion) {
        throw new UnauthorizedException('Sesión revocada o usuario inactivo');
      }

      this.cls.set('TENANT_ID', payload.tenantId);
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }
  }

  private extractTokenFromHeader(request: any): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
