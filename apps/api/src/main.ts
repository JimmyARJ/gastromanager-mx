// ─────────────────────────────────────────────────
// main.ts — Punto de entrada de la aplicación NestJS
// ─────────────────────────────────────────────────
// ¿QUÉ HACE ESTE ARCHIVO?
// Es el equivalente a la "llave de contacto" de un auto.
// NestFactory.create() construye toda la aplicación (inyecta dependencias,
// registra controladores, configura middlewares) y app.listen() la enciende.
//
// ¿QUÉ ES NestJS?
// NestJS es un framework backend para Node.js inspirado en Angular.
// Usa "decoradores" (@Module, @Controller, @Injectable) para organizar
// el código en módulos reutilizables. Piensa en ello como un sistema
// de cajas ordenadas: cada módulo es una caja con sus propias rutas,
// servicios y lógica.

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

// BigInt no se puede serializar con JSON.stringify por defecto.
// Los IDs de Orden, DetalleOrden y Pago son BigInt en PostgreSQL.
// Este polyfill los convierte a string en las respuestas JSON.
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // ¿QUÉ ES UN ValidationPipe?
  // Imagina que un mesero envía una orden sin mesa_id.
  // Sin validación, el servidor intentaría insertar datos incompletos → crash.
  // ValidationPipe intercepta la petición ANTES de llegar al controlador
  // y la rechaza si los datos no cumplen las reglas (definidas con class-validator).
  //
  // whitelist: true  → Elimina campos que no están en el DTO (seguridad)
  // forbidNonWhitelisted: true → Lanza error si envían campos extra (previene inyección)
  // transform: true  → Convierte strings a números automáticamente ("5" → 5)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // CORS: Permite que el frontend (Next.js en puerto 3000)
  // haga peticiones al backend (NestJS en puerto 3001)
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  });

  // Prefijo global: todas las rutas empiezan con /api/v1
  // Ejemplo: GET /api/v1/productos
  app.setGlobalPrefix('api/v1');

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`🚀 GastroManager API corriendo en http://localhost:${port}/api/v1`);
}

bootstrap();
