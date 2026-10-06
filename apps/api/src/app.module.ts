import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ClsModule } from 'nestjs-cls';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogoModule } from './modules/catalogo/catalogo.module';
import { OperacionesModule } from './modules/operaciones/operaciones.module';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module';
import { AuditModule } from './modules/audit/audit.module';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './modules/auth/auth.guard';
import { PermissionsGuard } from './modules/auth/guards/permissions.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../../.env',
    }),
    ClsModule.forRoot({
      global: true,
      middleware: { mount: true }, // Se eliminó la inyección insegura por header
    }),
    PrismaModule,
    AuthModule,
    CatalogoModule,
    OperacionesModule,
    ConfiguracionModule,
    AuditModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard }
  ],
})
export class AppModule {}
