// ─────────────────────────────────────────────────
// register-tenant.dto.ts — Validación del registro de un restaurante
// ─────────────────────────────────────────────────
// ¿QUÉ ES UN DTO (Data Transfer Object)?
// Es una clase que define la FORMA EXACTA de los datos que el frontend
// debe enviar. Si un campo falta o tiene el tipo incorrecto, NestJS
// rechaza la petición ANTES de que tu código la procese.
//
// Los decoradores (@IsString, @MinLength, etc.) vienen de la librería
// 'class-validator'. NestJS los lee automáticamente gracias al
// ValidationPipe que configuramos en main.ts.
//
// EJEMPLO:
// Si el frontend envía: { "nombre": "" }
// NestJS responde: 400 Bad Request → "nombre must be longer than 2 characters"
// Tu código NUNCA ve esa petición mala. Seguridad gratis.

import {
  IsString,
  IsEmail,
  MinLength,
  MaxLength,
  Matches,
  IsOptional,
  IsBoolean,
} from 'class-validator';

export class RegisterTenantDto {
  // ─── Datos del restaurante ───

  @IsString()
  @MinLength(2, { message: 'El nombre del restaurante debe tener al menos 2 caracteres' })
  @MaxLength(100)
  nombreRestaurante: string;

  // El slug es la parte URL-friendly: "tacos-el-patron" → tacos-el-patron.gastromanager.mx
  // Solo acepta letras minúsculas, números y guiones.
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'El slug solo puede contener letras minúsculas, números y guiones (ej: "tacos-el-patron")',
  })
  slug: string;

  // ─── Datos del primer usuario (admin) ───

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nombreCompleto: string;

  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(100)
  password: string;

  @IsOptional()
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string;

  @IsOptional()
  @IsBoolean()
  aceptaTerminos?: boolean;
}
