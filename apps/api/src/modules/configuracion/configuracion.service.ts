import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateZonaDto,
  CreateMesaDto,
  CreatePersonalDto,
  UpdatePersonalDto,
  AbrirTurnoDto,
  CerrarTurnoDto,
  CajaMovimientoDto,
} from './dto';
import { AuditService } from '../audit/audit.service';
import { LimitsService } from '../billing/limits.service';
import { JwtUserPayload } from '../../common/interfaces/authenticated-request.interface';

const Decimal = Prisma.Decimal;

interface TurnoLockRow {
  id: number;
  status: string;
  monto_apertura: Prisma.Decimal;
}

@Injectable()
export class ConfiguracionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly limits: LimitsService,
  ) {}

  async createZona(dto: CreateZonaDto) {
    return this.prisma.withTenant(async (tx, tenantId) =>
      tx.zona.create({ data: { tenantId, nombre: dto.nombre, orden: dto.orden ?? 0 } }),
    );
  }

  async findAllZonas() {
    return this.prisma.withTenant(async (tx) =>
      tx.zona.findMany({
        where: { activa: true },
        include: { mesas: { where: { deletedAt: null }, orderBy: { numeroMesa: 'asc' } } },
        orderBy: { orden: 'asc' },
      }),
    );
  }

  async deactivateZona(id: number, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const zona = await tx.zona.findUnique({
        where: { id },
        include: { mesas: { where: { deletedAt: null } } },
      });
      if (!zona) throw new NotFoundException('ZONA_NO_ENCONTRADA');

      const hayOcupadas = zona.mesas.some((m) => m.estado === 'ocupada');
      if (hayOcupadas) {
        throw new ConflictException('ZONA_CON_MESAS_OCUPADAS');
      }

      const ahora = new Date();
      await tx.mesa.updateMany({
        where: { zonaId: id, deletedAt: null },
        data: { deletedAt: ahora },
      });
      const res = await tx.zona.update({
        where: { id },
        data: { activa: false },
      });
      return { res, nombre: zona.nombre, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'DESACTIVAR_ZONA',
      'zonas',
      id.toString(),
      null,
      { nombre: outcome.nombre },
      outcome.tenantId,
    );
    return outcome.res;
  }

  async createMesa(dto: CreateMesaDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      await this.limits.assertPuedeCrearMesa(tx, tenantId);
      return tx.mesa.create({
        data: {
          tenantId,
          numeroMesa: dto.numeroMesa,
          zonaId: dto.zonaId,
          capacidad: dto.capacidad ?? 4,
        },
        include: { zona: true },
      });
    });
  }

  async findAllMesas() {
    return this.prisma.withTenant(async (tx) =>
      tx.mesa.findMany({
        where: { deletedAt: null, zona: { activa: true } },
        include: { zona: true },
        orderBy: { numeroMesa: 'asc' },
      }),
    );
  }

  async updateMesa(id: number, dto: Partial<CreateMesaDto>) {
    return this.prisma.withTenant(async (tx) => tx.mesa.update({ where: { id }, data: dto }));
  }

  async deactivateMesa(id: number, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const mesa = await tx.mesa.findUnique({ where: { id } });
      if (!mesa || mesa.deletedAt) throw new NotFoundException('MESA_NO_ENCONTRADA');
      if (mesa.estado === 'ocupada') {
        throw new ConflictException('MESA_OCUPADA');
      }
      const res = await tx.mesa.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
      return { res, numeroMesa: mesa.numeroMesa, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'ELIMINAR_MESA',
      'mesas',
      id.toString(),
      null,
      { numeroMesa: outcome.numeroMesa },
      outcome.tenantId,
    );
    return outcome.res;
  }

  async liberarMesa(id: number) {
    return this.prisma.withTenant(async (tx) =>
      tx.mesa.update({ where: { id }, data: { estado: 'disponible' } }),
    );
  }

  async createPersonal(dto: CreatePersonalDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      await this.limits.assertPuedeCrearUsuario(tx, tenantId);
      const passwordHash = await bcrypt.hash(dto.password, 12);
      const pinAcceso = dto.pin ? await bcrypt.hash(dto.pin, 12) : null;
      return tx.personal.create({
        data: {
          tenantId,
          nombreCompleto: dto.nombreCompleto,
          username: dto.username,
          passwordHash,
          pinAcceso,
          rolId: dto.rolId,
          activo: true,
        },
        include: { rol: true },
      });
    });
  }

  async findAllPersonal() {
    return this.prisma.withTenant(async (tx) =>
      tx.personal.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          nombreCompleto: true,
          username: true,
          activo: true,
          rol: true,
          createdAt: true,
        },
        orderBy: { id: 'asc' },
      }),
    );
  }

  async updatePersonal(id: number, dto: UpdatePersonalDto) {
    return this.prisma.withTenant(async (tx) => {
      const personal = await tx.personal.findUnique({ where: { id } });
      if (!personal || personal.deletedAt) {
        throw new NotFoundException('PERSONAL_NO_ENCONTRADO');
      }

      const data: Prisma.PersonalUncheckedUpdateInput = {};
      if (dto.nombreCompleto) data.nombreCompleto = dto.nombreCompleto;
      if (dto.username) data.username = dto.username;
      if (dto.rolId) data.rolId = dto.rolId;
      if (typeof dto.activo === 'boolean') data.activo = dto.activo;
      if (dto.password && dto.password.trim().length >= 8) {
        data.passwordHash = await bcrypt.hash(dto.password, 12);
      }
      if (dto.pin && dto.pin.trim().length >= 4) {
        data.pinAcceso = await bcrypt.hash(dto.pin, 12);
      } else if (dto.pin === '') {
        data.pinAcceso = null;
      }

      return tx.personal.update({
        where: { id },
        data,
        select: {
          id: true,
          nombreCompleto: true,
          username: true,
          activo: true,
          rol: true,
          createdAt: true,
        },
      });
    });
  }

  async deactivatePersonal(id: number, actorId?: number) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const personal = await tx.personal.findUnique({ where: { id } });
      if (!personal || personal.deletedAt) {
        throw new NotFoundException('PERSONAL_NO_ENCONTRADO');
      }
      if (actorId && personal.id === actorId) {
        throw new ConflictException('NO_PUEDES_ELIMINAR_TU_PROPIO_USUARIO');
      }

      const res = await tx.personal.update({
        where: { id },
        data: { activo: false, deletedAt: new Date() },
      });
      return { res, username: personal.username, tenantId };
    });

    await this.audit.record(
      actorId ?? null,
      'ELIMINAR_PERSONAL',
      'personal',
      id.toString(),
      null,
      { username: outcome.username },
      outcome.tenantId,
    );

    return outcome.res;
  }

  async findAllRoles() {
    return this.prisma.withTenant(async (tx) =>
      tx.role.findMany({ orderBy: { nombre: 'asc' } }),
    );
  }

  // --- TURNOS Y CAJA Z ---

  async abrirTurno(dto: AbrirTurnoDto, personalId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const turnoActivo = await tx.turno.findFirst({ where: { status: 'abierto' } });
      if (turnoActivo) {
        throw new ConflictException('TURNO_ACTIVO_EXISTENTE');
      }

      return tx.turno.create({
        data: {
          tenantId,
          personalId,
          montoApertura: new Decimal(dto.montoApertura),
          status: 'abierto',
        },
      });
    });
  }

  async registrarMovimientoCaja(turnoId: number, dto: CajaMovimientoDto, user: JwtUserPayload) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const turno = await tx.turno.findUnique({ where: { id: turnoId } });
      if (!turno || turno.status !== 'abierto') {
        throw new ConflictException('TURNO_NO_ABIERTO');
      }

      const movimiento = await tx.cajaMovimiento.create({
        data: {
          tenantId,
          turnoId,
          tipo: dto.tipo,
          monto: new Decimal(dto.monto),
          motivo: dto.motivo,
          personalId: user.sub,
        },
      });

      return { movimiento, tenantId };
    });

    await this.audit.record(
      user.sub,
      dto.tipo,
      'caja_movimientos',
      outcome.movimiento.id.toString(),
      null,
      { monto: new Decimal(dto.monto).toFixed(2), motivo: dto.motivo },
      outcome.tenantId,
    );
    return outcome.movimiento;
  }

  async cerrarTurno(turnoId: number, dto: CerrarTurnoDto, user: JwtUserPayload) {
    const outcome = await this.prisma.withTenant(async (tx, tenantId) => {
      const turnoRows = await tx.$queryRaw<TurnoLockRow[]>`
        SELECT id, status, monto_apertura FROM turnos WHERE id = ${turnoId} FOR UPDATE
      `;
      if (turnoRows.length === 0 || turnoRows[0].status !== 'abierto') {
        throw new ConflictException('TURNO_NO_ABIERTO');
      }
      const lockedTurno = turnoRows[0];

      const openOrders = await tx.orden.count({
        where: { turnoId, estatus: { notIn: ['cerrada', 'cancelada'] } },
      });

      let forcedClose = false;
      if (openOrders > 0) {
        const rolNombre = user.rol;
        const canForce = rolNombre === 'gerente' || rolNombre === 'admin';
        if (dto.forzar && canForce) {
          forcedClose = true;
        } else {
          throw new ConflictException('ORDENES_ABIERTAS');
        }
      }

      const pagos = await tx.pago.findMany({
        where: {
          OR: [{ turnoId }, { orden: { turnoId } }],
        },
      });
      let efectivoCobrado = new Decimal(0);
      let otrosCobros = new Decimal(0);
      for (const p of pagos) {
        if (p.metodoPago === 'efectivo') {
          efectivoCobrado = efectivoCobrado.add(p.monto);
        } else {
          otrosCobros = otrosCobros.add(p.monto);
        }
      }

      const movimientos = await tx.cajaMovimiento.findMany({ where: { turnoId } });
      let ingresos = new Decimal(0);
      let retiros = new Decimal(0);
      for (const m of movimientos) {
        if (m.tipo === 'INGRESO') ingresos = ingresos.add(m.monto);
        if (m.tipo === 'RETIRO') retiros = retiros.add(m.monto);
      }

      const apertura = new Decimal(lockedTurno.monto_apertura);
      const esperado = apertura.add(efectivoCobrado).add(ingresos).sub(retiros);
      const fisicoNum = dto.efectivoFisico ?? dto.efectivoContado ?? 0;
      const fisico = new Decimal(fisicoNum);
      const diferencia = fisico.sub(esperado);

      const desgloseZ = {
        apertura: apertura.toFixed(2),
        efectivoTeorico: esperado.toFixed(2),
        efectivoContado: fisico.toFixed(2),
        ventasEfectivo: efectivoCobrado.toFixed(2),
        ventasOtros: otrosCobros.toFixed(2),
        ingresos: ingresos.toFixed(2),
        retiros: retiros.toFixed(2),
        esperado: esperado.toFixed(2),
        fisico: fisico.toFixed(2),
        diferencia: diferencia.toFixed(2),
      };

      const result = await tx.turno.update({
        where: { id: turnoId },
        data: {
          status: 'cerrado',
          fechaCierre: new Date(),
          montoCierre: fisico,
          efectivoEsperado: esperado,
          efectivoFisico: fisico,
          diferencia,
          desgloseZ,
        },
      });

      return { result, desgloseZ, forcedClose, tenantId };
    });

    if (outcome.forcedClose) {
      await this.audit.record(
        user.sub,
        'FORZAR_CIERRE',
        'turnos',
        turnoId.toString(),
        null,
        { motivo: dto.motivoForzado ?? 'Sin motivo' },
        outcome.tenantId,
      );
    }

    await this.audit.record(
      user.sub,
      'CERRAR',
      'turnos',
      turnoId.toString(),
      null,
      outcome.desgloseZ,
      outcome.tenantId,
    );
    return outcome.result;
  }

  async getTurnoActivo(_personalId: number) {
    return this.prisma.withTenant(async (tx) => {
      return tx.turno.findFirst({ where: { status: 'abierto' } });
    });
  }

  async getCorteZ(turnoId: number) {
    return this.prisma.withTenant(async (tx) => {
      const turno = await tx.turno.findUnique({
        where: { id: turnoId },
        select: { status: true, desgloseZ: true },
      });
      if (!turno || turno.status !== 'cerrado') {
        throw new ConflictException('TURNO_NO_CERRADO');
      }
      return turno.desgloseZ;
    });
  }
}
