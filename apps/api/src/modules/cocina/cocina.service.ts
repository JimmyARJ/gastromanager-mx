import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeService } from '../realtime/realtime.service';

@Injectable()
export class CocinaService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly realtime: RealtimeService) {}

  async getTicketsActivos() {
    return this.prisma.withTenant(async (tx, tenantId) => {
      // Retorna ordenes con items no servidos
      const ordenes = await tx.orden.findMany({
        where: {
          estatus: { notIn: ['cerrada', 'cancelada'] },
          detalles: { some: { estado: { notIn: ['SERVIDO'] } } }
        },
        include: {
          mesa: true,
          detalles: {
            where: { estado: { notIn: ['SERVIDO'] } },
            include: { producto: true }
          }
        },
        orderBy: { createdAt: 'asc' }
      });
      return ordenes;
    });
  }

  async updateEstadoDetalle(detalleId: bigint | number, nuevoEstado: string, personalId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const id = typeof detalleId === 'string' ? BigInt(detalleId) : detalleId;
      const detalle = await tx.detalleOrden.findUnique({ where: { id } });
      if (!detalle) throw new NotFoundException('Detalle no encontrado');

      const data: any = { estado: nuevoEstado };
      const ahora = new Date();

      if (nuevoEstado === 'PREPARANDO' && detalle.estado === 'PENDIENTE') {
        data.horaInicio = ahora;
      } else if (nuevoEstado === 'LISTO' && detalle.estado === 'PREPARANDO') {
        data.horaListo = ahora;
        if ((detalle as any).horaInicio) {
          data.tiempoPreparacion = Math.floor((ahora.getTime() - (detalle as any).horaInicio.getTime()) / 1000);
        }
      }

      const res = await tx.detalleOrden.update({ where: { id }, data });
      this.audit.record(personalId, 'CAMBIO_ESTADO', 'detalle_ordenes', id.toString(), null, { de: detalle.estado, a: nuevoEstado });
      this.realtime.emit(tenantId, 'PLATILLO_ESTADO_ACTUALIZADO', { ordenId: detalle.ordenId.toString(), detalleId: id.toString(), nuevoEstado });
      return res;
    });
  }

  async bumpRonda(ordenId: string, ronda: number, personalId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      // Marca todos los pendientes/preparando de esta ronda como LISTO
      const detalles = await tx.detalleOrden.findMany({
        where: { ordenId: BigInt(ordenId), ronda, estado: { in: ['PENDIENTE', 'PREPARANDO'] } } as any
      });

      const ahora = new Date();
      await tx.detalleOrden.updateMany({
        where: { ordenId: BigInt(ordenId), ronda, estado: { in: ['PENDIENTE', 'PREPARANDO'] } } as any,
        data: { estado: 'LISTO', horaListo: ahora }
      });
      
      this.audit.record(personalId, 'BUMP_RONDA', 'ordenes', ordenId, null, { ronda, cantidad: detalles.length });
      this.realtime.emit(tenantId, 'RONDA_LISTA', { ordenId, ronda });
      return { bumped: detalles.length };
    });
  }
}
