// configuracion.service.ts — Zonas, Mesas, Personal, Turnos
// Schema fields:
//   Mesa: numeroMesa, zonaId, capacidad
//   Personal: nombreCompleto, username, passwordHash, pinAcceso, rolId
//   Turno: montoApertura, status, fechaApertura, fechaCierre, personalId

import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateZonaDto, CreateMesaDto, CreatePersonalDto, AbrirTurnoDto } from './dto';
import * as bcrypt from 'bcrypt';

@Injectable()
export class ConfiguracionService {
  constructor(private readonly prisma: PrismaService) {}

  // ═══════════════════ ZONAS ═══════════════════

  async createZona(dto: CreateZonaDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.zona.create({
        data: { tenantId, nombre: dto.nombre, orden: dto.orden ?? 0 },
      });
    });
  }

  async findAllZonas() {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.zona.findMany({
        where: { activa: true },
        include: { mesas: { where: { deletedAt: null } } },
        orderBy: { orden: 'asc' },
      });
    });
  }

  // ═══════════════════ MESAS ═══════════════════

  async createMesa(dto: CreateMesaDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.mesa.create({
        data: {
          tenantId,
          numeroMesa: dto.numeroMesa,
          zonaId: dto.zonaId,
          capacidad: dto.capacidad ?? 4,
        },
      });
    });
  }

  async findAllMesas() {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.mesa.findMany({
        where: { deletedAt: null },
        include: { zona: true },
        orderBy: { numeroMesa: 'asc' },
      });
    });
  }

  async updateMesa(id: number, dto: Partial<CreateMesaDto>) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.mesa.update({ where: { id }, data: dto });
    });
  }

  // ═══════════════════ PERSONAL ═══════════════════

  async createPersonal(dto: CreatePersonalDto) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const passwordHash = await bcrypt.hash(dto.password, 12);
      let pinAcceso: string | null = null;
      if (dto.pin) {
        pinAcceso = await bcrypt.hash(dto.pin, 12);
      }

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
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.personal.findMany({
        where: { activo: true, deletedAt: null },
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

  async updatePersonal(id: number, dto: Partial<CreatePersonalDto>) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const data: any = {};
      if (dto.nombreCompleto) data.nombreCompleto = dto.nombreCompleto;
      if (dto.rolId) data.rolId = dto.rolId;
      if (dto.password) data.passwordHash = await bcrypt.hash(dto.password, 12);
      if (dto.pin) data.pinAcceso = await bcrypt.hash(dto.pin, 12);

      return tx.personal.update({
        where: { id },
        data,
        include: { rol: true },
      });
    });
  }

  async deactivatePersonal(id: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.personal.update({
        where: { id },
        data: { activo: false, deletedAt: new Date() },
      });
    });
  }

  // ═══════════════════ ROLES ═══════════════════

  async findAllRoles() {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.role.findMany({ orderBy: { nombre: 'asc' } });
    });
  }

  // ═══════════════════ TURNOS ═══════════════════

  async abrirTurno(dto: AbrirTurnoDto, personalId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      // Verificar que no haya turno activo
      const turnoActivo = await tx.turno.findFirst({
        where: { personalId, status: 'abierto' },
      });
      if (turnoActivo) {
        throw new ConflictException('Ya tienes un turno activo');
      }

      return tx.turno.create({
        data: {
          tenantId,
          personalId,
          montoApertura: dto.montoApertura,
          status: 'abierto',
        },
      });
    });
  }

  async cerrarTurno(turnoId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      const turno = await tx.turno.findUnique({ where: { id: turnoId } });
      if (!turno) throw new NotFoundException('Turno no encontrado');

      return tx.turno.update({
        where: { id: turnoId },
        data: { status: 'cerrado', fechaCierre: new Date() },
      });
    });
  }

  async getTurnoActivo(personalId: number) {
    return this.prisma.withTenant(async (tx, tenantId) => {
      return tx.turno.findFirst({
        where: { personalId, status: 'abierto' },
      });
    });
  }
}

