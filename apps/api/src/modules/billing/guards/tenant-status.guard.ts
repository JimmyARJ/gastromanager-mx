import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FeatureKey, estadoEfectivo, resolvePlanDefinition } from '@gastromanager/shared-types';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import { ALLOW_WHEN_SUSPENDED_KEY } from '../../../common/decorators/allow-when-suspended.decorator';
import { REQUIRE_FEATURE_KEY } from '../../../common/decorators/require-feature.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { AuthenticatedRequest } from '../../../common/interfaces/authenticated-request.interface';

@Injectable()
export class TenantStatusGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const tenantId = request.user?.tenantId;
    if (!tenantId) {
      return true;
    }

    const controllerName = context.getClass()?.name ?? '';
    const rawPath = request.path || request.url || '';
    const isAuthOrBillingRoute =
      controllerName === 'AuthController' ||
      controllerName === 'BillingController' ||
      controllerName === 'HealthController' ||
      /^(\/api\/v1)?\/(auth|billing|health)(\/|$)/.test(rawPath);

    const sub = await this.prisma.runAsTenant(tenantId, (tx) =>
      tx.subscription.findFirst({ where: { tenantId } }),
    );

    const planDef = resolvePlanDefinition(sub?.plan ?? 'ESENCIAL');

    const requiredFeature = this.reflector.getAllAndOverride<FeatureKey | undefined>(
      REQUIRE_FEATURE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredFeature && !planDef.features[requiredFeature]) {
      throw new HttpException(
        {
          code: 'FUNCION_NO_INCLUIDA',
          funcion: requiredFeature,
          planRequerido: 'PRO',
          message: `La función '${requiredFeature}' requiere el plan PRO o superior.`,
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    if (isAuthOrBillingRoute) {
      return true;
    }

    const efectivo = sub
      ? estadoEfectivo({
          estado: sub.estado,
          status: sub.status,
          plan: sub.plan,
          trialEndsAt: sub.trialEndsAt,
          graceUntil: sub.graceUntil,
        }).estadoEfectivo
      : 'TRIALING';

    if (efectivo === 'TRIALING' || efectivo === 'ACTIVE' || efectivo === 'PAST_DUE') {
      return true;
    }

    // Estado efectivo SUSPENDED o CANCELED
    if (request.method === 'GET') {
      return true;
    }

    const allowWhenSuspended = this.reflector.getAllAndOverride<boolean>(ALLOW_WHEN_SUSPENDED_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (allowWhenSuspended) {
      return true;
    }

    throw new HttpException(
      {
        code: 'SUSCRIPCION_VENCIDA',
        estadoEfectivo: efectivo,
        message:
          'La suscripción del restaurante está vencida o suspendida. Actualiza tu método de pago para continuar operando.',
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}
