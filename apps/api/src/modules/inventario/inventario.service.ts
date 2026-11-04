import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeService } from '../realtime/realtime.service';
import {
  CreateInsumoDto,
  UpdateInsumoDto,
  ImportInsumosCsvDto,
  CreateProveedorDto,
  UpdateProveedorDto,
  CreateCompraDto,
  RegistrarMermaDto,
  RegistrarAjusteDto,
  RegistrarConteoFisicoDto,
  UpsertRecetaDto,
  UNIDADES_INSUMO,
  UnidadInsumo,
} from './dto/inventario.dto';
import {
  calcularCostoPromedioPonderado,
  calcularConsumoEfectivoReceta,
  calcularFoodCostProducto,
  planificarConteoFisico,
} from './domain/inventario-costos';

const Decimal = Prisma.Decimal;
const ZERO = new Decimal(0);

interface InsumoLockedRow {
  id: number;
  nombre: string;
  unidad_medida: string;
  stock_actual: Prisma.Decimal;
  stock_minimo: Prisma.Decimal;
  costo_unitario: Prisma.Decimal;
  costo_promedio: Prisma.Decimal;
}

export interface StockBajoAlert {
  insumoId: number;
  nombre: string;
  unidadMedida: string;
  stockActual: string;
  stockMinimo: string;
}

@Injectable()
export class InventarioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  private emitLowStockAlerts(tenantId: string, alerts: StockBajoAlert[]) {
    for (const alert of alerts) {
      this.realtime.emit(tenantId, 'inventario.stock_bajo', {
        insumoId: alert.insumoId,
        nombre: alert.nombre,
        unidadMedida: alert.unidadMedida,
        stockActual: alert.stockActual,
        stockMinimo: alert.stockMinimo,
      });
    }
  }

  async findAllInsumos(soloStockBajo = false) {
    return this.prisma.withTenant(async (tx) => {
      const items = await tx.insumo.findMany({
        where: { deletedAt: null },
        orderBy: { nombre: 'asc' },
      });
      const mapped = items.map((i) => ({
        ...i,
        stockActual: i.stockActual.toFixed(4),
        stockMinimo: i.stockMinimo.toFixed(4),
        costoUnitario: i.costoUnitario.toFixed(4),
        costoPromedio: i.costoPromedio.toFixed(4),
        bajoMinimo: i.stockActual.lte(i.stockMinimo),
        bajoStock: i.stockActual.lte(i.stockMinimo),
        valorInventario: i.stockActual.gt(ZERO)
          ? i.stockActual.mul(i.costoPromedio).toFixed(2)
          : '0.00',
      }));
      return soloStockBajo ? mapped.filter((m) => m.bajoMinimo) : mapped;
    });
  }

  async createInsumo(dto: CreateInsumoDto, personalId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const existente = await tx.insumo.findFirst({
        where: { nombre: dto.nombre.trim(), deletedAt: null },
      });
      if (existente) {
        throw new ConflictException('INSUMO_DUPLICADO');
      }

      const stockMinimo = new Decimal(dto.stockMinimo ?? '0');
      const costoUnitario = new Decimal(dto.costoUnitario ?? '0');
      const stockInicial = new Decimal(dto.stockInicial ?? '0');

      const insumo = await tx.insumo.create({
        data: {
          tenantId,
          nombre: dto.nombre.trim(),
          unidadMedida: dto.unidadMedida,
          stockActual: stockInicial,
          stockMinimo,
          costoUnitario,
          costoPromedio: costoUnitario,
          activo: true,
        },
      });

      if (stockInicial.gt(ZERO)) {
        await tx.movimientoInventario.create({
          data: {
            tenantId,
            insumoId: insumo.id,
            tipo: 'AJUSTE',
            cantidad: stockInicial,
            stockResultante: stockInicial,
            costoUnitario,
            motivo: 'Stock inicial al crear insumo',
            referenciaTipo: 'ALTA_INSUMO',
            referenciaId: insumo.id.toString(),
            personalId,
          },
        });
      }

      return {
        ...insumo,
        stockActual: insumo.stockActual.toFixed(4),
        stockMinimo: insumo.stockMinimo.toFixed(4),
        costoUnitario: insumo.costoUnitario.toFixed(4),
        costoPromedio: insumo.costoPromedio.toFixed(4),
      };
    });
  }

  async updateInsumo(id: number, dto: UpdateInsumoDto) {
    return this.prisma.withTenant(async (tx) => {
      const actual = await tx.insumo.findUnique({ where: { id } });
      if (!actual || actual.deletedAt) {
        throw new NotFoundException('INSUMO_NO_ENCONTRADO');
      }

      const data: Prisma.InsumoUpdateInput = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre.trim();
      if (dto.unidadMedida !== undefined) data.unidadMedida = dto.unidadMedida;
      if (dto.stockMinimo !== undefined) data.stockMinimo = new Decimal(dto.stockMinimo);
      if (dto.activo !== undefined) data.activo = dto.activo;

      const updated = await tx.insumo.update({ where: { id }, data });
      return {
        ...updated,
        stockActual: updated.stockActual.toFixed(4),
        stockMinimo: updated.stockMinimo.toFixed(4),
        costoUnitario: updated.costoUnitario.toFixed(4),
        costoPromedio: updated.costoPromedio.toFixed(4),
      };
    });
  }

  async importarCsv(dto: ImportInsumosCsvDto, personalId: number) {
    const rawLines = dto.csvContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (rawLines.length === 0) {
      throw new BadRequestException('CSV_VACIO');
    }

    const startIdx = rawLines[0].toLowerCase().includes('nombre') ? 1 : 0;
    if (rawLines.length - startIdx > 500) {
      throw new BadRequestException({
        codigo: 'CSV_MAX_FILAS_EXCEDIDO',
        mensaje: 'El archivo CSV excede el máximo permitido de 500 filas.',
      });
    }

    const validos: Array<{
      linea: number;
      nombre: string;
      unidadMedida: UnidadInsumo;
      stockMinimo: string;
      costoUnitario: string;
      stockInicial: string;
    }> = [];
    const errores: Array<{ linea: number; mensaje: string }> = [];
    const seenNames = new Set<string>();

    for (let i = startIdx; i < rawLines.length; i++) {
      const lineNum = i + 1;
      const cols = rawLines[i].split(',').map((c) => c.trim());
      if (cols.length < 2) {
        errores.push({
          linea: lineNum,
          mensaje:
            'Formato inválido; se espera nombre,unidadMedida[,stockMinimo,costoUnitario,stockInicial]',
        });
        continue;
      }

      const [nombre, unidadRaw, minRaw = '0', costoRaw = '0', stockRaw = '0'] = cols;
      if (!nombre) {
        errores.push({ linea: lineNum, mensaje: 'El nombre del insumo es obligatorio' });
        continue;
      }

      if (cols.some((col) => /^[=+\-@\t\r]/.test(col))) {
        throw new BadRequestException({
          codigo: 'CSV_FORMULA_PELIGROSA',
          mensaje: `La fila ${lineNum} contiene un carácter inicial de fórmula peligrosa (=, +, -, @).`,
        });
      }

      const lowerName = nombre.toLowerCase();
      if (seenNames.has(lowerName)) {
        errores.push({ linea: lineNum, mensaje: `Nombre duplicado en el archivo: ${nombre}` });
        continue;
      }

      if (!UNIDADES_INSUMO.includes(unidadRaw as UnidadInsumo)) {
        errores.push({
          linea: lineNum,
          mensaje: `Unidad '${unidadRaw}' inválida (permitidas: kg, g, lt, ml, pza)`,
        });
        continue;
      }

      const decRegex = /^\d+(\.\d{1,4})?$/;
      if (!decRegex.test(minRaw) || !decRegex.test(costoRaw) || !decRegex.test(stockRaw)) {
        errores.push({
          linea: lineNum,
          mensaje: 'Cantidades y costos deben ser decimales positivos con hasta 4 decimales',
        });
        continue;
      }

      seenNames.add(lowerName);
      validos.push({
        linea: lineNum,
        nombre,
        unidadMedida: unidadRaw as UnidadInsumo,
        stockMinimo: new Decimal(minRaw).toFixed(4),
        costoUnitario: new Decimal(costoRaw).toFixed(4),
        stockInicial: new Decimal(stockRaw).toFixed(4),
      });
    }

    if (!dto.aplicar || errores.length > 0) {
      return {
        preview: true,
        validos,
        errores,
        insertados: 0,
      };
    }

    return this.prisma.withTenant(async (tx, tenantId) => {
      let insertados = 0;
      for (const item of validos) {
        const dup = await tx.insumo.findFirst({
          where: { nombre: item.nombre },
        });
        if (dup) {
          continue;
        }
        const stockInicial = new Decimal(item.stockInicial);
        const costoUnitario = new Decimal(item.costoUnitario);
        const creado = await tx.insumo.create({
          data: {
            tenantId,
            nombre: item.nombre,
            unidadMedida: item.unidadMedida,
            stockMinimo: new Decimal(item.stockMinimo),
            costoUnitario,
            costoPromedio: costoUnitario,
            stockActual: stockInicial,
            activo: true,
          },
        });
        if (stockInicial.gt(ZERO)) {
          await tx.movimientoInventario.create({
            data: {
              tenantId,
              insumoId: creado.id,
              tipo: 'AJUSTE',
              cantidad: stockInicial,
              stockResultante: stockInicial,
              costoUnitario,
              motivo: 'Importación inicial CSV',
              referenciaTipo: 'IMPORT_CSV',
              referenciaId: creado.id.toString(),
              personalId,
            },
          });
        }
        insertados += 1;
      }
      return {
        preview: false,
        validos,
        errores: [],
        insertados,
      };
    });
  }

  async findAllProveedores() {
    return this.prisma.withTenant(async (tx) =>
      tx.proveedor.findMany({ orderBy: { nombre: 'asc' } }),
    );
  }

  async createProveedor(dto: CreateProveedorDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const existente = await tx.proveedor.findFirst({
        where: { nombre: dto.nombre.trim() },
      });
      if (existente) {
        throw new ConflictException('PROVEEDOR_DUPLICADO');
      }
      return tx.proveedor.create({
        data: {
          tenantId,
          nombre: dto.nombre.trim(),
          rfc: dto.rfc ?? null,
          contacto: dto.contacto ?? null,
          telefono: dto.telefono ?? null,
          email: dto.email ?? null,
          activo: true,
        },
      });
    });
  }

  async updateProveedor(id: number, dto: UpdateProveedorDto) {
    return this.prisma.withTenant(async (tx) => {
      const actual = await tx.proveedor.findUnique({ where: { id } });
      if (!actual) throw new NotFoundException('PROVEEDOR_NO_ENCONTRADO');
      return tx.proveedor.update({
        where: { id },
        data: {
          ...(dto.nombre !== undefined ? { nombre: dto.nombre.trim() } : {}),
          ...(dto.rfc !== undefined ? { rfc: dto.rfc } : {}),
          ...(dto.contacto !== undefined ? { contacto: dto.contacto } : {}),
          ...(dto.telefono !== undefined ? { telefono: dto.telefono } : {}),
          ...(dto.email !== undefined ? { email: dto.email } : {}),
          ...(dto.activo !== undefined ? { activo: dto.activo } : {}),
        },
      });
    });
  }

  async findMovimientos(insumoId?: number, limit = 100) {
    return this.prisma.withTenant(async (tx) => {
      const list = await tx.movimientoInventario.findMany({
        where: insumoId ? { insumoId } : undefined,
        include: {
          insumo: { select: { id: true, nombre: true, unidadMedida: true } },
          personal: { select: { id: true, nombreCompleto: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: Math.min(limit, 500),
      });
      return list.map((m) => ({
        ...m,
        id: m.id.toString(),
        cantidad: m.cantidad.toFixed(4),
        stockResultante: m.stockResultante.toFixed(4),
        costoUnitario: m.costoUnitario.toFixed(4),
      }));
    });
  }

  async findAllCompras() {
    return this.prisma.withTenant(async (tx) => {
      const compras = await tx.compra.findMany({
        include: {
          proveedor: true,
          personal: { select: { id: true, nombreCompleto: true } },
          detalles: {
            include: { insumo: { select: { id: true, nombre: true, unidadMedida: true } } },
          },
        },
        orderBy: { fechaCompra: 'desc' },
        take: 100,
      });
      return compras.map((c) => ({
        ...c,
        total: c.total.toFixed(2),
        detalles: c.detalles.map((d) => ({
          ...d,
          cantidad: d.cantidad.toFixed(4),
          costoUnitario: d.costoUnitario.toFixed(4),
          subtotal: d.subtotal.toFixed(2),
        })),
      }));
    });
  }

  async registrarCompra(dto: CreateCompraDto, personalId: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      let totalCompra = ZERO;
      const detallesPreparados: Array<{
        insumoId: number;
        cantidad: Prisma.Decimal;
        costoUnitario: Prisma.Decimal;
        subtotal: Prisma.Decimal;
        stockResultante: Prisma.Decimal;
      }> = [];

      const compra = await tx.compra.create({
        data: {
          tenantId,
          proveedorId: dto.proveedorId ?? null,
          folioFactura: dto.folioFactura ?? null,
          notas: dto.notas ?? null,
          total: ZERO,
          personalId,
        },
      });

      for (const item of dto.detalles) {
        const cantidad = new Decimal(item.cantidad);
        const costoCompra = new Decimal(item.costoUnitario);
        if (cantidad.lte(ZERO)) {
          throw new BadRequestException('CANTIDAD_COMPRA_INVALIDA');
        }

        const rows = await tx.$queryRaw<InsumoLockedRow[]>`
          SELECT id, nombre, unidad_medida, stock_actual, stock_minimo, costo_unitario, costo_promedio
          FROM insumos
          WHERE id = ${item.insumoId} AND deleted_at IS NULL
          FOR UPDATE
        `;
        if (rows.length === 0) {
          throw new NotFoundException(`INSUMO_NO_ENCONTRADO:${item.insumoId}`);
        }
        const locked = rows[0];
        const stockPrevio = new Decimal(locked.stock_actual);
        const cppPrevio = new Decimal(locked.costo_promedio);
        const nuevoCpp = calcularCostoPromedioPonderado(
          stockPrevio,
          cppPrevio,
          cantidad,
          costoCompra,
        );

        const updatedRows = await tx.$queryRaw<Array<{ stock_actual: Prisma.Decimal }>>`
          UPDATE insumos
          SET stock_actual = stock_actual + ${cantidad},
              costo_unitario = ${costoCompra},
              costo_promedio = ${nuevoCpp},
              updated_at = NOW()
          WHERE id = ${item.insumoId}
          RETURNING stock_actual
        `;
        const stockResultante = new Decimal(updatedRows[0].stock_actual);
        const subtotal = new Decimal(
          cantidad.mul(costoCompra).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN).toFixed(2),
        );
        totalCompra = totalCompra.add(subtotal);

        await tx.compraDetalle.create({
          data: {
            tenantId,
            compraId: compra.id,
            insumoId: item.insumoId,
            cantidad,
            costoUnitario: costoCompra,
            subtotal,
          },
        });

        await tx.movimientoInventario.create({
          data: {
            tenantId,
            insumoId: item.insumoId,
            tipo: 'ENTRADA_COMPRA',
            cantidad,
            stockResultante,
            costoUnitario: costoCompra,
            motivo: dto.folioFactura
              ? `Compra factura ${dto.folioFactura}`
              : `Compra #${compra.id}`,
            referenciaTipo: 'COMPRA',
            referenciaId: compra.id.toString(),
            referencia: `Compra #${compra.id}`,
            personalId,
          },
        });

        detallesPreparados.push({
          insumoId: item.insumoId,
          cantidad,
          costoUnitario: costoCompra,
          subtotal,
          stockResultante,
        });
      }

      const compraFinal = await tx.compra.update({
        where: { id: compra.id },
        data: { total: totalCompra },
        include: { detalles: true, proveedor: true },
      });

      return { compraFinal, totalCompra, tenantId };
    });

    await this.audit.record(
      personalId,
      'REGISTRAR_COMPRA',
      'compras',
      outcome.compraFinal.id.toString(),
      null,
      { total: outcome.totalCompra.toFixed(2), folioFactura: dto.folioFactura ?? null },
      outcome.tenantId,
    );

    return {
      ...outcome.compraFinal,
      total: outcome.compraFinal.total.toFixed(2),
    };
  }

  async registrarMerma(dto: RegistrarMermaDto, personalId: number) {
    const cantidad = new Decimal(dto.cantidad);
    if (cantidad.lte(ZERO)) {
      throw new BadRequestException('CANTIDAD_MERMA_INVALIDA');
    }

    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const delta = cantidad.neg();
      const updatedRows = await tx.$queryRaw<InsumoLockedRow[]>`
        UPDATE insumos
        SET stock_actual = stock_actual + ${delta},
            updated_at = NOW()
        WHERE id = ${dto.insumoId} AND deleted_at IS NULL
        RETURNING id, nombre, unidad_medida, stock_actual, stock_minimo, costo_unitario, costo_promedio
      `;
      if (updatedRows.length === 0) {
        throw new NotFoundException('INSUMO_NO_ENCONTRADO');
      }

      const row = updatedRows[0];
      const stockResultante = new Decimal(row.stock_actual);
      const stockMinimo = new Decimal(row.stock_minimo);
      const costoPromedio = new Decimal(row.costo_promedio);

      const movimiento = await tx.movimientoInventario.create({
        data: {
          tenantId,
          insumoId: dto.insumoId,
          tipo: 'MERMA',
          cantidad: delta,
          stockResultante,
          costoUnitario: costoPromedio,
          motivo: dto.motivo.trim(),
          referenciaTipo: 'MERMA_MANUAL',
          referenciaId: null,
          referencia: dto.motivo.trim(),
          personalId,
        },
      });

      const alerts: StockBajoAlert[] = [];
      if (stockResultante.lte(stockMinimo)) {
        alerts.push({
          insumoId: row.id,
          nombre: row.nombre,
          unidadMedida: row.unidad_medida,
          stockActual: stockResultante.toFixed(4),
          stockMinimo: stockMinimo.toFixed(4),
        });
      }

      return { movimiento, stockResultante, costoPromedio, alerts, tenantId };
    });

    await this.audit.record(
      personalId,
      'MERMA_INVENTARIO',
      'movimientos_inventario',
      outcome.movimiento.id.toString(),
      null,
      {
        insumoId: dto.insumoId,
        cantidad: cantidad.neg().toFixed(4),
        motivo: dto.motivo.trim(),
        stockResultante: outcome.stockResultante.toFixed(4),
      },
      outcome.tenantId,
    );

    this.emitLowStockAlerts(outcome.tenantId, outcome.alerts);

    return {
      ...outcome.movimiento,
      id: outcome.movimiento.id.toString(),
      cantidad: outcome.movimiento.cantidad.toFixed(4),
      stockResultante: outcome.movimiento.stockResultante.toFixed(4),
      costoUnitario: outcome.movimiento.costoUnitario.toFixed(4),
    };
  }

  async registrarAjuste(dto: RegistrarAjusteDto, personalId: number) {
    const delta = new Decimal(dto.cantidad);
    if (delta.eq(ZERO)) {
      throw new BadRequestException('CANTIDAD_AJUSTE_CERO');
    }

    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const updatedRows = await tx.$queryRaw<InsumoLockedRow[]>`
        UPDATE insumos
        SET stock_actual = stock_actual + ${delta},
            updated_at = NOW()
        WHERE id = ${dto.insumoId} AND deleted_at IS NULL
        RETURNING id, nombre, unidad_medida, stock_actual, stock_minimo, costo_unitario, costo_promedio
      `;
      if (updatedRows.length === 0) {
        throw new NotFoundException('INSUMO_NO_ENCONTRADO');
      }

      const row = updatedRows[0];
      const stockResultante = new Decimal(row.stock_actual);
      const stockMinimo = new Decimal(row.stock_minimo);
      const costoPromedio = new Decimal(row.costo_promedio);

      const movimiento = await tx.movimientoInventario.create({
        data: {
          tenantId,
          insumoId: dto.insumoId,
          tipo: 'AJUSTE',
          cantidad: delta,
          stockResultante,
          costoUnitario: costoPromedio,
          motivo: dto.motivo.trim(),
          referenciaTipo: 'AJUSTE_MANUAL',
          referenciaId: null,
          referencia: dto.motivo.trim(),
          personalId,
        },
      });

      const alerts: StockBajoAlert[] = [];
      if (stockResultante.lte(stockMinimo)) {
        alerts.push({
          insumoId: row.id,
          nombre: row.nombre,
          unidadMedida: row.unidad_medida,
          stockActual: stockResultante.toFixed(4),
          stockMinimo: stockMinimo.toFixed(4),
        });
      }

      return { movimiento, stockResultante, alerts, tenantId };
    });

    await this.audit.record(
      personalId,
      'AJUSTE_INVENTARIO',
      'movimientos_inventario',
      outcome.movimiento.id.toString(),
      null,
      {
        insumoId: dto.insumoId,
        cantidad: delta.toFixed(4),
        motivo: dto.motivo.trim(),
        stockResultante: outcome.stockResultante.toFixed(4),
      },
      outcome.tenantId,
    );

    this.emitLowStockAlerts(outcome.tenantId, outcome.alerts);

    return {
      ...outcome.movimiento,
      id: outcome.movimiento.id.toString(),
      cantidad: outcome.movimiento.cantidad.toFixed(4),
      stockResultante: outcome.movimiento.stockResultante.toFixed(4),
      costoUnitario: outcome.movimiento.costoUnitario.toFixed(4),
    };
  }

  async registrarConteoFisico(dto: RegistrarConteoFisicoDto, personalId: number) {
    const motivo = (dto.motivo || 'Ajuste por conteo físico').trim();
    const loteId = `CONTEO-${Date.now()}`;

    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const actuales: Array<{
        insumoId: number;
        stockActual: Prisma.Decimal;
        costoPromedio: Prisma.Decimal;
      }> = [];

      for (const item of dto.items) {
        const rows = await tx.$queryRaw<InsumoLockedRow[]>`
          SELECT id, nombre, unidad_medida, stock_actual, stock_minimo, costo_unitario, costo_promedio
          FROM insumos
          WHERE id = ${item.insumoId} AND deleted_at IS NULL
          FOR UPDATE
        `;
        if (rows.length === 0) {
          throw new NotFoundException(`INSUMO_NO_ENCONTRADO:${item.insumoId}`);
        }
        actuales.push({
          insumoId: rows[0].id,
          stockActual: new Decimal(rows[0].stock_actual),
          costoPromedio: new Decimal(rows[0].costo_promedio),
        });
      }

      const planes = planificarConteoFisico(
        actuales,
        dto.items.map((i) => ({
          insumoId: i.insumoId,
          stockContado: new Decimal(i.stockContado),
        })),
      );

      const movimientosCreados: Array<{
        insumoId: number;
        delta: string;
        stockResultante: string;
      }> = [];
      const alerts: StockBajoAlert[] = [];

      for (const plan of planes) {
        const updatedRows = await tx.$queryRaw<InsumoLockedRow[]>`
          UPDATE insumos
          SET stock_actual = stock_actual + ${plan.delta},
              updated_at = NOW()
          WHERE id = ${plan.insumoId}
          RETURNING id, nombre, unidad_medida, stock_actual, stock_minimo, costo_unitario, costo_promedio
        `;
        const row = updatedRows[0];
        const stockResultante = new Decimal(row.stock_actual);
        const stockMinimo = new Decimal(row.stock_minimo);

        await tx.movimientoInventario.create({
          data: {
            tenantId,
            insumoId: plan.insumoId,
            tipo: 'AJUSTE',
            cantidad: plan.delta,
            stockResultante,
            costoUnitario: plan.costoUnitario,
            motivo,
            referenciaTipo: 'CONTEO_FISICO',
            referenciaId: loteId,
            referencia: loteId,
            personalId,
          },
        });

        movimientosCreados.push({
          insumoId: plan.insumoId,
          delta: plan.delta.toFixed(4),
          stockResultante: stockResultante.toFixed(4),
        });

        if (stockResultante.lte(stockMinimo)) {
          alerts.push({
            insumoId: row.id,
            nombre: row.nombre,
            unidadMedida: row.unidad_medida,
            stockActual: stockResultante.toFixed(4),
            stockMinimo: stockMinimo.toFixed(4),
          });
        }
      }

      return { loteId, movimientosCreados, alerts, tenantId };
    });

    await this.audit.record(
      personalId,
      'CONTEO_FISICO',
      'movimientos_inventario',
      outcome.loteId,
      null,
      {
        motivo,
        ajustesAplicados: outcome.movimientosCreados.length,
        detalles: outcome.movimientosCreados,
      },
      outcome.tenantId,
    );

    this.emitLowStockAlerts(outcome.tenantId, outcome.alerts);

    return {
      loteId: outcome.loteId,
      ajustesAplicados: outcome.movimientosCreados.length,
      movimientos: outcome.movimientosCreados,
    };
  }

  // --- PASO 6: RECETAS Y DESCUENTO AUTOMÁTICO ---

  async getRecetaProducto(productoId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const [producto, tenant] = await Promise.all([
        tx.producto.findUnique({
          where: { id: productoId },
          include: {
            recetas: {
              include: { insumo: true },
            },
          },
        }),
        tx.tenant.findUnique({ where: { id: tenantId } }),
      ]);

      if (!producto || producto.deletedAt) {
        throw new NotFoundException('PRODUCTO_NO_ENCONTRADO');
      }

      const ivaTasa = tenant?.ivaTasa ?? new Decimal('0.16');
      const costCalc = calcularFoodCostProducto({
        precioVenta: producto.precio,
        ivaIncluido: producto.ivaIncluido,
        ivaTasa,
        ingredientes: producto.recetas.map((r) => ({
          cantidadRequerida: r.cantidadRequerida,
          mermaEsperadaPct: r.mermaEsperadaPct,
          costoPromedio: r.insumo.costoPromedio,
        })),
      });

      return {
        productoId: producto.id,
        nombreProducto: producto.nombre,
        precioVenta: producto.precio.toFixed(2),
        precioSinIva: costCalc.precioSinIva.toFixed(2),
        costoReceta: costCalc.costoReceta.toFixed(2),
        margenBruto: costCalc.margenBruto.toFixed(2),
        foodCostPct: costCalc.foodCostPct.toFixed(2),
        ingredientes: producto.recetas.map((r) => {
          const cantEfectiva = calcularConsumoEfectivoReceta(
            r.cantidadRequerida,
            r.mermaEsperadaPct,
            1,
          );
          const costoLinea = cantEfectiva.mul(r.insumo.costoPromedio);
          return {
            insumoId: r.insumoId,
            nombreInsumo: r.insumo.nombre,
            unidadMedida: r.insumo.unidadMedida,
            cantidadRequerida: r.cantidadRequerida.toFixed(4),
            mermaEsperadaPct: r.mermaEsperadaPct.toFixed(2),
            cantidadEfectiva: cantEfectiva.toFixed(4),
            costoPromedioInsumo: r.insumo.costoPromedio.toFixed(4),
            costoLinea: costoLinea.toFixed(4),
          };
        }),
      };
    });
  }

  async upsertRecetaProducto(productoId: number, dto: UpsertRecetaDto, personalId: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const producto = await tx.producto.findUnique({ where: { id: productoId } });
      if (!producto || producto.deletedAt) {
        throw new NotFoundException('PRODUCTO_NO_ENCONTRADO');
      }

      const insumoIds = dto.ingredientes.map((i) => i.insumoId);
      const uniqueIds = new Set(insumoIds);
      if (uniqueIds.size !== insumoIds.length) {
        throw new BadRequestException('INSUMO_DUPLICADO_EN_RECETA');
      }

      if (insumoIds.length > 0) {
        const insumosValidos = await tx.insumo.findMany({
          where: { id: { in: insumoIds }, deletedAt: null },
        });
        if (insumosValidos.length !== insumoIds.length) {
          throw new BadRequestException('INSUMO_DE_OTRO_TENANT_O_INEXISTENTE');
        }
      }

      await tx.receta.deleteMany({ where: { productoId } });

      for (const ing of dto.ingredientes) {
        const cant = new Decimal(ing.cantidadRequerida);
        if (cant.lte(ZERO)) {
          throw new BadRequestException('CANTIDAD_RECETA_INVALIDA');
        }
        await tx.receta.create({
          data: {
            tenantId,
            productoId,
            insumoId: ing.insumoId,
            cantidadRequerida: cant,
            mermaEsperadaPct: new Decimal(ing.mermaEsperadaPct ?? '0'),
          },
        });
      }

      await tx.producto.update({
        where: { id: productoId },
        data: { esInventariable: dto.ingredientes.length > 0 },
      });

      return { tenantId };
    });

    await this.audit.record(
      personalId,
      'ACTUALIZAR_RECETA',
      'recetas',
      productoId.toString(),
      null,
      { totalIngredientes: dto.ingredientes.length },
      outcome.tenantId,
    );

    return this.getRecetaProducto(productoId);
  }

  /**
   * Descuenta automáticamente stock dentro de la transacción de enviarCocina.
   * Nunca bloquea la venta aunque el stock resultante sea negativo.
   */
  async consumirRecetasOrdenEnTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    ordenId: bigint,
    folio: string,
    ronda: number,
    detallesPendientes: Array<{ id: bigint; productoId: number; cantidad: number }>,
    personalId?: number,
  ): Promise<StockBajoAlert[]> {
    if (detallesPendientes.length === 0) return [];

    const productoIds = Array.from(new Set(detallesPendientes.map((d) => d.productoId)));
    const recetas = await tx.receta.findMany({
      where: { productoId: { in: productoIds } },
    });
    if (recetas.length === 0) return [];

    const consumoPorInsumo = new Map<number, Prisma.Decimal>();
    for (const det of detallesPendientes) {
      const recetasProd = recetas.filter((r) => r.productoId === det.productoId);
      for (const rec of recetasProd) {
        const consumoItem = calcularConsumoEfectivoReceta(
          rec.cantidadRequerida,
          rec.mermaEsperadaPct,
          det.cantidad,
        );
        const acumulado = consumoPorInsumo.get(rec.insumoId) ?? ZERO;
        consumoPorInsumo.set(rec.insumoId, acumulado.add(consumoItem));
      }
    }

    const alerts: StockBajoAlert[] = [];
    for (const [insumoId, cantidadTotal] of consumoPorInsumo.entries()) {
      if (cantidadTotal.lte(ZERO)) continue;
      const delta = cantidadTotal.neg();

      const updatedRows = await tx.$queryRaw<InsumoLockedRow[]>`
        UPDATE insumos
        SET stock_actual = stock_actual + ${delta},
            updated_at = NOW()
        WHERE id = ${insumoId}
        RETURNING id, nombre, unidad_medida, stock_actual, stock_minimo, costo_unitario, costo_promedio
      `;
      if (updatedRows.length === 0) continue;

      const row = updatedRows[0];
      const stockResultante = new Decimal(row.stock_actual);
      const stockMinimo = new Decimal(row.stock_minimo);
      const costoPromedio = new Decimal(row.costo_promedio);

      await tx.movimientoInventario.create({
        data: {
          tenantId,
          insumoId,
          tipo: 'CONSUMO_VENTA',
          cantidad: delta,
          stockResultante,
          costoUnitario: costoPromedio,
          motivo: `Consumo venta ${folio} (Ronda ${ronda})`,
          referenciaTipo: 'ORDEN_COCINA',
          referenciaId: `${ordenId.toString()}:R${ronda}`,
          referencia: `${folio} R${ronda}`,
          personalId: personalId ?? null,
        },
      });

      if (stockResultante.lte(stockMinimo)) {
        alerts.push({
          insumoId: row.id,
          nombre: row.nombre,
          unidadMedida: row.unidad_medida,
          stockActual: stockResultante.toFixed(4),
          stockMinimo: stockMinimo.toFixed(4),
        });
      }
    }

    return alerts;
  }

  /**
   * Al cancelar una orden cuyos ítems ya fueron enviados a cocina:
   * - Ítems en estado 'PENDIENTE' / 'pendiente' (antes de 'PREPARANDO'): genera REVERSA (+cantidad) y devuelve el stock.
   * - Ítems en 'PREPARANDO' o posterior ('LISTO', 'SERVIDO'): genera REVERSA del CONSUMO_VENTA (+cantidad) y MERMA (-cantidad)
   *   con el motivo de cancelación, manteniendo el stock físico descontado y clasificando la pérdida como MERMA.
   */
  async procesarCancelacionOrdenEnTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    ordenId: bigint,
    folio: string,
    detalles: Array<{
      id: bigint;
      productoId: number;
      cantidad: number;
      enviadoACocina: boolean;
      estado: string;
    }>,
    motivoCancelacion: string,
    personalId: number,
  ): Promise<void> {
    const enviados = detalles.filter((d) => d.enviadoACocina);
    if (enviados.length === 0) return;

    const productoIds = Array.from(new Set(enviados.map((d) => d.productoId)));
    const recetas = await tx.receta.findMany({
      where: { productoId: { in: productoIds } },
    });
    if (recetas.length === 0) return;

    for (const det of enviados) {
      const recetasProd = recetas.filter((r) => r.productoId === det.productoId);
      const estadoUpper = (det.estado || '').toUpperCase();
      const yaPreparandoOPosterior =
        estadoUpper === 'PREPARANDO' ||
        estadoUpper === 'LISTO' ||
        estadoUpper === 'SERVIDO' ||
        estadoUpper === 'ENTREGADO';

      for (const rec of recetasProd) {
        const cantidadEfectiva = calcularConsumoEfectivoReceta(
          rec.cantidadRequerida,
          rec.mermaEsperadaPct,
          det.cantidad,
        );
        if (cantidadEfectiva.lte(ZERO)) continue;

        if (!yaPreparandoOPosterior) {
          // Antes de preparando -> REVERSA recupera el stock físico
          const updatedRows = await tx.$queryRaw<InsumoLockedRow[]>`
            UPDATE insumos
            SET stock_actual = stock_actual + ${cantidadEfectiva},
                updated_at = NOW()
            WHERE id = ${rec.insumoId}
            RETURNING id, nombre, unidad_medida, stock_actual, stock_minimo, costo_unitario, costo_promedio
          `;
          if (updatedRows.length === 0) continue;
          const row = updatedRows[0];
          await tx.movimientoInventario.create({
            data: {
              tenantId,
              insumoId: rec.insumoId,
              tipo: 'REVERSA',
              cantidad: cantidadEfectiva,
              stockResultante: new Decimal(row.stock_actual),
              costoUnitario: new Decimal(row.costo_promedio),
              motivo: `Reversa por cancelación antes de preparación (${folio}): ${motivoCancelacion}`,
              referenciaTipo: 'ORDEN_CANCELADA',
              referenciaId: ordenId.toString(),
              referencia: folio,
              personalId,
            },
          });
        } else {
          // Ya estaba en preparando o posterior -> reclasifica de CONSUMO_VENTA a MERMA con el motivo de cancelación
          const rows = await tx.$queryRaw<InsumoLockedRow[]>`
            SELECT id, nombre, unidad_medida, stock_actual, stock_minimo, costo_unitario, costo_promedio
            FROM insumos
            WHERE id = ${rec.insumoId}
            FOR UPDATE
          `;
          if (rows.length === 0) continue;
          const row = rows[0];
          const stockActual = new Decimal(row.stock_actual);
          const costoPromedio = new Decimal(row.costo_promedio);

          await tx.movimientoInventario.create({
            data: {
              tenantId,
              insumoId: rec.insumoId,
              tipo: 'REVERSA',
              cantidad: cantidadEfectiva,
              stockResultante: stockActual.add(cantidadEfectiva),
              costoUnitario: costoPromedio,
              motivo: `Reclasificación consumo->merma por cancelación en cocina (${folio})`,
              referenciaTipo: 'ORDEN_CANCELADA',
              referenciaId: ordenId.toString(),
              referencia: folio,
              personalId,
            },
          });

          await tx.movimientoInventario.create({
            data: {
              tenantId,
              insumoId: rec.insumoId,
              tipo: 'MERMA',
              cantidad: cantidadEfectiva.neg(),
              stockResultante: stockActual,
              costoUnitario: costoPromedio,
              motivo: `Cancelación en preparación (${folio}): ${motivoCancelacion}`,
              referenciaTipo: 'ORDEN_CANCELADA',
              referenciaId: ordenId.toString(),
              referencia: folio,
              personalId,
            },
          });
        }
      }
    }
  }

  // --- PASO 7: REPORTES DE INVENTARIO Y COSTOS ---

  async getReporteInventario(desdeStr?: string, hastaStr?: string) {
    const ahora = new Date();
    const desde = desdeStr
      ? new Date(desdeStr)
      : new Date(ahora.getTime() - 30 * 24 * 60 * 60 * 1000);
    const hasta = hastaStr ? new Date(hastaStr) : ahora;

    return this.prisma.withTenant(async (tx, tenantId) => {
      const [insumos, movimientos, ordenesCerradas, tenant] = await Promise.all([
        tx.insumo.findMany({
          where: { deletedAt: null },
          orderBy: { nombre: 'asc' },
        }),
        tx.movimientoInventario.findMany({
          where: {
            createdAt: { gte: desde, lte: hasta },
          },
          include: {
            insumo: { select: { id: true, nombre: true, unidadMedida: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
        tx.orden.findMany({
          where: {
            estatus: 'cerrada',
            fechaApertura: { gte: desde, lte: hasta },
          },
          include: {
            detalles: {
              include: {
                producto: {
                  include: {
                    recetas: {
                      include: { insumo: true },
                    },
                  },
                },
              },
            },
          },
        }),
        tx.tenant.findUnique({ where: { id: tenantId } }),
      ]);

      // 1. Valor total de inventario e insumos bajo mínimo
      let valorTotalInventario = ZERO;
      const insumosBajoMinimo: Array<{
        id: number;
        nombre: string;
        unidadMedida: string;
        stockActual: string;
        stockMinimo: string;
        deficit: string;
      }> = [];

      for (const ins of insumos) {
        if (ins.stockActual.gt(ZERO)) {
          valorTotalInventario = valorTotalInventario.add(ins.stockActual.mul(ins.costoPromedio));
        }
        if (ins.stockActual.lte(ins.stockMinimo)) {
          insumosBajoMinimo.push({
            id: ins.id,
            nombre: ins.nombre,
            unidadMedida: ins.unidadMedida,
            stockActual: ins.stockActual.toFixed(4),
            stockMinimo: ins.stockMinimo.toFixed(4),
            deficit: ins.stockMinimo.sub(ins.stockActual).toFixed(4),
          });
        }
      }

      // 2. Consumo y Mermas por insumo y por motivo en el rango
      const consumoPorInsumoMap = new Map<
        number,
        {
          nombre: string;
          unidadMedida: string;
          cantidad: Prisma.Decimal;
          costoTotal: Prisma.Decimal;
        }
      >();
      const mermasPorMotivoMap = new Map<
        string,
        {
          motivo: string;
          insumoNombre: string;
          cantidad: Prisma.Decimal;
          costoTotal: Prisma.Decimal;
        }
      >();
      const variacionesConteo: Array<{
        insumoId: number;
        nombre: string;
        unidadMedida: string;
        diferenciaCantidad: string;
        costoVariacion: string;
        fecha: string;
      }> = [];

      for (const mov of movimientos) {
        if (mov.tipo === 'CONSUMO_VENTA') {
          const absCant = mov.cantidad.abs();
          const prev = consumoPorInsumoMap.get(mov.insumoId) ?? {
            nombre: mov.insumo.nombre,
            unidadMedida: mov.insumo.unidadMedida,
            cantidad: ZERO,
            costoTotal: ZERO,
          };
          prev.cantidad = prev.cantidad.add(absCant);
          prev.costoTotal = prev.costoTotal.add(absCant.mul(mov.costoUnitario));
          consumoPorInsumoMap.set(mov.insumoId, prev);
        } else if (mov.tipo === 'MERMA') {
          const absCant = mov.cantidad.abs();
          const key = `${mov.insumoId}:${mov.motivo || 'Sin motivo'}`;
          const prev = mermasPorMotivoMap.get(key) ?? {
            motivo: mov.motivo || 'Sin motivo',
            insumoNombre: mov.insumo.nombre,
            cantidad: ZERO,
            costoTotal: ZERO,
          };
          prev.cantidad = prev.cantidad.add(absCant);
          prev.costoTotal = prev.costoTotal.add(absCant.mul(mov.costoUnitario));
          mermasPorMotivoMap.set(key, prev);
        } else if (mov.tipo === 'AJUSTE' && mov.referenciaTipo === 'CONTEO_FISICO') {
          variacionesConteo.push({
            insumoId: mov.insumoId,
            nombre: mov.insumo.nombre,
            unidadMedida: mov.insumo.unidadMedida,
            diferenciaCantidad: mov.cantidad.toFixed(4),
            costoVariacion: mov.cantidad.mul(mov.costoUnitario).toFixed(2),
            fecha: mov.createdAt.toISOString(),
          });
        }
      }

      // 3. Costo teórico de lo vendido y % de Food Cost por producto y global
      const ivaTasa = tenant?.ivaTasa ?? new Decimal('0.16');
      const porProductoMap = new Map<
        number,
        {
          productoId: number;
          nombre: string;
          unidadesVendidas: number;
          ventasSinIva: Prisma.Decimal;
          costoTeorico: Prisma.Decimal;
        }
      >();

      let ventasSinIvaGlobal = ZERO;
      let costoTeoricoGlobal = ZERO;

      for (const ord of ordenesCerradas) {
        for (const det of ord.detalles) {
          if (det.estado === 'cancelado' || det.estado === 'CANCELADO') continue;
          const prod = det.producto;
          const calcUnit = calcularFoodCostProducto({
            precioVenta: det.precioUnitario,
            ivaIncluido: prod.ivaIncluido,
            ivaTasa,
            ingredientes: prod.recetas.map((r) => ({
              cantidadRequerida: r.cantidadRequerida,
              mermaEsperadaPct: r.mermaEsperadaPct,
              costoPromedio: r.insumo.costoPromedio,
            })),
          });

          const cant = new Decimal(det.cantidad);
          const ventaLineaSinIva = calcUnit.precioSinIva.mul(cant);
          const costoLineaTeorico = calcUnit.costoReceta.mul(cant);

          ventasSinIvaGlobal = ventasSinIvaGlobal.add(ventaLineaSinIva);
          costoTeoricoGlobal = costoTeoricoGlobal.add(costoLineaTeorico);

          const prev = porProductoMap.get(prod.id) ?? {
            productoId: prod.id,
            nombre: prod.nombre,
            unidadesVendidas: 0,
            ventasSinIva: ZERO,
            costoTeorico: ZERO,
          };
          prev.unidadesVendidas += det.cantidad;
          prev.ventasSinIva = prev.ventasSinIva.add(ventaLineaSinIva);
          prev.costoTeorico = prev.costoTeorico.add(costoLineaTeorico);
          porProductoMap.set(prod.id, prev);
        }
      }

      const foodCostGlobalPct = ventasSinIvaGlobal.gt(ZERO)
        ? costoTeoricoGlobal.div(ventasSinIvaGlobal).mul(new Decimal(100))
        : ZERO;

      return {
        rango: {
          desde: desde.toISOString(),
          hasta: hasta.toISOString(),
        },
        valorTotalInventario: valorTotalInventario.toFixed(2),
        insumosBajoMinimo,
        consumoPorInsumo: Array.from(consumoPorInsumoMap.entries()).map(([insumoId, v]) => ({
          insumoId,
          nombre: v.nombre,
          unidadMedida: v.unidadMedida,
          cantidad: v.cantidad.toFixed(4),
          costoTotal: v.costoTotal.toFixed(2),
        })),
        mermasPorMotivo: Array.from(mermasPorMotivoMap.values()).map((m) => ({
          insumoNombre: m.insumoNombre,
          motivo: m.motivo,
          cantidad: m.cantidad.toFixed(4),
          costoTotal: m.costoTotal.toFixed(2),
        })),
        foodCost: {
          ventasSinIvaGlobal: ventasSinIvaGlobal.toFixed(2),
          costoTeoricoGlobal: costoTeoricoGlobal.toFixed(2),
          foodCostGlobalPct: foodCostGlobalPct.toFixed(2),
          porProducto: Array.from(porProductoMap.values()).map((p) => ({
            productoId: p.productoId,
            nombre: p.nombre,
            unidadesVendidas: p.unidadesVendidas,
            ventasSinIva: p.ventasSinIva.toFixed(2),
            costoTeorico: p.costoTeorico.toFixed(2),
            foodCostPct: p.ventasSinIva.gt(ZERO)
              ? p.costoTeorico.div(p.ventasSinIva).mul(new Decimal(100)).toFixed(2)
              : '0.00',
          })),
        },
        variacionesConteo,
      };
    });
  }

  async exportarReporteCsv(desde?: string, hasta?: string): Promise<string> {
    const rep = await this.getReporteInventario(desde, hasta);
    const lines: string[] = [
      'Seccion,Item,Detalle,Cantidad_o_Unidades,Monto_MXN,FoodCost_Pct',
      `RESUMEN,Valor Total Inventario,Valuado a Costo Promedio Ponderado,1,${rep.valorTotalInventario},0.00`,
      `RESUMEN,Food Cost Global,Ventas sin IVA: ${rep.foodCost.ventasSinIvaGlobal},1,${rep.foodCost.costoTeoricoGlobal},${rep.foodCost.foodCostGlobalPct}`,
    ];

    for (const prod of rep.foodCost.porProducto) {
      lines.push(
        `FOOD_COST_PRODUCTO,"${prod.nombre.replace(/"/g, '""')}",Ventas sin IVA ${prod.ventasSinIva},${prod.unidadesVendidas},${prod.costoTeorico},${prod.foodCostPct}`,
      );
    }

    for (const merma of rep.mermasPorMotivo) {
      lines.push(
        `MERMA,"${merma.insumoNombre.replace(/"/g, '""')}","${merma.motivo.replace(/"/g, '""')}",${merma.cantidad},${merma.costoTotal},0.00`,
      );
    }

    for (const cons of rep.consumoPorInsumo) {
      lines.push(
        `CONSUMO,"${cons.nombre.replace(/"/g, '""')}",${cons.unidadMedida},${cons.cantidad},${cons.costoTotal},0.00`,
      );
    }

    return lines.join('\n');
  }
}
