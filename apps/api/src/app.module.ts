// ─────────────────────────────────────────────────
// app.module.ts — Módulo raíz de la aplicación
// ─────────────────────────────────────────────────
// ¿QUÉ ES UN MÓDULO EN NESTJS?
// Un módulo es un contenedor que agrupa código relacionado.
// Piensa en tu restaurante: tienes la "estación de tacos",
// la "estación de bebidas", la "caja". Cada una tiene sus
// propias herramientas y personal, pero todas trabajan juntas.
//
// AppModule es la "gerencia general" — importa todos los demás módulos.
//
// ¿QUÉ ES EL DECORADOR @Module?
// Un decorador es una función especial de TypeScript que se pone
// encima de una clase con @. Le dice a NestJS: "esta clase es un módulo,
// y estos son sus imports, controllers y providers".
//
// imports:     Otros módulos que este módulo necesita
// controllers: Clases que manejan las rutas HTTP (GET /productos, POST /ordenes)
// providers:   Clases que contienen la lógica de negocio (servicios)

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ClsModule } from 'nestjs-cls';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogoModule } from './modules/catalogo/catalogo.module';
import { OperacionesModule } from './modules/operaciones/operaciones.module';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../../.env',
    }),

    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        setup: (cls, req) => {
          const tenantId = req.headers['x-tenant-id'] as string;
          if (tenantId) {
            cls.set('TENANT_ID', tenantId);
          }
        },
      },
    }),

    PrismaModule,
    AuthModule,
    CatalogoModule,
    OperacionesModule,
    ConfiguracionModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
