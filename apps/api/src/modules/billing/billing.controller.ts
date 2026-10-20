import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { BillingService } from './billing.service';

@Controller('billing')
@UseGuards(AuthGuard, PermissionsGuard)
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('status')
  @RequirePermissions('billing:ver')
  getStatus() {
    return this.billingService.getStatus();
  }
}
