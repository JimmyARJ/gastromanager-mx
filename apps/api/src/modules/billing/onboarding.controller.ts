import { Controller, Get } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { BillingService } from './billing.service';

@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('status')
  @RequirePermissions('billing:ver')
  getOnboardingStatus() {
    return this.billingService.getOnboardingStatus();
  }
}
