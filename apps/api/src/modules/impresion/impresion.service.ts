import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, PrintJob } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeService } from '../realtime/realtime.service';
import { signAutofacturaToken } from '../facturacion/domain/autofactura-token';
import {
  CreateImpresoraDto,
  UpdateImpresoraDto,
  UpdateRuteoEstacionesDto,
  ReimprimirJobDto,
  CreateAgenteEmparejamientoDto,
  CanjearCodigoAgenteDto,
  AckPrintJobDto,
  HeartbeatAgenteDto,
} from './dto';
import {
  ruteoPorEstacion,
  resolverImpresoraCaja,
  construirReferenciaJob,
  ImpresoraEstacion,
  RuteoItemInput,
  RuteoModificadorInput,
} from './domain/ruteo-estaciones';

@Injectable()
export class ImpresionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  private parseModificadores(raw: Prisma.JsonValue): RuteoModificadorInput[] {
    if (!Array.isArray(raw)) return [];
    const list: RuteoModificadorInput[] = [];
    for (const item of raw) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const obj = item as Record<string, Prisma.JsonValue>;
        const nombre = typeof obj.nombre === 'string' ? obj.nombre : '';
        const precioExtra =
          typeof obj.precioExtra === 'string'
            ? obj.precioExtra
            : typeof obj.precioExtra === 'number'
              ? obj.precioExtra.toFixed(2)
              : undefined;
        if (nombre) {
          list.push({ nombre, precioExtra });
        }
      }
    }
    return list;
  }

  async findAllImpresoras() {
    return this.prisma.withTenant(async (tx) => {
      return tx.impresora.findMany({
        orderBy: [{ esPredeterminada: 'desc' }, { id: 'asc' }],
        include: {
          categorias: {
            where: { deletedAt: null, activa: true },
            select: { id: true, nombre: true },
          },
        },
      });
    });
  }

  async createImpresora(dto: CreateImpresoraDto, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const existentes = await tx.impresora.count({
        where: { tenantId, tipo: dto.tipo },
      });
      const esPredeterminada = dto.esPredeterminada ?? existentes === 0;

      if (esPredeterminada) {
        await tx.impresora.updateMany({
          where: { tenantId, tipo: dto.tipo, esPredeterminada: true },
          data: { esPredeterminada: false },
        });
      }

      const impresora = await tx.impresora.create({
        data: {
          tenantId,
          nombre: dto.nombre,
          tipo: dto.tipo,
          conexion: dto.conexion ?? 'red',
          ipAddress: dto.ipAddress ?? null,
          puerto: dto.puerto ?? 9100,
          usbDispositivo: dto.usbDispositivo ?? null,
          anchoMm: dto.anchoMm ?? 80,
          esPredeterminada,
          activa: dto.activa ?? true,
        },
      });

      return { impresora, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'CREAR_IMPRESORA',
      'impresoras',
      outcome.impresora.id.toString(),
      null,
      {
        nombre: outcome.impresora.nombre,
        tipo: outcome.impresora.tipo,
        conexion: outcome.impresora.conexion,
      },
      outcome.tenantId,
    );

    return outcome.impresora;
  }

  async updateImpresora(id: number, dto: UpdateImpresoraDto, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const actual = await tx.impresora.findUnique({ where: { id } });
      if (!actual) throw new NotFoundException('IMPRESORA_NO_ENCONTRADA');

      const nuevoTipo = dto.tipo ?? actual.tipo;
      if (dto.esPredeterminada === true) {
        await tx.impresora.updateMany({
          where: { tenantId, tipo: nuevoTipo, id: { not: id } },
          data: { esPredeterminada: false },
        });
      }

      const actualizada = await tx.impresora.update({
        where: { id },
        data: {
          ...(dto.nombre !== undefined ? { nombre: dto.nombre } : {}),
          ...(dto.tipo !== undefined ? { tipo: dto.tipo } : {}),
          ...(dto.conexion !== undefined ? { conexion: dto.conexion } : {}),
          ...(dto.ipAddress !== undefined ? { ipAddress: dto.ipAddress } : {}),
          ...(dto.puerto !== undefined ? { puerto: dto.puerto } : {}),
          ...(dto.usbDispositivo !== undefined ? { usbDispositivo: dto.usbDispositivo } : {}),
          ...(dto.anchoMm !== undefined ? { anchoMm: dto.anchoMm } : {}),
          ...(dto.esPredeterminada !== undefined ? { esPredeterminada: dto.esPredeterminada } : {}),
          ...(dto.activa !== undefined ? { activa: dto.activa } : {}),
        },
      });

      return { actualizada, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'ACTUALIZAR_IMPRESORA',
      'impresoras',
      id.toString(),
      null,
      { nombre: outcome.actualizada.nombre, activa: outcome.actualizada.activa },
      outcome.tenantId,
    );

    return outcome.actualizada;
  }

  async deleteImpresora(id: number, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const actual = await tx.impresora.findUnique({ where: { id } });
      if (!actual) throw new NotFoundException('IMPRESORA_NO_ENCONTRADA');

      await tx.categoria.updateMany({
        where: { tenantId, impresoraId: id },
        data: { impresoraId: null },
      });

      await tx.impresora.delete({ where: { id } });
      return { nombre: actual.nombre, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'ELIMINAR_IMPRESORA',
      'impresoras',
      id.toString(),
      null,
      { nombre: outcome.nombre },
      outcome.tenantId,
    );

    return { deleted: true, id };
  }

  async getRuteoEstaciones() {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const [tenant, impresoras, categorias] = await Promise.all([
        tx.tenant.findUnique({
          where: { id: tenantId },
          select: { impresionAutoComanda: true },
        }),
        tx.impresora.findMany({
          orderBy: [{ esPredeterminada: 'desc' }, { id: 'asc' }],
        }),
        tx.categoria.findMany({
          where: { deletedAt: null, activa: true },
          orderBy: { orden: 'asc' },
          include: { impresora: true },
        }),
      ]);

      return {
        impresionAutoComanda: tenant?.impresionAutoComanda ?? true,
        impresoras,
        categorias,
      };
    });
  }

  async updateRuteoEstaciones(dto: UpdateRuteoEstacionesDto, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      if (typeof dto.impresionAutoComanda === 'boolean') {
        await tx.tenant.update({
          where: { id: tenantId },
          data: { impresionAutoComanda: dto.impresionAutoComanda },
        });
      }

      if (dto.asignaciones && dto.asignaciones.length > 0) {
        const impresoraIds = Array.from(
          new Set(
            dto.asignaciones
              .map((a) => a.impresoraId)
              .filter((id): id is number => typeof id === 'number'),
          ),
        );

        if (impresoraIds.length > 0) {
          const validPrinters = await tx.impresora.findMany({
            where: { tenantId, id: { in: impresoraIds } },
            select: { id: true },
          });
          if (validPrinters.length !== impresoraIds.length) {
            throw new BadRequestException('IMPRESORA_INVALIDA_EN_RUTEO');
          }
        }

        for (const asig of dto.asignaciones) {
          const cat = await tx.categoria.findFirst({
            where: { id: asig.categoriaId, tenantId, deletedAt: null },
          });
          if (!cat) {
            throw new NotFoundException('CATEGORIA_NO_ENCONTRADA');
          }
          await tx.categoria.update({
            where: { id: cat.id },
            data: { impresoraId: asig.impresoraId ?? null },
          });
        }
      }

      return { tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'CONFIGURAR_RUTEO',
      'impresoras',
      'ruteo',
      null,
      {
        impresionAutoComanda: dto.impresionAutoComanda,
        asignacionesCount: dto.asignaciones?.length ?? 0,
      },
      outcome.tenantId,
    );

    return this.getRuteoEstaciones();
  }

  /**
   * Encola los trabajos de impresión de comanda dentro de la misma transacción
   * en la que se envía una ronda a cocina (garantizando atomicidad e idempotencia).
   */
  async encolarComandaEnTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    ordenId: bigint,
    ronda: number,
    opciones?: {
      esReimpresion?: boolean;
      reimpresionToken?: string;
      forzarImpresoraId?: number;
      ignorarAutoToggle?: boolean;
    },
  ): Promise<PrintJob[]> {
    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { nombre: true, impresionAutoComanda: true },
    });

    const autoEnabled = tenant?.impresionAutoComanda ?? true;
    if (!autoEnabled && !opciones?.ignorarAutoToggle && !opciones?.esReimpresion) {
      return [];
    }

    const orden = await tx.orden.findUnique({
      where: { id: ordenId },
      include: {
        mesa: true,
        mesero: { select: { id: true, nombreCompleto: true } },
        detalles: {
          where: { ronda },
          include: {
            producto: {
              include: { categoria: true },
            },
          },
        },
      },
    });

    if (!orden || orden.detalles.length === 0) {
      return [];
    }

    const impresorasDb = await tx.impresora.findMany({
      where: { tenantId, activa: true },
      orderBy: { id: 'asc' },
    });

    const impresorasEstacion: ImpresoraEstacion[] = impresorasDb.map((imp) => ({
      id: imp.id,
      nombre: imp.nombre,
      tipo: imp.tipo,
      activa: imp.activa,
      esPredeterminada: imp.esPredeterminada,
      anchoMm: imp.anchoMm,
    }));

    const itemsRuteo: RuteoItemInput[] = orden.detalles.map((d) => ({
      detalleId: d.id.toString(),
      productoId: d.productoId,
      nombreProducto: d.producto.nombre,
      cantidad: d.cantidad,
      notas: d.notas,
      modificadores: this.parseModificadores(d.modificadores),
      categoriaId: d.producto.categoriaId,
      categoriaNombre: d.producto.categoria.nombre,
      categoriaImpresoraId: opciones?.forzarImpresoraId ?? d.producto.categoria.impresoraId,
    }));

    const lotes = ruteoPorEstacion(itemsRuteo, impresorasEstacion);
    const jobsCreados: PrintJob[] = [];

    const referencia = construirReferenciaJob('COMANDA', {
      ordenId: orden.id.toString(),
      ronda,
      esReimpresion: opciones?.esReimpresion ?? false,
      reimpresionToken: opciones?.reimpresionToken,
    });

    for (const lote of lotes) {
      const payload: Prisma.InputJsonObject = {
        restaurante: tenant?.nombre ?? 'GastroManager MX',
        folio: orden.folio,
        ordenId: orden.id.toString(),
        mesa: orden.mesa?.numeroMesa ?? 'Para llevar',
        mesero: orden.mesero.nombreCompleto,
        ronda,
        estacion: lote.impresora.nombre,
        anchoMm: lote.impresora.anchoMm,
        esReimpresion: opciones?.esReimpresion ?? false,
        fechaHora: new Date().toISOString(),
        items: lote.items.map((it) => ({
          cantidad: it.cantidad,
          nombre: it.nombreProducto,
          notas: it.notas ?? null,
          modificadores: (it.modificadores ?? []).map((m) => m.nombre),
        })),
      };

      const job = await tx.printJob.upsert({
        where: {
          tenantId_tipo_referencia_impresoraId: {
            tenantId,
            tipo: 'COMANDA',
            referencia,
            impresoraId: lote.impresora.id,
          },
        },
        update: {},
        create: {
          tenantId,
          impresoraId: lote.impresora.id,
          tipo: 'COMANDA',
          referencia,
          ordenId: orden.id,
          ronda,
          estado: 'PENDIENTE',
          esReimpresion: opciones?.esReimpresion ?? false,
          payload,
        },
      });

      jobsCreados.push(job);
    }

    return jobsCreados;
  }

  emitirEventosJobsCreados(tenantId: string, jobs: PrintJob[]): void {
    for (const job of jobs) {
      this.realtime.emit(tenantId, 'print.job_creado', {
        jobId: job.id,
        impresoraId: job.impresoraId,
        tipo: job.tipo,
        referencia: job.referencia,
        esReimpresion: job.esReimpresion,
      });
    }
  }

  async encolarTicketOrden(
    ordenIdInput: bigint | string | number,
    actorId?: number,
    opciones?: {
      esReimpresion?: boolean;
      reimpresionToken?: string;
      impresoraId?: number;
      motivo?: string;
    },
  ) {
    const ordenId = BigInt(ordenIdInput);
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const [tenant, orden, impresorasDb] = await Promise.all([
        tx.tenant.findUnique({ where: { id: tenantId } }),
        tx.orden.findUnique({
          where: { id: ordenId },
          include: {
            mesa: true,
            mesero: { select: { id: true, nombreCompleto: true } },
            detalles: {
              where: { estado: { not: 'cancelado' } },
              include: { producto: true },
            },
            pagos: true,
            propinas: true,
          },
        }),
        tx.impresora.findMany({ where: { tenantId, activa: true } }),
      ]);

      if (!orden) throw new NotFoundException('ORDEN_NO_ENCONTRADA');

      const impresorasEstacion: ImpresoraEstacion[] = impresorasDb.map((imp) => ({
        id: imp.id,
        nombre: imp.nombre,
        tipo: imp.tipo,
        activa: imp.activa,
        esPredeterminada: imp.esPredeterminada,
        anchoMm: imp.anchoMm,
      }));

      const targetImpresora = opciones?.impresoraId
        ? (impresorasEstacion.find((i) => i.id === opciones.impresoraId) ?? null)
        : resolverImpresoraCaja(impresorasEstacion);

      if (!targetImpresora) {
        throw new ConflictException('SIN_IMPRESORA_CAJA_ACTIVA');
      }

      const referencia = construirReferenciaJob('TICKET', {
        ordenId: orden.id.toString(),
        esReimpresion: opciones?.esReimpresion ?? false,
        reimpresionToken: opciones?.reimpresionToken,
      });

      const propinaTotal = orden.propinas.reduce(
        (acc, p) => acc.plus(p.montoTotal),
        new Prisma.Decimal(0),
      );

      const payload: Prisma.InputJsonObject = {
        restaurante: tenant?.nombre ?? 'GastroManager MX',
        folio: orden.folio,
        ordenId: orden.id.toString(),
        mesa: orden.mesa?.numeroMesa ?? 'Para llevar',
        mesero: orden.mesero.nombreCompleto,
        fechaHora: new Date().toISOString(),
        anchoMm: targetImpresora.anchoMm,
        esReimpresion: opciones?.esReimpresion ?? false,
        subtotal: orden.subtotal.toFixed(2),
        descuento: orden.descuento.toFixed(2),
        impuestos: orden.impuestos.toFixed(2),
        propina: propinaTotal.toFixed(2),
        total: orden.total.toFixed(2),
        qrFacturacionUrl: `${(process.env.APP_WEB_URL || 'http://localhost:3000').replace(/\/$/, '')}/autofactura/${signAutofacturaToken(
          { tenantId, ordenId: orden.id },
          process.env.FISCAL_QR_HMAC_SECRET || process.env.JWT_SECRET || 'dev-qr-secret',
        )}`,
        items: orden.detalles.map((d) => ({
          cantidad: d.cantidad,
          nombre: d.producto.nombre,
          precioUnitario: d.precioUnitario.toFixed(2),
          importe: d.precioUnitario.mul(d.cantidad).toFixed(2),
          modificadores: this.parseModificadores(d.modificadores).map((m) => ({
            nombre: m.nombre,
            precioExtra: m.precioExtra ?? '0.00',
          })),
        })),
        pagos: orden.pagos.map((p) => ({
          metodoPago: p.metodoPago,
          monto: p.monto.toFixed(2),
        })),
      };

      const job = await tx.printJob.upsert({
        where: {
          tenantId_tipo_referencia_impresoraId: {
            tenantId,
            tipo: 'TICKET',
            referencia,
            impresoraId: targetImpresora.id,
          },
        },
        update: {},
        create: {
          tenantId,
          impresoraId: targetImpresora.id,
          tipo: 'TICKET',
          referencia,
          ordenId: orden.id,
          estado: 'PENDIENTE',
          esReimpresion: opciones?.esReimpresion ?? false,
          payload,
        },
      });

      return { job, tenantId, folio: orden.folio };
    });

    if (opciones?.esReimpresion) {
      await this.audit.record(
        actorId ?? null,
        'REIMPRIMIR',
        'print_jobs',
        outcome.job.id,
        null,
        {
          tipo: 'TICKET',
          ordenId: ordenId.toString(),
          folio: outcome.folio,
          motivo: opciones.motivo ?? 'Reimpresión solicitada en caja',
        },
        outcome.tenantId,
      );
    }

    this.emitirEventosJobsCreados(outcome.tenantId, [outcome.job]);
    return outcome.job;
  }

  async encolarCorteTurno(
    turnoId: number,
    actorId?: number,
    opciones?: {
      esReimpresion?: boolean;
      reimpresionToken?: string;
      impresoraId?: number;
      motivo?: string;
    },
  ) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const [tenant, turno, impresorasDb] = await Promise.all([
        tx.tenant.findUnique({ where: { id: tenantId } }),
        tx.turno.findUnique({
          where: { id: turnoId },
          include: { responsable: { select: { id: true, nombreCompleto: true } } },
        }),
        tx.impresora.findMany({ where: { tenantId, activa: true } }),
      ]);

      if (!turno) throw new NotFoundException('TURNO_NO_ENCONTRADO');
      if (turno.status !== 'cerrado') {
        throw new ConflictException('TURNO_NO_CERRADO');
      }

      const impresorasEstacion: ImpresoraEstacion[] = impresorasDb.map((imp) => ({
        id: imp.id,
        nombre: imp.nombre,
        tipo: imp.tipo,
        activa: imp.activa,
        esPredeterminada: imp.esPredeterminada,
        anchoMm: imp.anchoMm,
      }));

      const targetImpresora = opciones?.impresoraId
        ? (impresorasEstacion.find((i) => i.id === opciones.impresoraId) ?? null)
        : resolverImpresoraCaja(impresorasEstacion);

      if (!targetImpresora) {
        throw new ConflictException('SIN_IMPRESORA_CAJA_ACTIVA');
      }

      const referencia = construirReferenciaJob('CORTE', {
        turnoId: turno.id,
        esReimpresion: opciones?.esReimpresion ?? false,
        reimpresionToken: opciones?.reimpresionToken,
      });

      const payload: Prisma.InputJsonObject = {
        restaurante: tenant?.nombre ?? 'GastroManager MX',
        turnoId: turno.id,
        responsable: turno.responsable.nombreCompleto,
        fechaApertura: turno.fechaApertura.toISOString(),
        fechaCierre: (turno.fechaCierre ?? new Date()).toISOString(),
        anchoMm: targetImpresora.anchoMm,
        esReimpresion: opciones?.esReimpresion ?? false,
        desgloseZ: (turno.desgloseZ ?? {}) as Prisma.InputJsonValue,
      };

      const job = await tx.printJob.upsert({
        where: {
          tenantId_tipo_referencia_impresoraId: {
            tenantId,
            tipo: 'CORTE',
            referencia,
            impresoraId: targetImpresora.id,
          },
        },
        update: {},
        create: {
          tenantId,
          impresoraId: targetImpresora.id,
          tipo: 'CORTE',
          referencia,
          turnoId: turno.id,
          estado: 'PENDIENTE',
          esReimpresion: opciones?.esReimpresion ?? false,
          payload,
        },
      });

      return { job, tenantId };
    });

    if (opciones?.esReimpresion) {
      await this.audit.record(
        actorId ?? null,
        'REIMPRIMIR',
        'print_jobs',
        outcome.job.id,
        null,
        {
          tipo: 'CORTE',
          turnoId,
          motivo: opciones.motivo ?? 'Reimpresión de corte Z',
        },
        outcome.tenantId,
      );
    }

    this.emitirEventosJobsCreados(outcome.tenantId, [outcome.job]);
    return outcome.job;
  }

  async encolarPruebaImpresora(impresoraId: number, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const [tenant, impresora] = await Promise.all([
        tx.tenant.findUnique({ where: { id: tenantId } }),
        tx.impresora.findUnique({ where: { id: impresoraId } }),
      ]);

      if (!impresora) throw new NotFoundException('IMPRESORA_NO_ENCONTRADA');

      const referencia = construirReferenciaJob('PRUEBA', {
        impresoraId: impresora.id,
        reimpresionToken: randomUUID(),
      });

      const payload: Prisma.InputJsonObject = {
        restaurante: tenant?.nombre ?? 'GastroManager MX',
        impresoraNombre: impresora.nombre,
        tipo: impresora.tipo,
        conexion: impresora.conexion,
        ipAddress: impresora.ipAddress ?? null,
        puerto: impresora.puerto ?? 9100,
        anchoMm: impresora.anchoMm,
        fechaHora: new Date().toISOString(),
        textoPrueba: 'Piña colada · Jalapeño · Cuenta N.º 1',
      };

      const job = await tx.printJob.create({
        data: {
          tenantId,
          impresoraId: impresora.id,
          tipo: 'PRUEBA',
          referencia,
          estado: 'PENDIENTE',
          esReimpresion: false,
          payload,
        },
      });

      return { job, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'PRUEBA_IMPRESION',
      'print_jobs',
      outcome.job.id,
      null,
      { impresoraId },
      outcome.tenantId,
    );

    this.emitirEventosJobsCreados(outcome.tenantId, [outcome.job]);
    return outcome.job;
  }

  async reimprimir(dto: ReimprimirJobDto, actorId: number) {
    const reimpresionToken = randomUUID();

    if (dto.tipo === 'TICKET') {
      if (!dto.ordenId) throw new BadRequestException('ORDEN_ID_REQUERIDO');
      return this.encolarTicketOrden(dto.ordenId, actorId, {
        esReimpresion: true,
        reimpresionToken,
        impresoraId: dto.impresoraId,
        motivo: dto.motivo,
      });
    }

    if (dto.tipo === 'CORTE') {
      if (!dto.turnoId) throw new BadRequestException('TURNO_ID_REQUERIDO');
      return this.encolarCorteTurno(dto.turnoId, actorId, {
        esReimpresion: true,
        reimpresionToken,
        impresoraId: dto.impresoraId,
        motivo: dto.motivo,
      });
    }

    if (dto.tipo === 'COMANDA') {
      if (!dto.ordenId) throw new BadRequestException('ORDEN_ID_REQUERIDO');
      const ronda = dto.ronda ?? 1;
      const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
        const jobs = await this.encolarComandaEnTx(tx, tenantId, BigInt(dto.ordenId!), ronda, {
          esReimpresion: true,
          reimpresionToken,
          forzarImpresoraId: dto.impresoraId,
          ignorarAutoToggle: true,
        });
        return { jobs, tenantId };
      });

      if (outcome.jobs.length === 0) {
        throw new ConflictException('SIN_ITEMS_O_IMPRESORA_PARA_COMANDA');
      }

      for (const job of outcome.jobs) {
        await this.audit.record(
          actorId,
          'REIMPRIMIR',
          'print_jobs',
          job.id,
          null,
          {
            tipo: 'COMANDA',
            ordenId: dto.ordenId.toString(),
            ronda,
            motivo: dto.motivo ?? 'Reimpresión de comanda',
          },
          outcome.tenantId,
        );
      }

      this.emitirEventosJobsCreados(outcome.tenantId, outcome.jobs);
      return outcome.jobs;
    }

    throw new BadRequestException('TIPO_REIMPRESION_INVALIDO');
  }

  async findAllJobs(estado?: string) {
    return this.prisma.withTenant(async (tx) => {
      return tx.printJob.findMany({
        where: estado ? { estado } : undefined,
        include: {
          impresora: {
            select: { id: true, nombre: true, tipo: true, anchoMm: true, conexion: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // AGENTES DE IMPRESIÓN (Emparejamiento de un solo uso y autenticación hash)
  // ──────────────────────────────────────────────────────────────────────────

  private hashSha256(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private generatePairingCode(): string {
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    const bytes = randomBytes(6);
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
    return `GM-${suffix}`;
  }

  async crearEmparejamientoAgente(dto: CreateAgenteEmparejamientoDto, actorId?: number) {
    const codigo = this.generatePairingCode();
    const pairingCodeHash = this.hashSha256(codigo);
    const pairingExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const agente = await tx.printAgent.create({
        data: {
          tenantId,
          nombre: dto.nombre.trim(),
          estado: 'PENDIENTE_EMPAREJAR',
          pairingCodeHash,
          pairingExpiresAt,
        },
      });
      return { agente, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'EMPAREJAR_AGENTE',
      'print_agents',
      outcome.agente.id,
      null,
      {
        nombre: outcome.agente.nombre,
        expiraEn: pairingExpiresAt.toISOString(),
      },
      outcome.tenantId,
    );

    return {
      id: outcome.agente.id,
      nombre: outcome.agente.nombre,
      estado: outcome.agente.estado,
      codigo,
      expiraEn: pairingExpiresAt.toISOString(),
    };
  }

  async listarAgentes() {
    return this.prisma.withTenant(async (tx) => {
      return tx.printAgent.findMany({
        select: {
          id: true,
          nombre: true,
          estado: true,
          version: true,
          ultimoSeen: true,
          pairingExpiresAt: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async revocarAgente(agentId: string, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const actual = await tx.printAgent.findUnique({ where: { id: agentId } });
      if (!actual) {
        throw new NotFoundException('AGENTE_NO_ENCONTRADO');
      }

      const actualizado = await tx.printAgent.update({
        where: { id: agentId },
        data: {
          estado: 'REVOCADO',
          credentialHash: null,
          pairingCodeHash: null,
          pairingExpiresAt: null,
        },
        select: {
          id: true,
          nombre: true,
          estado: true,
          updatedAt: true,
        },
      });

      return { actualizado, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'REVOCAR_AGENTE',
      'print_agents',
      agentId,
      null,
      { nombre: outcome.actualizado.nombre },
      outcome.tenantId,
    );

    this.realtime.emit(outcome.tenantId, 'print.agente_actualizado', {
      agentId: outcome.actualizado.id,
      estado: outcome.actualizado.estado,
    });

    return outcome.actualizado;
  }

  async canjearCodigoAgente(dto: CanjearCodigoAgenteDto) {
    const normalizedCode = dto.codigo.trim().toUpperCase();
    const codeHash = this.hashSha256(normalizedCode);

    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        nombre: string;
        estado: string;
        pairing_expires_at: Date | null;
      }>
    >`SELECT id, tenant_id, nombre, estado, pairing_expires_at FROM app_find_agent_by_pairing_code(${codeHash})`;

    if (rows.length === 0) {
      throw new UnauthorizedException('CODIGO_EMPAREJAMIENTO_INVALIDO');
    }

    const row = rows[0];
    if (
      row.estado !== 'PENDIENTE_EMPAREJAR' ||
      !row.pairing_expires_at ||
      new Date(row.pairing_expires_at).getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('CODIGO_EMPAREJAMIENTO_EXPIRADO_O_USADO');
    }

    const credencial = `gmpa_${randomBytes(32).toString('hex')}`;
    const credentialHash = this.hashSha256(credencial);
    const now = new Date();

    const { agente, impresoras } = await this.prisma.runAsTenant(
      row.tenant_id,
      async (tx, tenantId) => {
        const updatedAgent = await tx.printAgent.update({
          where: { id: row.id },
          data: {
            estado: 'ACTIVO',
            pairingCodeHash: null,
            pairingExpiresAt: null,
            credentialHash,
            version: dto.version ?? null,
            ultimoSeen: now,
          },
          select: {
            id: true,
            tenantId: true,
            nombre: true,
            estado: true,
          },
        });

        const activePrinters = await tx.impresora.findMany({
          where: { tenantId, activa: true },
          orderBy: { id: 'asc' },
        });

        return { agente: updatedAgent, impresoras: activePrinters };
      },
    );

    await this.audit.record(
      null,
      'EMPAREJAR_AGENTE',
      'print_agents',
      agente.id,
      null,
      {
        nombre: agente.nombre,
        hostname: dto.hostname ?? null,
        ipLocal: dto.ipLocal ?? null,
      },
      row.tenant_id,
    );

    this.realtime.emit(row.tenant_id, 'print.agente_actualizado', {
      agentId: agente.id,
      nombre: agente.nombre,
      estado: agente.estado,
      ultimoSeen: now.toISOString(),
    });

    return {
      agentId: agente.id,
      tenantId: agente.tenantId,
      nombre: agente.nombre,
      credencial,
      impresoras,
    };
  }

  private async authenticatePrintAgent(rawCredential: string | undefined): Promise<{
    id: string;
    tenantId: string;
    nombre: string;
  }> {
    const token = rawCredential?.trim();
    if (!token) {
      throw new UnauthorizedException('CREDENCIAL_AGENTE_NO_PROVISTA');
    }

    const credHash = this.hashSha256(token);
    const rows = await this.prisma.$queryRaw<
      Array<{ id: string; tenant_id: string; nombre: string; estado: string }>
    >`SELECT id, tenant_id, nombre, estado FROM app_authenticate_print_agent(${credHash})`;

    if (rows.length === 0 || rows[0].estado !== 'ACTIVO') {
      throw new UnauthorizedException('CREDENCIAL_AGENTE_INVALIDA_O_REVOCADA');
    }

    return {
      id: rows[0].id,
      tenantId: rows[0].tenant_id,
      nombre: rows[0].nombre,
    };
  }

  async obtenerTrabajoPendienteAgente(rawCredential: string | undefined) {
    const agent = await this.authenticatePrintAgent(rawCredential);
    const now = new Date();

    return this.prisma.runAsTenant(agent.tenantId, async (tx, tenantId) => {
      await tx.printAgent.update({
        where: { id: agent.id },
        data: { ultimoSeen: now },
      });

      const jobs = await tx.printJob.findMany({
        where: {
          tenantId,
          estado: { in: ['PENDIENTE', 'IMPRIMIENDO'] },
          intentos: { lt: 5 },
        },
        include: {
          impresora: true,
        },
        orderBy: { createdAt: 'asc' },
        take: 25,
      });

      const pendingIds = jobs.filter((j) => j.estado === 'PENDIENTE').map((j) => j.id);
      if (pendingIds.length > 0) {
        await tx.printJob.updateMany({
          where: { id: { in: pendingIds }, tenantId },
          data: { estado: 'IMPRIMIENDO' },
        });
      }

      const impresoras = await tx.impresora.findMany({
        where: { tenantId, activa: true },
        orderBy: { id: 'asc' },
      });

      return {
        agentId: agent.id,
        tenantId,
        jobs: jobs.map((j) => ({
          ...j,
          ordenId: j.ordenId ? j.ordenId.toString() : null,
          estado: pendingIds.includes(j.id) ? 'IMPRIMIENDO' : j.estado,
        })),
        impresoras,
      };
    });
  }

  async confirmarTrabajoAgente(
    rawCredential: string | undefined,
    jobId: string,
    dto: AckPrintJobDto,
  ) {
    const agent = await this.authenticatePrintAgent(rawCredential);

    const updated = await this.prisma.runAsTenant(agent.tenantId, async (tx, tenantId) => {
      const actual = await tx.printJob.findFirst({
        where: { id: jobId, tenantId },
      });
      if (!actual) {
        throw new NotFoundException('PRINT_JOB_NO_ENCONTRADO');
      }

      const nuevoIntentos = dto.intentos ?? actual.intentos + 1;
      return tx.printJob.update({
        where: { id: actual.id },
        data: {
          estado: dto.estado,
          error: dto.estado === 'OK' ? null : (dto.error ?? 'Error al imprimir en agente local'),
          intentos: nuevoIntentos,
        },
      });
    });

    this.realtime.emit(agent.tenantId, 'print.job_actualizado', {
      jobId: updated.id,
      impresoraId: updated.impresoraId,
      tipo: updated.tipo,
      estado: updated.estado,
      error: updated.error,
      intentos: updated.intentos,
    });

    return {
      ...updated,
      ordenId: updated.ordenId ? updated.ordenId.toString() : null,
    };
  }

  async registrarHeartbeatAgente(rawCredential: string | undefined, dto: HeartbeatAgenteDto) {
    const agent = await this.authenticatePrintAgent(rawCredential);
    const now = new Date();

    const impresorasActualizadas = await this.prisma.runAsTenant(
      agent.tenantId,
      async (tx, tenantId) => {
        await tx.printAgent.update({
          where: { id: agent.id },
          data: {
            ultimoSeen: now,
            ...(dto.version !== undefined ? { version: dto.version } : {}),
          },
        });

        if (dto.impresoras && dto.impresoras.length > 0) {
          for (const item of dto.impresoras) {
            await tx.impresora.updateMany({
              where: { id: item.impresoraId, tenantId },
              data: {
                estadoConexion: item.estadoConexion,
                ultimoHeartbeat: now,
              },
            });
          }
        }

        return tx.impresora.findMany({
          where: { tenantId },
          orderBy: [{ esPredeterminada: 'desc' }, { id: 'asc' }],
        });
      },
    );

    this.realtime.emit(agent.tenantId, 'print.impresoras_estado', {
      agentId: agent.id,
      timestamp: now.toISOString(),
      impresoras: impresorasActualizadas.map((imp) => ({
        id: imp.id,
        nombre: imp.nombre,
        estadoConexion: imp.estadoConexion,
        ultimoHeartbeat: imp.ultimoHeartbeat ? imp.ultimoHeartbeat.toISOString() : null,
      })),
    });

    return {
      ok: true,
      agentId: agent.id,
      tenantId: agent.tenantId,
      timestamp: now.toISOString(),
    };
  }
}
