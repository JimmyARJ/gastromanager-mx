// ─────────────────────────────────────────────────
// auth.controller.ts — Rutas HTTP de autenticación
// ─────────────────────────────────────────────────
// ¿QUÉ ES UN CONTROLLER?
// Es la clase que RECIBE las peticiones HTTP y las dirige al Service.
// Cada método del Controller corresponde a una ruta:
//
//   @Post('register')  →  POST /api/v1/auth/register
//   @Post('login')     →  POST /api/v1/auth/login
//   @Post('pin')       →  POST /api/v1/auth/pin
//   @Get('me')         →  GET  /api/v1/auth/me
//
// El Controller NO contiene lógica de negocio — solo:
// 1. Recibe la petición
// 2. La pasa al Service
// 3. Devuelve la respuesta

import { Controller, Post, Get, Body, UseGuards, Req } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterTenantDto, LoginDto, PinLoginDto } from './dto';
import { AuthGuard } from './auth.guard';

// @Controller('auth') → Todas las rutas de esta clase empiezan con /auth
// Combinado con el prefijo global (/api/v1), queda: /api/v1/auth/...
@Controller('auth')
export class AuthController {
  // NestJS inyecta AuthService automáticamente (Dependency Injection)
  constructor(private readonly authService: AuthService) {}

  // ─── POST /api/v1/auth/register ───
  // Crea un nuevo restaurante + primer usuario admin.
  // No requiere autenticación (cualquiera puede registrarse).
  //
  // @Body() le dice a NestJS: "extrae el JSON del cuerpo de la petición
  // y conviértelo en un RegisterTenantDto. Si no pasa la validación, rechaza."
  @Post('register')
  async register(@Body() dto: RegisterTenantDto) {
    return this.authService.register(dto);
  }

  // ─── POST /api/v1/auth/login ───
  // Login con username + password (para gerentes/admin).
  @Post('login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  // ─── POST /api/v1/auth/pin ───
  // Login rápido con PIN de 4 dígitos (para meseros en tablet).
  @Post('pin')
  async loginWithPin(@Body() dto: PinLoginDto) {
    return this.authService.loginWithPin(dto);
  }

  // ─── GET /api/v1/auth/me ───
  // Devuelve los datos del usuario actualmente logueado.
  // @UseGuards(AuthGuard) → PROTEGE esta ruta.
  // Si el request no trae un JWT válido, responde 401 Unauthorized.
  //
  // ¿CÓMO LLEGAN LOS DATOS DEL USUARIO A req.user?
  // El AuthGuard decodifica el JWT del header Authorization
  // y mete el payload (sub, tenantId, rol) en req.user.
  @UseGuards(AuthGuard)
  @Get('me')
  async me(@Req() req: any) {
    return {
      user: req.user,
    };
  }
}
