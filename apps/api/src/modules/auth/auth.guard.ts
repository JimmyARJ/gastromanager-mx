import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import * as jwt from 'jsonwebtoken';
import { ClsService } from 'nestjs-cls';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { parseCookies } from '../../common/utils/cookie.util';
import {
  AuthenticatedRequest,
  parseJwtUserPayload,
} from '../../common/interfaces/authenticated-request.interface';

@Injectable()
export class AuthGuard implements CanActivate {
  private cache = new Map<string, { version: number; activo: boolean; timestamp: number }>();

  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
    private readonly cls: ClsService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const cookies = parseCookies(request.headers.cookie);
    const token = cookies['access_token'] || this.extractTokenFromHeader(request);

    if (!token) throw new UnauthorizedException('TOKEN_NO_PROVISTO');

    try {
      const secret = this.config.getOrThrow<string>('JWT_SECRET');
      const payload = parseJwtUserPayload(jwt.verify(token, secret));

      const now = Date.now();
      const cacheKey = `${payload.tenantId}:${payload.sub}`;
      let cached = this.cache.get(cacheKey);

      if (!cached || now - cached.timestamp > 30000) {
        const user = await this.prisma.runAsTenant(payload.tenantId, (tx) =>
          tx.personal.findUnique({
            where: { id: payload.sub },
            select: { tokenVersion: true, activo: true },
          }),
        );
        if (!user) throw new UnauthorizedException('USUARIO_NO_ENCONTRADO');
        cached = { version: user.tokenVersion || 1, activo: user.activo, timestamp: now };
        this.cache.set(cacheKey, cached);
      }

      if (!cached.activo || cached.version !== payload.tokenVersion) {
        throw new UnauthorizedException('SESION_REVOCADA');
      }

      this.cls.set('TENANT_ID', payload.tenantId);
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('TOKEN_INVALIDO');
    }
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
