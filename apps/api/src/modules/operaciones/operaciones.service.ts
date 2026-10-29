import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeService } from '../realtime/realtime.service';
import { InventarioService, StockBajoAlert } from '../inventario/inventario.service';
import { ImpresionService } from '../impresion/impresion.service';
import { PrintJob } from '@prisma/client';
import {
  CreateOrdenDto,
  DetalleOrdenItemDto,
  CreatePagoDto,
  CancelarOrdenDto,
  AplicarDescuentoDto,
} from './dto';
import { calcularOrden, PricingModificador } from './domain/pricing';

const Decimal = Prisma.Decimal;

interface FolioRow {
  ultimo: number;
}

interface OrdenLockRow {
  id: bigint;
  estatus: string;
  mesa_id: number | null;
  turno_id: number | null;
  total: Prisma.Decimal;
}

@Injectable()
export class OperacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly inventario: InventarioService,
    private readonly impresion: ImpresionService,
  ) {}

  async findAllMesas() {
    return this.prisma.withTenant(async (tx) => {
      return tx.mesa.findMany({
        where: { deletedAt: null, zona: { activa: true } },
        include: { zona: true },
        orderBy: { numeroMesa: 'asc' },
      });
    });
  }

  async updateMesaEstado(id: number, estado: string) {
    return this.prisma.withTenant(async (tx) => {
      const mesa = await tx.mesa.findUnique({ where: { id } });
      if (!mesa) throw new NotFoundException('MESA_NO_ENCONTRADA');
      return tx.mesa.update({ where: { id }, data: { estado } });
    });
  }

  private async resolveModificadoresCatalogo(
    tx: Prisma.TransactionClient,
    detalles: DetalleOrdenItemDto[],
  ): Promise<Map<number, PricingModificador>> {
    const allIds = Array.from(
      new Set(detalles.flatMap((d) => d.modificadorOpcionIds ?? [])),
    );
    if (allIds.length === 0) {
      return new Map<number, PricingModificador>();
    }

    const opciones = await tx.modificadorOpcion.findMany({
      where: { id: { in: allIds }, activa: true },
    });

    if (opciones.length !== allIds.length) {
      throw new BadRequestException('MODIFICADOR_NO_DISPONIBLE');
    }

    return new Map(
      opciones.map((op) => [
        op.id,
        {
          id: op.id,
          nombre: op.nombre,
          precioExtra: op.precioExtra.toFixed(2),
        },
      ]),
    );
  }

  private parseModificadoresSnapshot(raw: Prisma.JsonValue): PricingModificador[] {
    if (!Array.isArray(raw)) return [];
    const result: PricingModificador[] = [];
    for (const entry of raw) {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const obj = entry as Record<string, Prisma.JsonValue>;
        const nombre = typeof obj.nombre === 'string' ? obj.nombre : '';
        const precioExtra =
          typeof obj.precioExtra === 'string' || typeof obj.precioExtra === 'number'
            ? obj.precioExtra
            : 0;
        result.push({ nombre, precioExtra });
      }
    }
    return result;
  }

  async createOrden(dto: CreateOrdenDto, meseroId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const turno = await tx.turno.findFirst({ where: { tenantId, status: 'abierto' } });
      if (!turno) throw new ConflictException('TURNO_NO_ABIERTO');

      const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
      const ivaTasa = tenant?.ivaTasa ?? new Decimal(0.16);

      const folioRows = await tx.$queryRaw<FolioRow[]>`
        INSERT INTO folio_counters (tenant_id, ultimo)
        VALUES (${tenantId}::uuid, 1)
        ON CONFLICT (tenant_id)
        DO UPDATE SET ultimo = folio_counters.ultimo + 1
        RETURNING ultimo
      `;
      const ultimo = folioRows[0]?.ultimo ?? 1;
      const folio = `ORD-${ultimo.toString().padStart(6, '0')}`;

      const productoIds = Array.from(new Set(dto.detalles.map((d) => d.productoId)));
      const productos = await tx.producto.findMany({
        where: { id: { in: productoIds }, disponible: true, deletedAt: null },
      });
      if (productos.length !== productoIds.length) {
        throw new BadRequestException('PRODUCTO_NO_DISPONIBLE');
      }

      const modMap = await this.resolveModificadoresCatalogo(tx, dto.detalles);
      const productoMap = new Map(productos.map((p) => [p.id, p]));

      const detallesConSnapshot = dto.detalles.map((d) => {
        const prod = productoMap.get(d.productoId)!;
        const mods = (d.modificadorOpcionIds ?? []).map((id) => modMap.get(id)!);
        return {
          productoId: d.productoId,
          cantidad: d.cantidad,
          precioUnitario: prod.precio,
          notas: d.notas ?? null,
          mods,
        };
      });

      const pricingItems = detallesConSnapshot.map((d) => ({
        precioOriginal: d.precioUnitario,
        cantidad: d.cantidad,
        modificadores: d.mods,
      }));

      const calc = calcularOrden({ items: pricingItems, ivaIncluido: true, ivaTasa });

      const orden = await tx.orden.create({
        data: {
          tenantId,
          folio,
          mesaId: dto.mesaId,
          meseroId,
          turnoId: turno.id,
          numComensales: dto.numComensales ?? 1,
          estatus: 'abierta',
          subtotal: calc.subtotal,
          descuento: calc.descuento,
          impuestos: calc.impuestos,
          total: calc.total,
          detalles: {
            create: detallesConSnapshot.map((d) => ({
              productoId: d.productoId,
              cantidad: d.cantidad,
              precioUnitario: d.precioUnitario,
              notas: d.notas,
              modificadores: d.mods.map((m) => ({
                id: m.id ?? null,
                nombre: m.nombre,
                precioExtra: String(m.precioExtra),
              })),
            })),
          },
        },
        include: { detalles: { include: { producto: true } }, mesa: true },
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
        include: {
          detalles: { include: { producto: true } },
          pagos: true,
          descuentos: true,
          mesa: true,
          mesero: { select: { id: true, nombreCompleto: true } },
        },
      });
      if (!orden) throw new NotFoundException('ORDEN_NO_ENCONTRADA');
      return orden;
    });
  }

  async findOrdenesByMesa(mesaId: number) {
    return this.prisma.withTenant(async (tx) => {
      return tx.orden.findMany({
        where: { mesaId, estatus: 'abierta' },
        include: { detalles: { include: { producto: true } }, pagos: true },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async findAllOrdenesAbiertas() {
    return this.prisma.withTenant(async (tx) => {
      return tx.orden.findMany({
        where: { estatus: 'abierta' },
        include: {
          mesa: { include: { zona: true } },
          mesero: { select: { id: true, nombreCompleto: true, username: true } },
          detalles: { include: { producto: true } },
          pagos: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async addDetalleToOrden(ordenId: bigint, detalles: DetalleOrdenItemDto[]) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({
        where: { id: ordenId },
        include: { detalles: true, descuentos: true },
      });
      if (!orden) throw new NotFoundException('ORDEN_NO_ENCONTRADA');
      if (orden.estatus !== 'abierta') throw new BadRequestException('ORDEN_CERRADA');

      const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
      const ivaTasa = tenant?.ivaTasa ?? new Decimal(0.16);

      const productoIds = Array.from(new Set(detalles.map((d) => d.productoId)));
      const productos = await tx.producto.findMany({
        where: { id: { in: productoIds }, disponible: true, deletedAt: null },
      });
      if (productos.length !== productoIds.length) {
        throw new BadRequestException('PRODUCTO_NO_DISPONIBLE');
      }

      const modMap = await this.resolveModificadoresCatalogo(tx, detalles);
      const productoMap = new Map(productos.map((p) => [p.id, p]));

      for (const d of detalles) {
        const mods = (d.modificadorOpcionIds ?? []).map((id) => modMap.get(id)!);
        await tx.detalleOrden.create({
          data: {
            ordenId,
            productoId: d.productoId,
            cantidad: d.cantidad,
            precioUnitario: productoMap.get(d.productoId)!.precio,
            notas: d.notas ?? null,
            modificadores: mods.map((m) => ({
              id: m.id ?? null,
              nombre: m.nombre,
              precioExtra: String(m.precioExtra),
            })),
          },
        });
      }

      const todosDetalles = await tx.detalleOrden.findMany({ where: { ordenId } });
      const pricingItems = todosDetalles.map((d) => ({
        precioOriginal: d.precioUnitario,
        cantidad: d.cantidad,
        modificadores: this.parseModificadoresSnapshot(d.modificadores),
      }));
      const pricingDescuentos = orden.descuentos.map((desc) => ({
        tipo: desc.tipo,
        valor: desc.valor,
      }));
      const calc = calcularOrden({
        items: pricingItems,
        ivaIncluido: true,
        ivaTasa,
        descuentos: pricingDescuentos,
      });

      return tx.orden.update({
        where: { id: ordenId },
        data: {
          subtotal: calc.subtotal,
          descuento: calc.descuento,
          impuestos: calc.impuestos,
          total: calc.total,
        },
        include: { detalles: { include: { producto: true } } },
      });
    });
  }

  async cerrarOrden(ordenId: bigint) {
    return this.prisma.withTenant(async (tx) => {
      const ordenRows = await tx.$queryRaw<OrdenLockRow[]>`
        SELECT id, estatus, mesa_id, turno_id, total FROM ordenes WHERE id = ${ordenId} FOR UPDATE
      `;
      if (ordenRows.length === 0) throw new NotFoundException('ORDEN_NO_ENCONTRADA');
      const locked = ordenRows[0];
      if (locked.estatus === 'cerrada') throw new BadRequestException('ORDEN_YA_CERRADA');
      if (locked.estatus === 'cancelada') throw new BadRequestException('ORDEN_CANCELADA');

      const pagos = await tx.pago.findMany({ where: { ordenId } });
      const totalPagado = pagos.reduce((acc, p) => acc.plus(p.monto), new Decimal(0));
      const totalOrden = new Decimal(locked.total);

      if (totalPagado.lessThan(totalOrden)) {
        throw new BadRequestException('SALDO_PENDIENTE');
      }

      const ordenCerrada = await tx.orden.update({
        where: { id: ordenId },
        data: { estatus: 'cerrada', fechaCierre: new Date() },
      });
      if (locked.mesa_id) {
        await tx.mesa.update({ where: { id: locked.mesa_id }, data: { estado: 'sucia' } });
      }
      return ordenCerrada;
    });
  }

  async registrarPago(dto: CreatePagoDto, userId?: number, headerIdempotencyKey?: string) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const idempotencyKey = dto.idempotencyKey ?? headerIdempotencyKey ?? null;
      if (idempotencyKey) {
        const pagoExistente = await tx.pago.findUnique({
          where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } },
        });
        if (pagoExistente) return pagoExistente;
      }

      const ordenId = BigInt(dto.ordenId);
      const ordenRows = await tx.$queryRaw<OrdenLockRow[]>`
        SELECT id, estatus, mesa_id, turno_id, total FROM ordenes WHERE id = ${ordenId} FOR UPDATE
      `;
      if (ordenRows.length === 0) throw new NotFoundException('ORDEN_NO_ENCONTRADA');
      const locked = ordenRows[0];
      if (locked.estatus !== 'abierta') {
        throw new BadRequestException('ORDEN_CERRADA');
      }

      const pagosPrevios = await tx.pago.findMany({ where: { ordenId } });
      const pagadoAcumulado = pagosPrevios.reduce((acc, p) => acc.plus(p.monto), new Decimal(0));
      const saldoPendiente = new Decimal(locked.total).minus(pagadoAcumulado);
      const montoNuevo = new Decimal(dto.monto);

      if (montoNuevo.greaterThan(saldoPendiente)) {
        throw new BadRequestException('MONTO_EXCEDE_SALDO');
      }

      const pago = await tx.pago.create({
        data: {
          tenantId,
          ordenId,
          turnoId: locked.turno_id,
          createdBy: userId ?? null,
          monto: montoNuevo,
          metodoPago: dto.metodoPago,
          referencia: dto.referencia ?? null,
          idempotencyKey,
        },
      });

      if (dto.propinaMonto && dto.propinaMonto > 0) {
        const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
        await tx.propina.create({
          data: {
            tenantId,
            ordenId,
            pagoId: pago.id,
            montoTotal: new Decimal(dto.propinaMonto),
            modoCalculo: 'manual',
            configSnapshot: tenant?.configPropinas ?? {},
          },
        });
      }
      return pago;
    });
  }

  async enviarCocina(ordenId: bigint | string) {
    const id = typeof ordenId === 'string' ? BigInt(ordenId) : ordenId;
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({
        where: { id },
        include: { detalles: true },
      });
      if (!orden || orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
        throw new ConflictException('ORDEN_INVALIDA_COCINA');
      }

      const pendientes = orden.detalles.filter((d) => !d.horaEnviado);
      if (pendientes.length === 0) {
        return {
          emitted: false as const,
          tenantId,
          count: 0,
          ronda: 0,
          alerts: [] as StockBajoAlert[],
          printJobs: [] as PrintJob[],
        };
      }

      const enviados = orden.detalles.filter((d) => Boolean(d.horaEnviado));
      const maxRonda = enviados.length > 0 ? Math.max(...enviados.map((d) => d.ronda)) : 0;
      const nuevaRonda = maxRonda + 1;

      const result = await tx.detalleOrden.updateMany({
        where: { ordenId: id, horaEnviado: null },
        data: {
          enviadoACocina: true,
          horaEnviado: new Date(),
          ronda: nuevaRonda,
          estado: 'PENDIENTE',
        },
      });

      const alerts = await this.inventario.consumirRecetasOrdenEnTx(
        tx,
        tenantId,
        id,
        orden.folio,
        nuevaRonda,
        pendientes.map((d) => ({
          id: d.id,
          productoId: d.productoId,
          cantidad: d.cantidad,
        })),
        orden.meseroId,
      );

      const printJobs = await this.impresion.encolarComandaEnTx(
        tx,
        tenantId,
        id,
        nuevaRonda,
      );

      return {
        emitted: true as const,
        tenantId,
        count: result.count,
        ronda: nuevaRonda,
        alerts,
        printJobs,
      };
    });

    if (!outcome.emitted) {
      return { message: 'No hay items pendientes de enviar', count: 0, printJobs: [] };
    }

    // Emitir SSE estrictamente DESPUÉS del commit de la transacción
    this.realtime.emit(outcome.tenantId, 'NUEVA_COMANDA', {
      ordenId: id.toString(),
      ronda: outcome.ronda,
    });

    this.impresion.emitirEventosJobsCreados(outcome.tenantId, outcome.printJobs);

    for (const alert of outcome.alerts) {
      this.realtime.emit(outcome.tenantId, 'inventario.stock_bajo', {
        insumoId: alert.insumoId,
        nombre: alert.nombre,
        unidadMedida: alert.unidadMedida,
        stockActual: alert.stockActual,
        stockMinimo: alert.stockMinimo,
      });
    }

    return {
      message: 'Orden enviada a cocina',
      itemsEnviados: outcome.count,
      ronda: outcome.ronda,
      alertasStockBajo: outcome.alerts,
      printJobs: outcome.printJobs,
    };
  }

  private tienePermisoEnLista(permisosJson: Prisma.JsonValue, permisoRequerido: string): boolean {
    if (!Array.isArray(permisosJson)) return false;
    const perms = permisosJson.filter((p): p is string => typeof p === 'string');
    const prefix = `${permisoRequerido.split(':')[0]}:*`;
    return perms.includes('*') || perms.includes(permisoRequerido) || perms.includes(prefix);
  }

  private async validarAutorizacion(
    tx: Prisma.TransactionClient,
    userId: number,
    pin: string | undefined,
    permisoRequerido: string,
  ): Promise<number> {
    const user = await tx.personal.findUnique({ where: { id: userId }, include: { rol: true } });
    if (!user) throw new ForbiddenException('USUARIO_NO_ENCONTRADO');

    if (this.tienePermisoEnLista(user.rol.permisos, permisoRequerido)) {
      return user.id;
    }

    if (!pin) throw new ForbiddenException('PIN_SUPERVISOR_REQUERIDO');

    const ahora = new Date();
    const supervisores = await tx.personal.findMany({
      where: {
        activo: true,
        deletedAt: null,
        pinAcceso: { not: null },
        OR: [{ bloqueadoHasta: null }, { bloqueadoHasta: { lte: ahora } }],
      },
      include: { rol: true },
    });

    for (const sup of supervisores) {
      if (sup.pinAcceso && this.tienePermisoEnLista(sup.rol.permisos, permisoRequerido)) {
        const isValid = await bcrypt.compare(pin, sup.pinAcceso);
        if (isValid) {
          if (sup.intentosFallidos > 0 || sup.bloqueadoHasta) {
            await tx.personal.update({
              where: { id: sup.id },
              data: { intentosFallidos: 0, bloqueadoHasta: null },
            });
          }
          return sup.id;
        }
      }
    }

    throw new ForbiddenException('PIN_SUPERVISOR_INVALIDO');
  }

  async cancelarOrden(ordenId: bigint | string, dto: CancelarOrdenDto, userId: number) {
    const id = typeof ordenId === 'string' ? BigInt(ordenId) : ordenId;
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({
        where: { id },
        include: { detalles: true },
      });
      if (!orden || orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
        throw new ConflictException('ORDEN_NO_CANCELABLE');
      }

      const pagosCount = await tx.pago.count({ where: { ordenId: id } });
      if (pagosCount > 0) {
        throw new ConflictException('ORDEN_CON_PAGOS');
      }

      const autorizadorId = await this.validarAutorizacion(
        tx,
        userId,
        dto.pinSupervisor,
        'ordenes:cancelar',
      );

      await this.inventario.procesarCancelacionOrdenEnTx(
        tx,
        tenantId,
        id,
        orden.folio,
        orden.detalles.map((d) => ({
          id: d.id,
          productoId: d.productoId,
          cantidad: d.cantidad,
          enviadoACocina: d.enviadoACocina,
          estado: d.estado,
        })),
        dto.motivo,
        autorizadorId,
      );

      const res = await tx.orden.update({
        where: { id },
        data: {
          estatus: 'cancelada',
          canceladaPor: autorizadorId,
          motivoCancelacion: dto.motivo,
        },
      });

      if (orden.mesaId) {
        await tx.mesa.update({ where: { id: orden.mesaId }, data: { estado: 'disponible' } });
      }

      return { res, autorizadorId, tenantId };
    });

    await this.audit.record(
      outcome.autorizadorId,
      'CANCELAR_ORDEN',
      'ordenes',
      id.toString(),
      null,
      { motivo: dto.motivo, solicitadoPor: userId },
      outcome.tenantId,
    );
    return outcome.res;
  }

  async aplicarDescuento(ordenId: bigint | string, dto: AplicarDescuentoDto, userId: number) {
    const id = typeof ordenId === 'string' ? BigInt(ordenId) : ordenId;
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({
        where: { id },
        include: { detalles: true, descuentos: true },
      });
      if (!orden || orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
        throw new ConflictException('ORDEN_INVALIDA_DESCUENTO');
      }

      const autorizadorId = await this.validarAutorizacion(
        tx,
        userId,
        dto.pinSupervisor,
        'descuentos:autorizar',
      );

      const descuentoCreado = await tx.descuento.create({
        data: {
          tenantId,
          ordenId: id,
          tipo: dto.tipo,
          valor: new Decimal(dto.valor),
          motivo: dto.motivo,
          autorizadoPor: autorizadorId,
        },
      });

      const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
      const ivaTasa = tenant?.ivaTasa ?? new Decimal(0.16);

      const pricingItems = orden.detalles.map((d) => ({
        precioOriginal: d.precioUnitario,
        cantidad: d.cantidad,
        modificadores: this.parseModificadoresSnapshot(d.modificadores),
      }));

      const todosDescuentos = [
        ...orden.descuentos.map((desc) => ({ tipo: desc.tipo, valor: desc.valor })),
        { tipo: descuentoCreado.tipo, valor: descuentoCreado.valor },
      ];

      const calc = calcularOrden({
        items: pricingItems,
        ivaIncluido: true,
        ivaTasa,
        descuentos: todosDescuentos,
      });

      await tx.orden.update({
        where: { id },
        data: {
          subtotal: calc.subtotal,
          descuento: calc.descuento,
          impuestos: calc.impuestos,
          total: calc.total,
        },
      });

      return { descuentoCreado, autorizadorId, tenantId };
    });

    await this.audit.record(
      outcome.autorizadorId,
      'DESCUENTO',
      'ordenes',
      id.toString(),
      null,
      {
        tipo: dto.tipo,
        valor: dto.valor,
        motivo: dto.motivo,
        solicitadoPor: userId,
      },
      outcome.tenantId,
    );
    return outcome.descuentoCreado;
  }
}
