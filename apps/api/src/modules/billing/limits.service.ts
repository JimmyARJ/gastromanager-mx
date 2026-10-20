import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { resolvePlanDefinition } from '@gastromanager/shared-types';

export interface LimitsTxReader {
  subscription: {
    findFirst(args: { where: { tenantId: string } }): Promise<{ plan: string } | null>;
  };
  personal: {
    count(args: { where: { tenantId: string; activo: boolean; deletedAt: null } }): Promise<number>;
  };
  mesa: {
    count(args: { where: { tenantId: string; deletedAt: null } }): Promise<number>;
  };
}

@Injectable()
export class LimitsService {
  async assertPuedeCrearUsuario(tx: LimitsTxReader, tenantId: string): Promise<void> {
    const sub = await tx.subscription.findFirst({ where: { tenantId } });
    const planDef = resolvePlanDefinition(sub?.plan ?? 'ESENCIAL');
    const maximo = planDef.limites.maxUsuarios;

    if (planDef.id === 'ENTERPRISE') {
      return;
    }

    const actual = await tx.personal.count({
      where: { tenantId, activo: true, deletedAt: null },
    });

    if (actual >= maximo) {
      throw new HttpException(
        {
          code: 'LIMITE_DEL_PLAN',
          recurso: 'usuarios',
          actual,
          maximo,
          plan: planDef.id,
          message: `Has alcanzado el límite de ${maximo} usuarios activos en el plan ${planDef.nombre}.`,
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
  }

  async assertPuedeCrearMesa(tx: LimitsTxReader, tenantId: string): Promise<void> {
    const sub = await tx.subscription.findFirst({ where: { tenantId } });
    const planDef = resolvePlanDefinition(sub?.plan ?? 'ESENCIAL');
    const maximo = planDef.limites.maxMesas;

    if (planDef.id === 'ENTERPRISE') {
      return;
    }

    const actual = await tx.mesa.count({
      where: { tenantId, deletedAt: null },
    });

    if (actual >= maximo) {
      throw new HttpException(
        {
          code: 'LIMITE_DEL_PLAN',
          recurso: 'mesas',
          actual,
          maximo,
          plan: planDef.id,
          message: `Has alcanzado el límite de ${maximo} mesas activas en el plan ${planDef.nombre}.`,
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
  }
}
