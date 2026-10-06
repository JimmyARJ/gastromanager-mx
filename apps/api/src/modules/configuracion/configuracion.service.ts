import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateZonaDto, CreateMesaDto, CreatePersonalDto, AbrirTurnoDto, CerrarTurnoDto, CajaMovimientoDto } from './dto';
import * as bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';
const Decimal = Prisma.Decimal;
import { AuditService } from '../audit/audit.service';

@Injectable()
export class ConfiguracionService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async createZona(dto: CreateZonaDto) {
    return this.prisma.withTenant(async (tx, tenantId) => tx.zona.create({ data: { tenantId, nombre: dto.nombre, orden: dto.orden ?? 0 } }));
  }

  async findAllZonas() {
    return this.prisma.withTenant(async (tx, tenantId) => tx.zona.findMany({ where: { activa: true }, include: { mesas: { where: { deletedAt: null } } }, orderBy: { orden: 'asc' } }));
  }

  async createMesa(dto: CreateMesaDto) {
    return this.prisma.withTenant(async (tx, tenantId) => tx.mesa.create({ data: { tenantId, numeroMesa: dto.numeroMesa, zonaId: dto.zonaId, capacidad: dto.capacidad ?? 4 } }));
  }

  async findAllMesas() {
    return this.prisma.withTenant(async (tx, tenantId) => tx.mesa.findMany({ where: { deletedAt: null }, include: { zona: true }, orderBy: { numeroMesa: 'asc' } }));
  }

  async updateMesa(id: number, dto: Partial<CreateMesaDto>) {
    return this.prisma.withTenant(async (tx, tenantId) => tx.mesa.update({ where: { id }, data: dto }));
  }

  async createPersonal(dto: CreatePersonalDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const passwordHash = await bcrypt.hash(dto.password, 12);
      let pinAcceso: string | null = null;
      if (dto.pin) pinAcceso = await bcrypt.hash(dto.pin, 12);
      return tx.personal.create({ data: { tenantId, nombreCompleto: dto.nombreCompleto, username: dto.username, passwordHash, pinAcceso, rolId: dto.rolId, activo: true }, include: { rol: true } });
    });
  }

  async findAllPersonal() {
    return this.prisma.withTenant(async (tx, tenantId) => tx.personal.findMany({ where: { activo: true, deletedAt: null }, select: { id: true, nombreCompleto: true, username: true, activo: true, rol: true, createdAt: true } }));
  }

  async updatePersonal(id: number, dto: Partial<CreatePersonalDto>) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const data: any = {};
      if (dto.nombreCompleto) data.nombreCompleto = dto.nombreCompleto;
      if (dto.rolId) data.rolId = dto.rolId;
      if (dto.password) data.passwordHash = await bcrypt.hash(dto.password, 12);
      if (dto.pin) data.pinAcceso = await bcrypt.hash(dto.pin, 12);
      return tx.personal.update({ where: { id }, data, include: { rol: true } });
    });
  }

  async deactivatePersonal(id: number) {
    return this.prisma.withTenant(async (tx, tenantId) => tx.personal.update({ where: { id }, data: { activo: false, deletedAt: new Date() } }));
  }

  async findAllRoles() {
    return this.prisma.withTenant(async (tx, tenantId) => tx.role.findMany({ orderBy: { nombre: 'asc' } }));
  }

  // --- TURNOS Y CAJA Z ---

  async abrirTurno(dto: AbrirTurnoDto, personalId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const turnoActivo = await tx.turno.findFirst({ where: { status: 'abierto' } });
      if (turnoActivo) throw new ConflictException('Ya existe un turno activo en el restaurante.');

      return tx.turno.create({
        data: { tenantId, personalId, montoApertura: dto.montoApertura, status: 'abierto' },
      });
    });
  }

  async registrarMovimientoCaja(turnoId: number, dto: CajaMovimientoDto, user: any) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const turno = await tx.turno.findUnique({ where: { id: turnoId } });
      if (!turno || turno.status !== 'abierto') throw new ConflictException('El turno no está abierto');

      const movimiento = await tx.cajaMovimiento.create({
        data: { tenantId, turnoId, tipo: dto.tipo, monto: dto.monto, motivo: dto.motivo, personalId: user.sub }
      });

      await this.audit.record(user.sub, dto.tipo, 'caja_movimientos', movimiento.id.toString(), null, { monto: dto.monto, motivo: dto.motivo });
      return movimiento;
    });
  }

  async cerrarTurno(turnoId: number, dto: CerrarTurnoDto, user: any) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const turno = await tx.turno.findUnique({ where: { id: turnoId } });
      if (!turno || turno.status !== 'abierto') throw new ConflictException('El turno no está abierto');

      const openOrders = await tx.orden.count({
        where: { turnoId, status: { notIn: ['cerrada', 'cancelada'] } }
      });

      if (openOrders > 0) {
        if (dto.forzar && (user.rol === 'gerente' || user.rol === 'admin')) {
           await this.audit.record(user.sub, 'FORZAR_CIERRE', 'turnos', turnoId.toString(), null, { motivo: dto.motivoForzado });
        } else {
           throw new ConflictException('ORDENES_ABIERTAS');
        }
      }

      const pagos = await tx.pago.findMany({ where: { orden: { turnoId } } });
      let efectivoCobrado = new Decimal(0);
      let otrosCobros = new Decimal(0);
      for (const p of pagos) {
        if (p.metodoPago === 'efectivo') efectivoCobrado = efectivoCobrado.add(p.monto);
        else otrosCobros = otrosCobros.add(p.monto);
      }

      const movimientos = await tx.cajaMovimiento.findMany({ where: { turnoId } });
      let ingresos = new Decimal(0);
      let retiros = new Decimal(0);
      for (const m of movimientos) {
        if (m.tipo === 'INGRESO') ingresos = ingresos.add(m.monto);
        if (m.tipo === 'RETIRO') retiros = retiros.add(m.monto);
      }

      const esperado = new Decimal(turno.montoApertura).add(efectivoCobrado).add(ingresos).sub(retiros);
      const fisico = new Decimal(dto.efectivoFisico);
      const diferencia = fisico.sub(esperado);

      const desgloseZ = {
         apertura: new Decimal(turno.montoApertura).toNumber(),
         ventasEfectivo: efectivoCobrado.toNumber(),
         ventasOtros: otrosCobros.toNumber(),
         ingresos: ingresos.toNumber(),
         retiros: retiros.toNumber(),
         esperado: esperado.toNumber(),
         fisico: fisico.toNumber(),
         diferencia: diferencia.toNumber(),
      };

      const result = await tx.turno.update({
        where: { id: turnoId },
        data: {
          status: 'cerrado', fechaCierre: new Date(),
          efectivoEsperado: esperado, efectivoFisico: fisico, diferencia, desgloseZ
        }
      });

      await this.audit.record(user.sub, 'CERRAR', 'turnos', turnoId.toString(), null, { esperado: esperado.toNumber(), fisico: fisico.toNumber(), diferencia: diferencia.toNumber() });
      return result;
    });
  }

  async getTurnoActivo(personalId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      // El turno activo ahora es por restaurante, no importa quiAcn lo abrio
      return tx.turno.findFirst({ where: { status: 'abierto' } });
    });
  }

  async getCorteZ(turnoId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const turno = await tx.turno.findUnique({ where: { id: turnoId }, select: { status: true, desgloseZ: true } });
      if (!turno || turno.status !== 'cerrado') throw new ConflictException('El turno debe estar cerrado para emitir un Corte Z');
      return turno.desgloseZ;
    });
  }
}
