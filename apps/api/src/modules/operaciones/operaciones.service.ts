import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnprocessableEntityException,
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
  SyncOfflineMutationDto,
  SyncOfflineDetalleDto,
  ResolverOrdenRevisionDto,
} from './dto';
import {
  calcularOrden,
  PricingModificador,
  verificarPrecioOfflineReproducible,
} from './domain/pricing';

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

  private async recalcularTotalesOrdenEnTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    ordenId: bigint,
  ) {
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
    const ivaTasa = tenant?.ivaTasa ?? new Decimal(0.16);
    const todosDetalles = await tx.detalleOrden.findMany({ where: { ordenId } });
    const descuentos = await tx.descuento.findMany({ where: { ordenId } });

    const pricingItems = todosDetalles.map((d) => ({
      precioOriginal: d.precioUnitario,
      cantidad: d.cantidad,
      modificadores: this.parseModificadoresSnapshot(d.modificadores),
    }));
    const pricingDescuentos = descuentos.map((desc) => ({
      tipo: desc.tipo,
      valor: desc.valor,
    }));

    return calcularOrden({
      items: pricingItems,
      ivaIncluido: true,
      ivaTasa,
      descuentos: pricingDescuentos,
    });
  }

  private async resolverPreciosDetallesOfflineEnTx(
    tx: Prisma.TransactionClient,
    detalles: SyncOfflineDetalleDto[],
    catalogoVersionOrden?: number,
    fechaOrdenOffline?: string,
  ): Promise<{
    itemsResueltos: Array<{
      clientLineUuid: string;
      productoId: number;
      nombreProducto: string;
      cantidad: number;
      precioUnitarioFinal: Prisma.Decimal;
      notas: string | null;
      mods: PricingModificador[];
    }>;
    discrepancias: string[];
  }> {
    const productoIds = Array.from(new Set(detalles.map((d) => d.productoId)));
    const productos = await tx.producto.findMany({
      where: { id: { in: productoIds }, deletedAt: null },
      include: { precioHistorial: true },
    });
    if (productos.length !== productoIds.length) {
      throw new UnprocessableEntityException('PRODUCTO_OFFLINE_INEXISTENTE');
    }

    const modMap = await this.resolveModificadoresCatalogo(
      tx,
      detalles.map((d) => ({
        productoId: d.productoId,
        cantidad: d.cantidad,
        notas: d.notas,
        modificadorOpcionIds: d.modificadorOpcionIds,
      })),
    );
    const productoMap = new Map(productos.map((p) => [p.id, p]));
    const discrepancias: string[] = [];

    const itemsResueltos = detalles.map((d) => {
      const prod = productoMap.get(d.productoId)!;
      const mods = (d.modificadorOpcionIds ?? []).map((id) => modMap.get(id)!);
      let precioUnitarioFinal = prod.precio;

      if (d.precioUnitarioCobrado !== undefined && d.precioUnitarioCobrado !== '') {
        const verificacion = verificarPrecioOfflineReproducible({
          precioCobrado: d.precioUnitarioCobrado,
          precioActualCatalogo: prod.precio.toFixed(2),
          catalogoVersionOrden,
          fechaOrdenOffline,
          historial: prod.precioHistorial.map((h) => ({
            precio: h.precio.toFixed(2),
            catalogoVersion: h.catalogoVersion,
            vigenteDesde: h.vigenteDesde,
            vigenteHasta: h.vigenteHasta,
          })),
        });

        // Nunca se modifica en silencio un monto ya cobrado: se respeta el precio cobrado
        // y si no es reproducible en el historial, se marca para revisión del gerente.
        precioUnitarioFinal = new Decimal(d.precioUnitarioCobrado).toDecimalPlaces(
          2,
          Decimal.ROUND_HALF_UP,
        );
        if (!verificacion.reproducible) {
          discrepancias.push(
            `Precio no reproducible en "${prod.nombre}": cobrado offline $${precioUnitarioFinal.toFixed(2)} vs catálogo actual $${prod.precio.toFixed(2)}`,
          );
        }
      }

      return {
        clientLineUuid: d.clientLineUuid,
        productoId: d.productoId,
        nombreProducto: prod.nombre,
        cantidad: d.cantidad,
        precioUnitarioFinal,
        notas: d.notas ?? null,
        mods,
      };
    });

    return { itemsResueltos, discrepancias };
  }

  async sincronizarMutacionOffline(dto: SyncOfflineMutationDto, userId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const mutacionPrevia = await tx.offlineMutacion.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
      });
      if (mutacionPrevia) {
        return mutacionPrevia.respuesta as Record<string, unknown>;
      }

      const turno = await tx.turno.findFirst({ where: { tenantId, status: 'abierto' } });
      let orden = await tx.orden.findUnique({
        where: {
          tenantId_clientUuid: {
            tenantId,
            clientUuid: dto.clientOrderUuid,
          },
        },
        include: { detalles: true, pagos: true, descuentos: true },
      });

      let estatusMutacion: 'APLICADA' | 'REQUIERE_REVISION' | 'CONFLICTO' = 'APLICADA';
      let advertencia: string | null = null;

      if (dto.type === 'CREATE_ORDEN') {
        const detallesInput = dto.detalles ?? [];
        const { itemsResueltos, discrepancias } =
          await this.resolverPreciosDetallesOfflineEnTx(
            tx,
            detallesInput,
            dto.catalogoVersion,
            dto.fechaOrdenOffline,
          );

        if (!orden) {
          const folioRows = await tx.$queryRaw<FolioRow[]>`
            INSERT INTO folio_counters (tenant_id, ultimo)
            VALUES (${tenantId}::uuid, 1)
            ON CONFLICT (tenant_id)
            DO UPDATE SET ultimo = folio_counters.ultimo + 1
            RETURNING ultimo
          `;
          const ultimo = folioRows[0]?.ultimo ?? 1;
          const folio = `ORD-${ultimo.toString().padStart(6, '0')}`;

          const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
          const ivaTasa = tenant?.ivaTasa ?? new Decimal(0.16);
          const calc = calcularOrden({
            items: itemsResueltos.map((it) => ({
              precioOriginal: it.precioUnitarioFinal,
              cantidad: it.cantidad,
              modificadores: it.mods,
            })),
            ivaIncluido: true,
            ivaTasa,
          });

          const estatusInicial =
            discrepancias.length > 0 ? 'REQUIERE_REVISION' : 'abierta';
          if (discrepancias.length > 0) {
            estatusMutacion = 'REQUIERE_REVISION';
            advertencia = discrepancias.join(' | ');
          }

          orden = await tx.orden.create({
            data: {
              tenantId,
              folio,
              clientUuid: dto.clientOrderUuid,
              folioProvisional: dto.folioProvisional ?? null,
              motivoRevision: discrepancias.length > 0 ? discrepancias.join(' | ') : null,
              mesaId: dto.mesaId ?? null,
              meseroId: userId,
              turnoId: turno?.id ?? null,
              numComensales: dto.numComensales ?? 1,
              estatus: estatusInicial,
              subtotal: calc.subtotal,
              descuento: calc.descuento,
              impuestos: calc.impuestos,
              total: calc.total,
              detalles: {
                create: itemsResueltos.map((it) => ({
                  clientUuid: it.clientLineUuid,
                  version: 1,
                  productoId: it.productoId,
                  cantidad: it.cantidad,
                  precioUnitario: it.precioUnitarioFinal,
                  notas: it.notas,
                  modificadores: it.mods.map((m) => ({
                    id: m.id ?? null,
                    nombre: m.nombre,
                    precioExtra: String(m.precioExtra),
                  })),
                })),
              },
            },
            include: { detalles: true, pagos: true, descuentos: true },
          });

          if (dto.mesaId) {
            await tx.mesa.update({
              where: { id: dto.mesaId },
              data: { estado: 'ocupada' },
            });
          }
        } else {
          // Si la orden ya existía (ej. creada por otro dispositivo o reintento), fusionar renglones nuevos
          for (const it of itemsResueltos) {
            const yaExiste = orden.detalles.some(
              (d) => d.clientUuid === it.clientLineUuid,
            );
            if (!yaExiste) {
              await tx.detalleOrden.create({
                data: {
                  ordenId: orden.id,
                  clientUuid: it.clientLineUuid,
                  version: 1,
                  productoId: it.productoId,
                  cantidad: it.cantidad,
                  precioUnitario: it.precioUnitarioFinal,
                  notas: it.notas,
                  modificadores: it.mods.map((m) => ({
                    id: m.id ?? null,
                    nombre: m.nombre,
                    precioExtra: String(m.precioExtra),
                  })),
                },
              });
            }
          }
          const calc = await this.recalcularTotalesOrdenEnTx(tx, tenantId, orden.id);
          orden = await tx.orden.update({
            where: { id: orden.id },
            data: {
              subtotal: calc.subtotal,
              descuento: calc.descuento,
              impuestos: calc.impuestos,
              total: calc.total,
            },
            include: { detalles: true, pagos: true, descuentos: true },
          });
        }
      } else if (dto.type === 'ADD_ITEMS') {
        if (!orden) {
          throw new NotFoundException('ORDEN_OFFLINE_NO_ENCONTRADA');
        }
        const detallesInput = dto.detalles ?? [];
        const { itemsResueltos, discrepancias } =
          await this.resolverPreciosDetallesOfflineEnTx(
            tx,
            detallesInput,
            dto.catalogoVersion,
            dto.fechaOrdenOffline,
          );

        if (orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
          const msgConflicto =
            'CONFLICTO_ORDEN_CERRADA: Se recibieron renglones adicionales offline cuando la orden ya había sido cerrada en el servidor.';
          estatusMutacion = 'REQUIERE_REVISION';
          advertencia = msgConflicto;
          orden = await tx.orden.update({
            where: { id: orden.id },
            data: {
              estatus: 'REQUIERE_REVISION',
              motivoRevision: orden.motivoRevision
                ? `${orden.motivoRevision} | ${msgConflicto}`
                : msgConflicto,
            },
            include: { detalles: true, pagos: true, descuentos: true },
          });
        } else {
          for (const it of itemsResueltos) {
            const yaExiste = orden.detalles.some(
              (d) => d.clientUuid === it.clientLineUuid,
            );
            if (!yaExiste) {
              await tx.detalleOrden.create({
                data: {
                  ordenId: orden.id,
                  clientUuid: it.clientLineUuid,
                  version: 1,
                  productoId: it.productoId,
                  cantidad: it.cantidad,
                  precioUnitario: it.precioUnitarioFinal,
                  notas: it.notas,
                  modificadores: it.mods.map((m) => ({
                    id: m.id ?? null,
                    nombre: m.nombre,
                    precioExtra: String(m.precioExtra),
                  })),
                },
              });
            }
          }
          const calc = await this.recalcularTotalesOrdenEnTx(tx, tenantId, orden.id);
          const nuevoEstatus =
            discrepancias.length > 0 ? 'REQUIERE_REVISION' : orden.estatus;
          if (discrepancias.length > 0) {
            estatusMutacion = 'REQUIERE_REVISION';
            advertencia = discrepancias.join(' | ');
          }
          orden = await tx.orden.update({
            where: { id: orden.id },
            data: {
              estatus: nuevoEstatus,
              motivoRevision:
                discrepancias.length > 0
                  ? [orden.motivoRevision, ...discrepancias].filter(Boolean).join(' | ')
                  : orden.motivoRevision,
              subtotal: calc.subtotal,
              descuento: calc.descuento,
              impuestos: calc.impuestos,
              total: calc.total,
            },
            include: { detalles: true, pagos: true, descuentos: true },
          });
        }
      } else if (dto.type === 'UPDATE_ITEM') {
        if (!orden) {
          throw new NotFoundException('ORDEN_OFFLINE_NO_ENCONTRADA');
        }
        if (orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
          const msgConflicto =
            'CONFLICTO_ORDEN_CERRADA: Intento de editar renglón offline en orden ya cerrada.';
          estatusMutacion = 'REQUIERE_REVISION';
          advertencia = msgConflicto;
          orden = await tx.orden.update({
            where: { id: orden.id },
            data: {
              estatus: 'REQUIERE_REVISION',
              motivoRevision: orden.motivoRevision
                ? `${orden.motivoRevision} | ${msgConflicto}`
                : msgConflicto,
            },
            include: { detalles: true, pagos: true, descuentos: true },
          });
        } else {
          for (const d of dto.detalles ?? []) {
            const lineaExistente = orden.detalles.find(
              (det) => det.clientUuid === d.clientLineUuid,
            );
            if (!lineaExistente) continue;

            // Regla: un mismo renglón editado en dos dispositivos gana el primero en llegar, con aviso
            const expectedVersion = d.expectedVersion ?? 1;
            if (lineaExistente.version > expectedVersion) {
              estatusMutacion = 'CONFLICTO';
              advertencia =
                'CONFLICTO_RENGLON_GANO_PRIMERO: El renglón ya fue editado por otro dispositivo; se conservó el primer cambio recibido.';
            } else {
              await tx.detalleOrden.update({
                where: { id: lineaExistente.id },
                data: {
                  cantidad: d.cantidad,
                  notas: d.notas ?? lineaExistente.notas,
                  version: { increment: 1 },
                },
              });
            }
          }
          const calc = await this.recalcularTotalesOrdenEnTx(tx, tenantId, orden.id);
          orden = await tx.orden.update({
            where: { id: orden.id },
            data: {
              subtotal: calc.subtotal,
              descuento: calc.descuento,
              impuestos: calc.impuestos,
              total: calc.total,
            },
            include: { detalles: true, pagos: true, descuentos: true },
          });
        }
      } else if (dto.type === 'ENVIAR_COCINA') {
        if (!orden) {
          throw new NotFoundException('ORDEN_OFFLINE_NO_ENCONTRADA');
        }
        const pendientes = orden.detalles.filter((d) => !d.horaEnviado);
        if (pendientes.length > 0) {
          const enviados = orden.detalles.filter((d) => Boolean(d.horaEnviado));
          const maxRonda =
            enviados.length > 0 ? Math.max(...enviados.map((d) => d.ronda)) : 0;
          const nuevaRonda = maxRonda + 1;

          await tx.detalleOrden.updateMany({
            where: { ordenId: orden.id, horaEnviado: null },
            data: {
              enviadoACocina: true,
              horaEnviado: new Date(),
              ronda: nuevaRonda,
              estado: 'PENDIENTE',
            },
          });

          await this.inventario.consumirRecetasOrdenEnTx(
            tx,
            tenantId,
            orden.id,
            orden.folio,
            nuevaRonda,
            pendientes.map((d) => ({
              id: d.id,
              productoId: d.productoId,
              cantidad: d.cantidad,
            })),
            orden.meseroId,
          );

          await this.impresion.encolarComandaEnTx(tx, tenantId, orden.id, nuevaRonda);
          orden = await tx.orden.findUnique({
            where: { id: orden.id },
            include: { detalles: true, pagos: true, descuentos: true },
          });
        }
      } else if (dto.type === 'REGISTRAR_PAGO') {
        if (!orden) {
          throw new NotFoundException('ORDEN_OFFLINE_NO_ENCONTRADA');
        }
        if (!dto.pago) {
          throw new BadRequestException('DATOS_PAGO_REQUERIDOS');
        }
        if (dto.pago.metodoPago !== 'efectivo') {
          throw new UnprocessableEntityException('METODO_PAGO_NO_PERMITIDO_OFFLINE');
        }

        const montoCobrado = new Decimal(dto.pago.monto).toDecimalPlaces(
          2,
          Decimal.ROUND_HALF_UP,
        );
        const pagoExistente = await tx.pago.findUnique({
          where: {
            tenantId_idempotencyKey: {
              tenantId,
              idempotencyKey: dto.idempotencyKey,
            },
          },
        });

        if (!pagoExistente) {
          // Nunca se pierde ni se altera un cobro en efectivo ya recibido
          const pagoCreado = await tx.pago.create({
            data: {
              tenantId,
              ordenId: orden.id,
              turnoId: orden.turnoId ?? turno?.id ?? null,
              createdBy: userId,
              monto: montoCobrado,
              metodoPago: 'efectivo',
              referencia: dto.pago.referencia ?? 'OFFLINE_SYNC',
              idempotencyKey: dto.idempotencyKey,
            },
          });

          if (dto.pago.propinaMonto && dto.pago.propinaMonto > 0) {
            const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
            await tx.propina.create({
              data: {
                tenantId,
                ordenId: orden.id,
                pagoId: pagoCreado.id,
                montoTotal: new Decimal(dto.pago.propinaMonto).toDecimalPlaces(2),
                modoCalculo: 'manual',
                configSnapshot: tenant?.configPropinas ?? {},
              },
            });
          }
        }

        const todosPagos = await tx.pago.findMany({ where: { ordenId: orden.id } });
        const totalCobradoAcum = todosPagos.reduce(
          (acc, p) => acc.plus(p.monto),
          new Decimal(0),
        );

        let motivoExtra: string | null = null;
        if (orden.estatus === 'cerrada' || orden.estatus === 'cancelada') {
          motivoExtra =
            'CONFLICTO_ORDEN_CERRADA: Se registró un cobro en efectivo offline para una orden que ya figuraba cerrada en el servidor.';
        } else if (!totalCobradoAcum.equals(orden.total)) {
          motivoExtra = `Discrepancia en monto cobrado offline ($${totalCobradoAcum.toFixed(2)}) vs total calculado en servidor ($${orden.total.toFixed(2)}).`;
        }

        if (motivoExtra) {
          estatusMutacion = 'REQUIERE_REVISION';
          advertencia = motivoExtra;
          orden = await tx.orden.update({
            where: { id: orden.id },
            data: {
              estatus: 'REQUIERE_REVISION',
              motivoRevision: [orden.motivoRevision, motivoExtra]
                .filter(Boolean)
                .join(' | '),
            },
            include: { detalles: true, pagos: true, descuentos: true },
          });
        } else {
          orden = await tx.orden.findUnique({
            where: { id: orden.id },
            include: { detalles: true, pagos: true, descuentos: true },
          });
        }
      } else if (dto.type === 'CERRAR_ORDEN') {
        if (!orden) {
          throw new NotFoundException('ORDEN_OFFLINE_NO_ENCONTRADA');
        }
        const nuevoEstatus =
          orden.estatus === 'REQUIERE_REVISION' ? 'REQUIERE_REVISION' : 'cerrada';
        if (nuevoEstatus === 'REQUIERE_REVISION') {
          estatusMutacion = 'REQUIERE_REVISION';
          advertencia = orden.motivoRevision ?? 'Orden requiere revisión de gerencia.';
        }
        orden = await tx.orden.update({
          where: { id: orden.id },
          data: {
            estatus: nuevoEstatus,
            fechaCierre: orden.fechaCierre ?? new Date(),
          },
          include: { detalles: true, pagos: true, descuentos: true },
        });
        if (orden.mesaId) {
          await tx.mesa.update({
            where: { id: orden.mesaId },
            data: { estado: 'sucia' },
          });
        }
      }

      const respuestaPayload = {
        ok: true,
        idempotencyKey: dto.idempotencyKey,
        clientOrderUuid: dto.clientOrderUuid,
        folioProvisional: orden?.folioProvisional ?? dto.folioProvisional ?? null,
        serverOrderId: orden?.id.toString() ?? null,
        serverFolio: orden?.folio ?? null,
        estatusOrden: orden?.estatus ?? null,
        estatusMutacion,
        advertencia,
        motivoRevision: orden?.motivoRevision ?? null,
        total: orden?.total.toFixed(2) ?? '0.00',
      };

      await tx.offlineMutacion.create({
        data: {
          tenantId,
          idempotencyKey: dto.idempotencyKey,
          clientOrdenUuid: dto.clientOrderUuid,
          ordenId: orden?.id ?? null,
          tipo: dto.type,
          estatus: estatusMutacion,
          advertencia,
          respuesta: respuestaPayload,
        },
      });

      return respuestaPayload;
    });
  }

  async listarOrdenesRequiereRevision() {
    return this.prisma.withTenant(async (tx) => {
      const ordenes = await tx.orden.findMany({
        where: { estatus: 'REQUIERE_REVISION' },
        include: {
          mesa: true,
          mesero: { select: { id: true, nombreCompleto: true, username: true } },
          detalles: { include: { producto: true } },
          pagos: true,
        },
        orderBy: { updatedAt: 'desc' },
      });

      const mutacionesConflicto = await tx.offlineMutacion.findMany({
        where: {
          estatus: { in: ['REQUIERE_REVISION', 'CONFLICTO'] },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });

      return {
        ordenes: ordenes.map((o) => ({
          id: o.id.toString(),
          folio: o.folio,
          folioProvisional: o.folioProvisional,
          clientUuid: o.clientUuid,
          estatus: o.estatus,
          motivoRevision: o.motivoRevision,
          subtotal: o.subtotal.toFixed(2),
          impuestos: o.impuestos.toFixed(2),
          total: o.total.toFixed(2),
          totalPagado: o.pagos
            .reduce((acc, p) => acc.plus(p.monto), new Decimal(0))
            .toFixed(2),
          mesa: o.mesa ? o.mesa.numeroMesa : 'Para llevar',
          mesero: o.mesero.nombreCompleto,
          createdAt: o.createdAt,
          detalles: o.detalles.map((d) => ({
            id: d.id.toString(),
            nombre: d.producto.nombre,
            cantidad: d.cantidad,
            precioUnitario: d.precioUnitario.toFixed(2),
          })),
        })),
        mutacionesConflicto,
      };
    });
  }

  async resolverOrdenRevision(
    ordenId: bigint | string,
    dto: ResolverOrdenRevisionDto,
    userId: number,
  ) {
    const id = typeof ordenId === 'string' ? BigInt(ordenId) : ordenId;
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const orden = await tx.orden.findUnique({
        where: { id },
        include: { pagos: true },
      });
      if (!orden) throw new NotFoundException('ORDEN_NO_ENCONTRADA');
      if (orden.estatus !== 'REQUIERE_REVISION') {
        throw new BadRequestException('ORDEN_NO_REQUIERE_REVISION');
      }

      const totalPagado = orden.pagos.reduce(
        (acc, p) => acc.plus(p.monto),
        new Decimal(0),
      );

      let dataUpdate: Prisma.OrdenUpdateInput = {
        estatus: 'cerrada',
        fechaCierre: orden.fechaCierre ?? new Date(),
        motivoRevision: `[RESUELTO (${dto.accion})]: ${dto.notasGerente} | Anterior: ${orden.motivoRevision ?? ''}`,
      };

      if (dto.accion === 'APROBAR_COBRO_OFFLINE' && totalPagado.greaterThan(0)) {
        const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
        const ivaTasa = tenant?.ivaTasa ?? new Decimal(0.16);
        const subtotal = totalPagado
          .dividedBy(ivaTasa.plus(1))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const impuestos = totalPagado.minus(subtotal);
        dataUpdate = {
          ...dataUpdate,
          subtotal,
          impuestos,
          total: totalPagado,
        };
      }

      const actualizada = await tx.orden.update({
        where: { id },
        data: dataUpdate,
      });

      return { actualizada, tenantId, previoMotivo: orden.motivoRevision };
    });

    await this.audit.record(
      userId,
      'RESOLVER_OFFLINE',
      'ordenes',
      id.toString(),
      { estatus: 'REQUIERE_REVISION', motivoRevision: outcome.previoMotivo },
      { accion: dto.accion, notasGerente: dto.notasGerente },
      outcome.tenantId,
    );

    return outcome.actualizada;
  }
}
