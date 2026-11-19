import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import { AuthenticatedRequest } from '../../../common/interfaces/authenticated-request.interface';
import { LegalService } from '../legal.service';

const EXEMPT_PATH_PREFIXES = ['/legal', '/auth', '/health', '/billing'];

@Injectable()
export class LegalAcceptanceGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly legalService: LegalService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req?.user?.tenantId) {
      return true;
    }

    const cleanUrl = (req.url || '').split('?')[0].replace(/^\/api\/v\d+/, '');
    if (EXEMPT_PATH_PREFIXES.some((prefix) => cleanUrl.startsWith(prefix))) {
      return true;
    }

    const estado = await this.legalService.obtenerEstado(req.user.tenantId);
    if (estado.requiereAceptacion) {
      throw new ForbiddenException({
        code: 'ACEPTACION_LEGAL_REQUERIDA',
        mensaje:
          'Debes aceptar la versión vigente de los Términos y Condiciones y del Aviso de Privacidad para operar el sistema.',
        pendientes: estado.pendientes.map((p) => ({
          tipo: p.tipo,
          version: p.version,
          titulo: p.titulo,
        })),
      });
    }

    return true;
  }
}
