import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { BILLING_PROVIDER } from './ports/billing-provider.port';
import { StripeBillingProvider } from './providers/stripe-billing.provider';

@Module({
  imports: [AuthModule],
  controllers: [BillingController],
  providers: [
    BillingService,
    {
      provide: BILLING_PROVIDER,
      useClass: StripeBillingProvider,
    },
  ],
  exports: [BillingService, BILLING_PROVIDER],
})
export class BillingModule {}
