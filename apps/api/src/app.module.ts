import { CsrfMiddleware } from './common/middlewares/csrf.middleware';
import { Module, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ClsModule } from 'nestjs-cls';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogoModule } from './modules/catalogo/catalogo.module';
import { OperacionesModule } from './modules/operaciones/operaciones.module';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { CocinaModule } from './modules/cocina/cocina.module';
import { AuditModule } from './modules/audit/audit.module';
import { HealthModule } from './modules/health/health.module';
import { BillingModule } from './modules/billing/billing.module';
import { InventarioModule } from './modules/inventario/inventario.module';
import { ImpresionModule } from './modules/impresion/impresion.module';
import { LegalModule } from './modules/legal/legal.module';
import { FacturacionModule } from './modules/facturacion/facturacion.module';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './modules/auth/auth.guard';
import { PermissionsGuard } from './modules/auth/guards/permissions.guard';
import { TenantStatusGuard } from './modules/billing/guards/tenant-status.guard';
import { LegalAcceptanceGuard } from './modules/legal/guards/legal-acceptance.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../../.env',
    }),
    ClsModule.forRoot({
      global: true,
      middleware: { mount: true },
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    BillingModule,
    CatalogoModule,
    InventarioModule,
    ImpresionModule,
    LegalModule,
    FacturacionModule,
    OperacionesModule,
    ConfiguracionModule,
    CocinaModule,
    RealtimeModule,
    AuditModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: TenantStatusGuard },
    { provide: APP_GUARD, useClass: LegalAcceptanceGuard },
  ],
})
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CsrfMiddleware).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
