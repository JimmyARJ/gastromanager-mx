// ─────────────────────────────────────────────────
// auth.guard.ts — Protección de rutas
// ─────────────────────────────────────────────────
// ¿QUÉ ES UN GUARD?
// Un Guard es un "guardia de seguridad" que se para en la puerta
// de una ruta y decide si el request puede pasar o no.
//
// Si devuelve true → el request pasa al Controller.
// Si devuelve false o lanza excepción → el request es rechazado (401/403).
//
// ¿CÓMO SE USA?
// Opción 1 — En una ruta específica:
//   @UseGuards(AuthGuard)
//   @Get('me')
//   async me() { ... }
//
// Opción 2 — En todo un Controller:
//   @UseGuards(AuthGuard)
//   @Controller('ordenes')
//   export class OrdenesController { ... }
//
// ¿CÓMO FUNCIONA EL FLUJO?
//   1. El frontend envía: Authorization: Bearer eyJhbGci...
//   2. El Guard extrae el token del header
//   3. jwt.verify decodifica el token y verifica la firma
//   4. Si es válido, mete el payload en request.user
//   5. Si no, lanza UnauthorizedException (HTTP 401)

import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { ClsService } from 'nestjs-cls';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly cls: ClsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // ExecutionContext da acceso al request HTTP subyacente
    const request = context.switchToHttp().getRequest();

    // Extraer el token del header "Authorization: Bearer <token>"
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Token de autenticación requerido. Envía el header: Authorization: Bearer <token>',
      );
    }

    // "Bearer eyJhbGci..." → "eyJhbGci..."
    const token = authHeader.split(' ')[1];

    // Verificar y decodificar el token
    const payload = this.authService.verifyToken(token);

    // Inyectar los datos del usuario en el request
    // para que el Controller pueda accederlos con @Req()
    request.user = payload;

    // IMPORTANTE: También actualizar el contexto CLS con el tenantId.
    // Esto es lo que permite que PrismaService.withTenant() funcione
    // en todos los servicios downstream.
    this.cls.set('TENANT_ID', payload.tenantId);

    return true; // ✅ El request puede pasar
  }
}
