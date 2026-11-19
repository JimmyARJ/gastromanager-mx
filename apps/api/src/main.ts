import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { ClsService } from 'nestjs-cls';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { validateBillingEnv } from './common/config/env.validation';

declare global {
  interface BigInt {
    toJSON(): string;
  }
}

BigInt.prototype.toJSON = function (): string {
  return this.toString();
};

async function bootstrap() {
  const requiredEnvs = ['DATABASE_URL', 'JWT_SECRET'];
  for (const env of requiredEnvs) {
    if (!process.env[env]) {
      throw new Error(`CRITICAL: Variable de entorno ${env} faltante`);
    }
  }

  const jwtSecret = process.env.JWT_SECRET ?? '';
  if (process.env.NODE_ENV === 'production' && jwtSecret.length < 64) {
    throw new Error('CRITICAL: JWT_SECRET debe tener al menos 64 caracteres en producción.');
  }

  validateBillingEnv(process.env);

  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const allowedOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',')
    : ['http://localhost:3000'];
  app.enableCors({ origin: allowedOrigins, credentials: true });

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
    );
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    }
    next();
  });

  const clsService = app.get(ClsService);
  app.useGlobalFilters(new GlobalExceptionFilter(clsService));

  app.enableShutdownHooks();

  app.setGlobalPrefix('api/v1');

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`GastroManager API corriendo en puerto ${port}`);
}

bootstrap();
