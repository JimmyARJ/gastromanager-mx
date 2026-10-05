// ─────────────────────────────────────────────────
// auth.module.ts — Módulo de autenticación
// ─────────────────────────────────────────────────
// Agrupa todo lo relacionado con auth en una sola "caja".
// controllers: las rutas HTTP
// providers: los servicios (lógica) + guards
// exports: lo que otros módulos pueden usar (AuthService, AuthGuard)

import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';

@Module({
  controllers: [AuthController],
  providers: [AuthService, AuthGuard],
  exports: [AuthService, AuthGuard], // Otros módulos podrán usar el guard
})
export class AuthModule {}
