// operaciones.service.ts — Mesas, Órdenes, Pagos
// Campos del schema:
//   Orden: meseroId, numComensales, estatus, folio (auto), BigInt IDs
//   DetalleOrden: precioUnitario, cantidad, BigInt IDs
//   Pago: metodoPago, monto, BigInt IDs, no tiene 'estado'
//   Propina: montoTotal, modoCalculo, configSnapshot

import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrdenDto, CreatePagoDto } from './dto';

@Injectable()
export class OperacionesService {
  constructor(private readonly prisma: PrismaService) {}

  // ═══════════════════ MESAS ═══════════════════

  async findAllMesas() {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.mesa.findMany({
        where: { deletedAt: null },
        include: { zona: true },
        orderBy: { numeroMesa: 'asc' },
      });
    });
  }

  async updateMesaEstado(id: number, estado: string) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const mesa = await tx.mesa.findUnique({ where: { id } });
      if (!mesa) throw new NotFoundException('Mesa no encontrada');
      return tx.mesa.update({ where: { id }, data: { estado } });
    });
  }

  // ═══════════════════ ÓRDENES ═══════════════════

  private generateFolio(): string {
    const now = new Date();
    const d = now.toISOString().slice(2, 10).replace(/-/g, '');
    const r = Math.floor(Math.random() * 9999).toString().padStart(4, '0');
    return `ORD-${d}-${r}`;
  }

  async createOrden(dto: CreateOrdenDto, meseroId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      // Buscar precios reales
      const productoIds = dto.detalles.map((d) => d.productoId);
      const productos = await tx.producto.findMany({
        where: { id: { in: productoIds } },
      });
      const precioMap = new Map(productos.map((p) => [p.id, Number(p.precio)]));

      let subtotal = 0;
      const detallesData = dto.detalles.map((d) => {
        const precioUnit = precioMap.get(d.productoId) || 0;
        const lineTotal = precioUnit * d.cantidad;
        subtotal += lineTotal;
        return {
          productoId: d.productoId,
          cantidad: d.cantidad,
          precioUnitario: precioUnit,
          notas: d.notas || null,
          modificadores: d.modificadores || [],
        };
      });

      const impuestos = Math.round(subtotal * 0.16 * 100) / 100;
      const total = subtotal + impuestos;

      const orden = await tx.orden.create({
        data: {
          tenantId,
          folio: this.generateFolio(),
          mesaId: dto.mesaId,
          meseroId,
          numComensales: dto.numComensales || 1,
          estatus: 'abierta',
          subtotal,
          impuestos,
          total,
          detalles: { create: detallesData },
        },
        include: { detalles: { include: { producto: true } }, mesa: true },
      });

      await tx.mesa.update({
        where: { id: dto.mesaId },
        data: { estado: 'ocupada' },
      });

      return orden;
    });
  }

  async findOrden(id: bigint) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({
        where: { id },
        include: {
          detalles: { include: { producto: true } },
          pagos: true,
          mesa: true,
          mesero: { select: { id: true, nombreCompleto: true } },
        },
      });
      if (!orden) throw new NotFoundException('Orden no encontrada');
      return orden;
    });
  }

  async findOrdenesByMesa(mesaId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.orden.findMany({
        where: { mesaId, estatus: 'abierta' },
        include: { detalles: { include: { producto: true } } },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async addDetalleToOrden(ordenId: bigint, detalles: CreateOrdenDto['detalles']) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({ where: { id: ordenId } });
      if (!orden) throw new NotFoundException('Orden no encontrada');
      if (orden.estatus !== 'abierta') {
        throw new BadRequestException('La orden no está abierta');
      }

      const productoIds = detalles.map((d) => d.productoId);
      const productos = await tx.producto.findMany({
        where: { id: { in: productoIds } },
      });
      const precioMap = new Map(productos.map((p) => [p.id, Number(p.precio)]));

      for (const d of detalles) {
        const precioUnit = precioMap.get(d.productoId) || 0;
        await tx.detalleOrden.create({
          data: {
            ordenId,
            productoId: d.productoId,
            cantidad: d.cantidad,
            precioUnitario: precioUnit,
            notas: d.notas || null,
            modificadores: d.modificadores || [],
          },
        });
      }

      // Recalcular totales
      const todosDetalles = await tx.detalleOrden.findMany({ where: { ordenId } });
      const nuevoSubtotal = todosDetalles.reduce(
        (sum, d) => sum + Number(d.precioUnitario) * d.cantidad,
        0,
      );
      const impuestos = Math.round(nuevoSubtotal * 0.16 * 100) / 100;

      return tx.orden.update({
        where: { id: ordenId },
        data: { subtotal: nuevoSubtotal, impuestos, total: nuevoSubtotal + impuestos },
        include: { detalles: { include: { producto: true } } },
      });
    });
  }

  async cerrarOrden(ordenId: bigint) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({ where: { id: ordenId } });
      if (!orden) throw new NotFoundException('Orden no encontrada');

      const ordenCerrada = await tx.orden.update({
        where: { id: ordenId },
        data: { estatus: 'cerrada', fechaCierre: new Date() },
      });

      if (orden.mesaId) {
        await tx.mesa.update({
          where: { id: orden.mesaId },
          data: { estado: 'sucia' },
        });
      }

      return ordenCerrada;
    });
  }

  async registrarPago(dto: CreatePagoDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const pago = await tx.pago.create({
        data: {
          tenantId,
          ordenId: BigInt(dto.ordenId),
          monto: dto.monto,
          metodoPago: dto.metodoPago,
          referencia: dto.referencia || null,
        },
      });

      if (dto.propinaMonto && dto.propinaMonto > 0) {
        // Obtener config de propinas del tenant usando su UUID estricto
        const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
        await tx.propina.create({
          data: {
            tenantId,
            ordenId: BigInt(dto.ordenId),
            pagoId: pago.id,
            montoTotal: dto.propinaMonto,
            modoCalculo: 'manual',
            configSnapshot: tenant?.configPropinas || {},
          },
        });
      }

      return pago;
    });
  }
}

