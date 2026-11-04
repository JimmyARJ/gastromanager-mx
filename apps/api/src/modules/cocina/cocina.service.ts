import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeService } from '../realtime/realtime.service';

@Injectable()
export class CocinaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  async getTicketsActivos() {
    return this.prisma.withTenant(async (tx) => {
      return tx.orden.findMany({
        where: {
          estatus: { notIn: ['cerrada', 'cancelada'] },
          detalles: { some: { enviadoACocina: true, estado: { notIn: ['SERVIDO'] } } },
        },
        include: {
          mesa: true,
          detalles: {
            where: { enviadoACocina: true, estado: { notIn: ['SERVIDO'] } },
            include: { producto: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      });
    });
  }

  async updateEstadoDetalle(
    detalleId: bigint | string,
    nuevoEstadoRaw: string,
    personalId: number,
  ) {
    const id = typeof detalleId === 'string' ? BigInt(detalleId) : detalleId;
    const upper = nuevoEstadoRaw.trim().toUpperCase();
    const nuevoEstado = upper === 'ENTREGADO' ? 'SERVIDO' : upper;
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const detalle = await tx.detalleOrden.findUnique({ where: { id } });
      if (!detalle) throw new NotFoundException('DETALLE_NO_ENCONTRADO');

      const data: Prisma.DetalleOrdenUpdateInput = { estado: nuevoEstado };
      const ahora = new Date();

      if (nuevoEstado === 'PREPARANDO' && detalle.estado === 'PENDIENTE') {
        data.horaInicio = ahora;
      } else if (nuevoEstado === 'LISTO' && detalle.estado === 'PREPARANDO') {
        data.horaListo = ahora;
        if (detalle.horaInicio) {
          data.tiempoPreparacion = Math.floor(
            (ahora.getTime() - detalle.horaInicio.getTime()) / 1000,
          );
        }
      }

      const res = await tx.detalleOrden.update({ where: { id }, data });
      return { res, estadoPrevio: detalle.estado, ordenId: detalle.ordenId, tenantId };
    });

    await this.audit.record(
      personalId,
      'CAMBIO_ESTADO',
      'detalles_orden',
      id.toString(),
      null,
      { de: outcome.estadoPrevio, a: nuevoEstado },
      outcome.tenantId,
    );
    this.realtime.emit(outcome.tenantId, 'PLATILLO_ESTADO_ACTUALIZADO', {
      ordenId: outcome.ordenId.toString(),
      detalleId: id.toString(),
      nuevoEstado,
    });
    return outcome.res;
  }

  async bumpRonda(ordenId: string, ronda: number, personalId: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const detalles = await tx.detalleOrden.findMany({
        where: {
          ordenId: BigInt(ordenId),
          ronda,
          estado: { in: ['PENDIENTE', 'PREPARANDO'] },
        },
      });

      const ahora = new Date();
      await tx.detalleOrden.updateMany({
        where: {
          ordenId: BigInt(ordenId),
          ronda,
          estado: { in: ['PENDIENTE', 'PREPARANDO'] },
        },
        data: { estado: 'LISTO', horaListo: ahora },
      });

      return { bumped: detalles.length, tenantId };
    });

    await this.audit.record(
      personalId,
      'BUMP_RONDA',
      'ordenes',
      ordenId,
      null,
      { ronda, cantidad: outcome.bumped },
      outcome.tenantId,
    );
    this.realtime.emit(outcome.tenantId, 'RONDA_LISTA', { ordenId, ronda });
    return { bumped: outcome.bumped };
  }
}
