// ─────────────────────────────────────────────────
// login.dto.ts — Validación de los dos tipos de login
// ─────────────────────────────────────────────────
// GastroManager tiene DOS formas de autenticarse:
//
// 1. LOGIN COMPLETO (gerente/admin desde computadora):
//    POST /api/v1/auth/login
//    { "slug": "tacos-el-patron", "username": "carlos.m", "password": "..." }
//
// 2. LOGIN CON PIN (mesero en tablet compartida):
//    POST /api/v1/auth/pin
//    { "slug": "tacos-el-patron", "pin": "1234" }
//
// ¿Por qué el slug?
// Porque el mismo username "carlos" puede existir en diferentes restaurantes.
// El slug identifica a cuál restaurante pertenece el usuario.

import { IsString, MinLength, MaxLength, Length } from 'class-validator';

export class LoginDto {
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  slug: string;

  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username: string;

  @IsString()
  @MinLength(1)
  password: string;
}

export class PinLoginDto {
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  slug: string;

  // PIN de 4 dígitos — el mesero lo teclea en la tablet
  @IsString()
  @Length(4, 6, { message: 'El PIN debe tener entre 4 y 6 caracteres' })
  pin: string;
}
