import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ClsService } from 'nestjs-cls';

(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  const requiredEnvs = ['DATABASE_URL', 'JWT_SECRET'];
  for (const env of requiredEnvs) {
    if (!process.env[env]) throw new Error(CRITICAL: Variable de entorno \ faltante);
  }
  
  if (process.env.NODE_ENV === 'production') {
    if (process.env.JWT_SECRET.length < 64) {
      throw new Error('CRITICAL: JWT_SECRET debe tener al menos 64 caracteres en producción.');
    }
  }

  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  const allowedOrigins = process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : ['http://localhost:3000'];
  app.enableCors({ origin: allowedOrigins, credentials: true });

  app.use((req, res, next) => {
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  const clsService = app.get(ClsService);
  app.useGlobalFilters(new GlobalExceptionFilter(clsService));
  
  app.enableShutdownHooks();

  app.setGlobalPrefix('api/v1');

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(🚀 GastroManager API corriendo en puerto \);
}

bootstrap();
