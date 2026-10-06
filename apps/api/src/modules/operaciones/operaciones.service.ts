import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeService } from '../realtime/realtime.service';
import * as bcrypt from 'bcrypt';
import { CreateOrdenDto, CreatePagoDto } from './dto';
import { calcularOrden } from './domain/pricing';
import { Prisma } from '@prisma/client';
const Decimal = Prisma.Decimal;

@Injectable()
export class OperacionesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly realtime: RealtimeService) {}

  async findAllMesas() {
    return this.prisma.withTenant(async (tx) => {
      return tx.mesa.findMany({
        where: { deletedAt: null },
        include: { zona: true },
        orderBy: { numeroMesa: 'asc' },
      });
    });
  }

  async updateMesaEstado(id: number, estado: string) {
    return this.prisma.withTenant(async (tx) => {
      const mesa = await tx.mesa.findUnique({ where: { id } });
      if (!mesa) throw new NotFoundException('Mesa no encontrada');
      return tx.mesa.update({ where: { id }, data: { estado } });
    });
  }

  async createOrden(dto: CreateOrdenDto, meseroId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      // 1. Validar que exista un turno abierto
      const turno = await tx.turno.findFirst({ where: { tenantId, status: 'abierto' } });
      if (!turno) throw new ConflictException('TURNO_NO_ABIERTO');

      // 2. Traer configuraciÃƒÂ³n de impuestos del restaurante
      const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
      const ivaTasa = (tenant as any)?.ivaTasa || new Decimal(0.16);

      // 3. GeneraciÃƒÂ³n AtÃƒÂ³mica de Folio (Evita colisiones en concurrencia masiva)
      let ultimo = 1;
      const result: any[] = await tx.$queryRaw`
        UPDATE folio_counters SET ultimo = ultimo + 1 WHERE tenant_id = ${tenantId}::uuid RETURNING ultimo
      `;
      if (result.length > 0) {
        ultimo = result[0].ultimo;
      } else {
        await tx.$executeRaw`INSERT INTO folio_counters (tenant_id, ultimo) VALUES (${tenantId}::uuid, 1) ON CONFLICT DO NOTHING`;
        ultimo = 1;
      }
      const folio = `ORD-${ultimo.toString().padStart(6, '0')}`;

      // 4. Validar existencia y disponibilidad real de los productos (confianza 0 en el frontend)
      const productoIds = dto.detalles.map(d => d.productoId);
      const productos = await tx.producto.findMany({ where: { id: { in: productoIds }, disponible: true } });
      if (productos.length !== productoIds.length) {
        throw new BadRequestException('PRODUCTO_NO_DISPONIBLE');
      }
      
      const productoMap = new Map(productos.map(p => [p.id, p]));
      const pricingItems = dto.detalles.map(d => ({
        precioOriginal: productoMap.get(d.productoId)!.precio,
        cantidad: d.cantidad,
        modificadores: d.modificadores || []
      }));

      // 5. Motor MatemÃƒÂ¡tico Puro
      const calc = calcularOrden({ items: pricingItems, ivaIncluido: true, ivaTasa });

      // 6. TransacciÃƒÂ³n final insertando orden y ocupando mesa
      const orden = await tx.orden.create({
        data: {
          tenantId, 
          folio, 
          mesaId: dto.mesaId, 
          meseroId, 
          turnoId: turno.id,
          numComensales: dto.numComensales || 1, 
          estatus: 'abierta',
          subtotal: calc.subtotal, 
          impuestos: calc.impuestos, 
          total: calc.total,
          detalles: {
            create: dto.detalles.map(d => ({
              productoId: d.productoId,
              cantidad: d.cantidad,
              precioUnitario: productoMap.get(d.productoId)!.precio,
              notas: d.notas || null,
              modificadores: d.modificadores || []
            }))
          }
        },
        include: { detalles: { include: { producto: true } }, mesa: true }
      });

      if (dto.mesaId) {
        await tx.mesa.update({ where: { id: dto.mesaId }, data: { estado: 'ocupada' } });
      }

      return orden;
    });
  }

  async findOrden(id: bigint) {
    return this.prisma.withTenant(async (tx) => {
      const orden = await tx.orden.findUnique({
        where: { id },
        include: { detalles: { include: { producto: true } }, pagos: true, mesa: true, mesero: { select: { id: true, nombreCompleto: true } } }
      });
      if (!orden) throw new NotFoundException('Orden no encontrada');
      return orden;
    });
  }

  async findOrdenesByMesa(mesaId: number) {
    return this.prisma.withTenant(async (tx) => {
      return tx.orden.findMany({ where: { mesaId, estatus: 'abierta' }, include: { detalles: { include: { producto: true } } }, orderBy: { createdAt: 'desc' } });
    });
  }

  async addDetalleToOrden(ordenId: bigint, detalles: CreateOrdenDto['detalles']) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({ where: { id: ordenId }, include: { detalles: true } });
      if (!orden) throw new NotFoundException('Orden no encontrada');
      if (orden.estatus !== 'abierta') throw new BadRequestException('ORDEN_CERRADA');

      const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
      const ivaTasa = (tenant as any)?.ivaTasa || new Decimal(0.16);

      const productoIds = detalles.map(d => d.productoId);
      const productos = await tx.producto.findMany({ where: { id: { in: productoIds }, disponible: true } });
      if (productos.length !== productoIds.length) throw new BadRequestException('PRODUCTO_NO_DISPONIBLE');
      const productoMap = new Map(productos.map(p => [p.id, p]));

      for (const d of detalles) {
        await tx.detalleOrden.create({
          data: {
            ordenId, 
            productoId: d.productoId, 
            cantidad: d.cantidad,
            precioUnitario: productoMap.get(d.productoId)!.precio,
            notas: d.notas || null, 
            modificadores: d.modificadores || []
          }
        });
      }

      const todosDetalles = await tx.detalleOrden.findMany({ where: { ordenId } });
      const pricingItems = todosDetalles.map(d => ({
        precioOriginal: d.precioUnitario, cantidad: d.cantidad, modificadores: d.modificadores as any || []
      }));
      const calc = calcularOrden({ items: pricingItems, ivaIncluido: true, ivaTasa });

      return tx.orden.update({
        where: { id: ordenId },
        data: { subtotal: calc.subtotal, impuestos: calc.impuestos, total: calc.total },
        include: { detalles: { include: { producto: true } } }
      });
    });
  }

  async cerrarOrden(ordenId: bigint) {
    return this.prisma.withTenant(async (tx) => {
      // Bloqueo pesimista: Nadie mÃƒÂ¡s puede leer/modificar esta orden hasta que la transacciÃƒÂ³n termine
      const ordenRows: any[] = await tx.$queryRaw`
        SELECT id, estatus, mesa_id FROM ordenes WHERE id = ${ordenId} FOR UPDATE
      `;
      if (ordenRows.length === 0) throw new NotFoundException('Orden no encontrada');
      if (ordenRows[0].estatus === 'cerrada') throw new BadRequestException('La orden ya fue cerrada');

      const ordenCerrada = await tx.orden.update({ where: { id: ordenId }, data: { estatus: 'cerrada', fechaCierre: new Date() } });
      if (ordenRows[0].mesa_id) await tx.mesa.update({ where: { id: ordenRows[0].mesa_id }, data: { estado: 'sucia' } });
      return ordenCerrada;
    });
  }

  async registrarPago(dto: CreatePagoDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      // 1. Idempotencia: Si llega un pago con una clave que ya procesamos, retornamos el pago previo
      if (dto.idempotencyKey) {
        const pagoExistente = await tx.pago.findUnique({ where: { idempotencyKey: dto.idempotencyKey } as any });
        if (pagoExistente) return pagoExistente;
      }

      // 2. Bloqueo de orden: Evitar pagos simultÃƒÂ¡neos sobre la misma orden
      const ordenRows: any[] = await tx.$queryRaw`
        SELECT id, estatus FROM ordenes WHERE id = ${BigInt(dto.ordenId)} FOR UPDATE
      `;
      if (ordenRows.length === 0) throw new NotFoundException('Orden no encontrada');
      if (ordenRows[0].estatus === 'cerrada') throw new BadRequestException('No se pueden registrar pagos en una orden cerrada');

      const pago = await tx.pago.create({ data: {
          tenantId, 
          ordenId: BigInt(dto.ordenId), 
          monto: dto.monto,
          metodoPago: dto.metodoPago, 
          referencia: dto.referencia || null,
          idempotencyKey: dto.idempotencyKey || null
        } as any });

      if (dto.propinaMonto && dto.propinaMonto > 0) {
        const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
        await tx.propina.create({
          data: {
            tenantId, 
            ordenId: BigInt(dto.ordenId), 
            pagoId: pago.id, 
            montoTotal: dto.propinaMonto,
            modoCalculo: 'manual', 
            configSnapshot: tenant?.configPropinas || {}
          }
        });
      }
      return pago;
    });
  }

  async enviarCocina(ordenId: bigint | number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const id = typeof ordenId === 'string' ? BigInt(ordenId) : ordenId;
      const orden = await tx.orden.findUnique({
        where: { id },
        include: { detalles: true }
      });
      if (!orden || orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
        throw new ConflictException('Orden inválida para enviar a cocina');
      }

      // Buscar items no enviados
      const pendientes = orden.detalles.filter(d => !d.horaEnviado);
      if (pendientes.length === 0) return { message: 'No hay items pendientes de enviar', count: 0 };

      // Calcular ronda max
      const enviados = orden.detalles.filter(d => !!d.horaEnviado);
      const maxRonda = enviados.length > 0 ? Math.max(...enviados.map(d => (d as any).ronda)) : 0;
      const nuevaRonda = maxRonda + 1;

      // Actualizar a enviados
      const result = await tx.detalleOrden.updateMany({
        where: { ordenId: id, horaEnviado: null },
        data: { horaEnviado: new Date(), ronda: nuevaRonda, estado: 'PENDIENTE' } as any
      });

      this.realtime.emit(tenantId, 'NUEVA_COMANDA', { ordenId: id.toString(), ronda: nuevaRonda });
      return { message: 'Orden enviada a cocina', itemsEnviados: result.count, ronda: nuevaRonda };
    });
  }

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
      if (!orden || orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
        throw new ConflictException('Orden no válida para cancelar');
      }

      const autorizadorId = await this.validarAutorizacion(tx, userId, dto.pinSupervisor, 'ordenes:cancelar');
      
      const res = await tx.orden.update({
        where: { id },
        data: { estatus: 'cancelada' }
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
      if (!orden || orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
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
