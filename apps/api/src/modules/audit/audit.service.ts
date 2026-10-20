import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
  ) {}

  async record(
    actor: number | null,
    accion: string,
    entidad: string,
    entidadId: string,
    antes: Prisma.InputJsonValue | null,
    despues: Prisma.InputJsonValue | null,
    explicitTenantId?: string,
  ): Promise<void> {
    const tenantId = explicitTenantId ?? this.cls.get<string>('TENANT_ID');
    if (!tenantId) {
      return;
    }

    await this.prisma.runAsTenant(tenantId, async (tx) => {
      await tx.auditLog.create({
        data: {
          tenantId,
          personalId: actor,
          accion,
          tabla: entidad,
          registroId: entidadId,
          datosPrevios: antes ?? Prisma.JsonNull,
          datosNuevos: despues ?? Prisma.JsonNull,
        },
      });
    });
  }
}
