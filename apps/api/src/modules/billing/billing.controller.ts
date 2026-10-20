import {
  Controller,
  Get,
  Post,
  Body,
  Headers,
  Req,
  HttpCode,
  UseGuards,
} from '@nestjs/common';
import { RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';
import { BillingService } from './billing.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';

@Controller('billing')
@UseGuards(AuthGuard, PermissionsGuard)
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('status')
  @RequirePermissions('billing:ver')
  getStatus() {
    return this.billingService.getStatus();
  }

  @Post('checkout')
  @RequirePermissions('billing:gestionar')
  createCheckout(@Body() dto: CreateCheckoutDto, @Req() req: AuthenticatedRequest) {
    return this.billingService.createCheckoutSession(dto, req.user.sub);
  }

  @Post('portal')
  @RequirePermissions('billing:gestionar')
  createPortal(@Req() req: AuthenticatedRequest) {
    return this.billingService.createPortalSession(req.user.sub);
  }

  @Post('webhook')
  @Public()
  @HttpCode(200)
  handleWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    return this.billingService.handleWebhook(req.rawBody, signature);
  }
}
