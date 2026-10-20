import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingController } from './billing.controller';
import { OnboardingController } from './onboarding.controller';
import { BillingService } from './billing.service';
import { LimitsService } from './limits.service';
import { TenantStatusGuard } from './guards/tenant-status.guard';
import { BILLING_PROVIDER } from './ports/billing-provider.port';
import { StripeBillingProvider } from './providers/stripe-billing.provider';

@Module({
  imports: [AuthModule],
  controllers: [BillingController, OnboardingController],
  providers: [
    BillingService,
    LimitsService,
    TenantStatusGuard,
    {
      provide: BILLING_PROVIDER,
      useClass: StripeBillingProvider,
    },
  ],
  exports: [BillingService, LimitsService, TenantStatusGuard, BILLING_PROVIDER],
})
export class BillingModule {}
