const fs = require('fs');
const path = require('path');

// 1. Arreglar app.module.ts
let appTs = fs.readFileSync('apps/api/src/app.module.ts', 'utf8');
appTs = appTs.replace(/import \{ CocinaModule \} from '\.\/modules\/cocina\/cocina\.module'; from '\.\/modules\/configuracion\/configuracion\.module';/g, "import { CocinaModule } from './modules/cocina/cocina.module';\nimport { ConfiguracionModule } from './modules/configuracion/configuracion.module';");
fs.writeFileSync('apps/api/src/app.module.ts', appTs, 'utf8');

// 2. DTOs para Operaciones
const dtosPath = 'apps/api/src/modules/operaciones/dto/index.ts';
let dtosIndex = fs.readFileSync(dtosPath, 'utf8');
if (!dtosIndex.includes('cancelar-orden.dto')) {
  fs.writeFileSync('apps/api/src/modules/operaciones/dto/cancelar-orden.dto.ts', `
import { IsString, IsOptional, IsNumber, Min, IsIn } from 'class-validator';

export class CancelarOrdenDto {
  @IsString() motivo: string;
  @IsOptional() @IsString() pinSupervisor?: string;
}

export class AplicarDescuentoDto {
  @IsIn(['porcentaje', 'monto']) tipo: string;
  @IsNumber() @Min(0.01) valor: number;
  @IsString() motivo: string;
  @IsOptional() @IsString() pinSupervisor?: string;
}
  `.trim(), 'utf8');
  dtosIndex += "\nexport * from './cancelar-orden.dto';";
  fs.writeFileSync(dtosPath, dtosIndex, 'utf8');
}

// 3. Controller
let ctrl = fs.readFileSync('apps/api/src/modules/operaciones/operaciones.controller.ts', 'utf8');
if (!ctrl.includes('cancelarOrden(')) {
  if (!ctrl.includes('CancelarOrdenDto')) {
    ctrl = ctrl.replace("import { CreateOrdenDto, CreatePagoDto }", "import { CreateOrdenDto, CreatePagoDto, CancelarOrdenDto, AplicarDescuentoDto }");
  }
  
  const endpoints = `
  @Post('ordenes/:id/cancelar')
  cancelarOrden(@Param('id') id: string, @Body() dto: CancelarOrdenDto, @Req() req: any) {
    return this.operacionesService.cancelarOrden(id as any, dto, req.user.sub);
  }

  @Post('ordenes/:id/descuento')
  aplicarDescuento(@Param('id') id: string, @Body() dto: AplicarDescuentoDto, @Req() req: any) {
    return this.operacionesService.aplicarDescuento(id as any, dto, req.user.sub);
  }
}
`;
  ctrl = ctrl.replace(/}\s*$/, endpoints);
  fs.writeFileSync('apps/api/src/modules/operaciones/operaciones.controller.ts', ctrl, 'utf8');
}

// 4. Service
let svc = fs.readFileSync('apps/api/src/modules/operaciones/operaciones.service.ts', 'utf8');
if (!svc.includes('cancelarOrden(')) {
  if (!svc.includes('bcrypt')) {
    svc = svc.replace("import { PrismaService }", "import { PrismaService }\nimport * as bcrypt from 'bcrypt';\nimport { AuditService } from '../audit/audit.service';\nimport { ForbiddenException } from '@nestjs/common';");
    svc = svc.replace(/constructor\(private readonly prisma: PrismaService\) \{\}/, "constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}");
  }

  const logic = `
  private async validarAutorizacion(tx: any, userId: number, pin: string | undefined, permisoRequerido: string): Promise<number> {
    const user = await tx.personal.findUnique({ where: { id: userId }, include: { rol: true } });
    if (!user) throw new ForbiddenException('Usuario no encontrado');
    
    const tienePermiso = user.rol.permisos.includes('*') || user.rol.permisos.includes(permisoRequerido) || user.rol.permisos.includes(permisoRequerido.split(':')[0] + ':*');
    if (tienePermiso) return user.id;

    if (!pin) throw new ForbiddenException('Se requiere PIN de supervisor');
    
    const supervisores = await tx.personal.findMany({
      where: { activo: true, pinAcceso: { not: null } },
      include: { rol: true }
    });

    for (const sup of supervisores) {
      const supTienePermiso = sup.rol.permisos.includes('*') || sup.rol.permisos.includes(permisoRequerido) || sup.rol.permisos.includes(permisoRequerido.split(':')[0] + ':*');
      if (supTienePermiso) {
        const isValid = await bcrypt.compare(pin, sup.pinAcceso);
        if (isValid) return sup.id;
      }
    }
    throw new ForbiddenException('PIN inválido o supervisor sin permisos');
  }

  async cancelarOrden(ordenId: bigint | number, dto: any, userId: number) {
    return this.prisma.withTenant(async (tx) => {
      const id = typeof ordenId === 'string' ? BigInt(ordenId) : ordenId;
      const orden = await tx.orden.findUnique({ where: { id } });
      if (!orden || orden.status === 'cerrada' || orden.status === 'cancelada') {
        throw new ConflictException('Orden no válida para cancelar');
      }

      const autorizadorId = await this.validarAutorizacion(tx, userId, dto.pinSupervisor, 'ordenes:cancelar');
      
      const res = await tx.orden.update({
        where: { id },
        data: { status: 'cancelada' }
      });
      
      if (orden.mesaId) {
        await tx.mesa.update({ where: { id: orden.mesaId }, data: { estado: 'disponible' } });
      }

      await this.audit.record(autorizadorId, 'CANCELAR_ORDEN', 'ordenes', id.toString(), null, { motivo: dto.motivo, solicitadoPor: userId });
      return res;
    });
  }

  async aplicarDescuento(ordenId: bigint | number, dto: any, userId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const id = typeof ordenId === 'string' ? BigInt(ordenId) : ordenId;
      const orden = await tx.orden.findUnique({ where: { id } });
      if (!orden || orden.status === 'cerrada' || orden.status === 'cancelada') {
        throw new ConflictException('Orden no válida para descuento');
      }

      const autorizadorId = await this.validarAutorizacion(tx, userId, dto.pinSupervisor, 'descuentos:autorizar');
      
      const res = await tx.descuento.create({
        data: {
          tenantId,
          ordenId: id,
          tipo: dto.tipo,
          valor: dto.valor,
          motivo: dto.motivo,
          autorizadoPor: autorizadorId
        }
      });

      await this.audit.record(autorizadorId, 'DESCUENTO', 'ordenes', id.toString(), null, { tipo: dto.tipo, valor: dto.valor, motivo: dto.motivo, solicitadoPor: userId });
      return res;
    });
  }
}
`;
  svc = svc.replace(/}\s*$/, logic);
  fs.writeFileSync('apps/api/src/modules/operaciones/operaciones.service.ts', svc, 'utf8');
}