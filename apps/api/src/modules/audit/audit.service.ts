import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ClsService } from 'nestjs-cls';

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService, private cls: ClsService) {}

  async record(actor: number | null, accion: string, entidad: string, entidadId: string, antes: any, despues: any) {
    const tenantId = this.cls.get('TENANT_ID');
    if (!tenantId) {
      console.warn('AuditService: Se intentó registrar una acción sin TENANT_ID en el CLS');
      return; 
    }
    
    // Al insertarlo con el cliente de Prisma, RLS se encarga del aislamiento natural.
    // Además, los triggers y permisos a nivel DB (REVOKE UPDATE/DELETE) garantizan que
    // nadie, ni siquiera el backend, pueda alterar este registro.
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        personalId: actor,
        accion,
        tabla: entidad,
        registroId: entidadId,
        datosPrevios: antes ? antes : null,
        datosNuevos: despues ? despues : null,
      }
    });
  }
}
