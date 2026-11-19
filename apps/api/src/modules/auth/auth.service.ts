import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { RegisterTenantDto, LoginDto, PinLoginDto } from './dto';
import { ROLES_DEFAULT } from '../../common/auth/permissions';
import { AuditService } from '../audit/audit.service';
import {
  JwtUserPayload,
  RefreshTokenPayload,
  parseRefreshTokenPayload,
} from '../../common/interfaces/authenticated-request.interface';

interface TenantLookupRow {
  id: string;
  activo: boolean;
}

const MAX_ADMIN_CONCURRENT_SESSIONS = 3;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private async enforceAdminSessionLimit(
    tx: Prisma.TransactionClient,
    payload: JwtUserPayload,
  ): Promise<string[]> {
    const isAdminOrGerente = payload.rol === 'admin' || payload.rol === 'gerente';
    if (!isAdminOrGerente) {
      return [];
    }

    const tokensActivos = await tx.refreshToken.findMany({
      where: {
        personalId: payload.sub,
        revocado: false,
        expiraEn: { gt: new Date() },
      },
      orderBy: { createdAt: 'asc' },
      select: { familia: true },
    });

    const familiasUnicas = Array.from(new Set(tokensActivos.map((t) => t.familia)));
    if (familiasUnicas.length < MAX_ADMIN_CONCURRENT_SESSIONS) {
      return [];
    }

    const familiasARevocar = familiasUnicas.slice(
      0,
      familiasUnicas.length - (MAX_ADMIN_CONCURRENT_SESSIONS - 1),
    );
    await tx.refreshToken.updateMany({
      where: {
        personalId: payload.sub,
        familia: { in: familiasARevocar },
      },
      data: { revocado: true },
    });

    return familiasARevocar;
  }

  private async generateTokens(
    payload: JwtUserPayload,
    familiaExistente?: string,
  ): Promise<{ token: string; refreshToken: string }> {
    const secret = this.config.getOrThrow<string>('JWT_SECRET');
    const accessToken = jwt.sign(payload, secret, { expiresIn: '15m' });

    const familia = familiaExistente ?? randomUUID();
    const rtId = randomUUID();
    const rtPayload: RefreshTokenPayload = {
      sub: payload.sub,
      tenantId: payload.tenantId,
      jti: rtId,
      familia,
    };
    const refreshToken = jwt.sign(rtPayload, secret, { expiresIn: '12h' });
    const hashToken = await bcrypt.hash(refreshToken, 10);

    const familiasRevocadas = await this.prisma.runAsTenant(payload.tenantId, async (tx) => {
      const revocadas = familiaExistente ? [] : await this.enforceAdminSessionLimit(tx, payload);
      await tx.refreshToken.create({
        data: {
          id: rtId,
          tenantId: payload.tenantId,
          personalId: payload.sub,
          familia,
          hashToken,
          expiraEn: new Date(Date.now() + 12 * 60 * 60 * 1000),
        },
      });
      return revocadas;
    });

    if (familiasRevocadas.length > 0) {
      await this.audit.record(
        payload.sub,
        'LIMITE_SESION_ADMIN',
        'refresh_tokens',
        familiasRevocadas.join(',').slice(0, 50),
        null,
        { familiasRevocadas, maxSesiones: MAX_ADMIN_CONCURRENT_SESSIONS },
        payload.tenantId,
      );
    }

    return { token: accessToken, refreshToken };
  }

  private async crearAceptacionesIniciales(
    tx: Prisma.TransactionClient,
    tenantId: string,
    personalId: number,
    docsVigentes: Array<{ id: number; tipo: string; version: string }>,
  ) {
    for (const doc of docsVigentes) {
      await tx.aceptacionLegal.create({
        data: {
          tenantId,
          personalId,
          documentoId: doc.id,
          tipo: doc.tipo,
          version: doc.version,
        },
      });
    }
  }

  private async inicializarTenantTransaccional(
    tx: Prisma.TransactionClient,
    tenantId: string,
    dto: RegisterTenantDto,
    passwordHash: string,
    docsVigentes: Array<{ id: number; tipo: string; version: string }>,
  ) {
    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const graceUntil = new Date(trialEndsAt.getTime() + 7 * 24 * 60 * 60 * 1000);

    const tenant = await tx.tenant.create({
      data: {
        id: tenantId,
        nombre: dto.nombreRestaurante,
        slug: dto.slug,
        plan: 'PRO',
        maxMesas: 30,
        maxPersonal: 15,
        trialEndsAt,
      },
    });

    await tx.subscription.create({
      data: {
        tenantId: tenant.id,
        plan: 'PRO',
        status: 'trialing',
        estado: 'TRIALING',
        trialEndsAt,
        graceUntil,
        periodStart: now,
        periodEnd: trialEndsAt,
        monthlyPrice: 0,
      },
    });

    const rolesData = Object.entries(ROLES_DEFAULT).map(([nombre, permisos]) => ({
      tenantId: tenant.id,
      nombre,
      permisos,
      esSistema: true,
    }));

    await tx.role.createMany({ data: rolesData });
    const adminRole = await tx.role.findFirst({
      where: { tenantId: tenant.id, nombre: 'admin' },
    });
    if (!adminRole) {
      throw new ConflictException('ROL_ADMIN_NO_CREADO');
    }

    const admin = await tx.personal.create({
      data: {
        tenantId: tenant.id,
        nombreCompleto: dto.nombreCompleto,
        username: dto.username,
        passwordHash,
        rolId: adminRole.id,
        activo: true,
      },
    });

    await this.crearAceptacionesIniciales(tx, tenant.id, admin.id, docsVigentes);
    return { tenant, admin, rolNombre: adminRole.nombre };
  }

  async register(dto: RegisterTenantDto) {
    if (dto.aceptaTerminos === false) {
      throw new BadRequestException({
        code: 'ACEPTACION_LEGAL_REQUERIDA',
        mensaje:
          'Debes aceptar los Términos y Condiciones y el Aviso de Privacidad vigentes para registrar tu restaurante.',
      });
    }

    const checkSlug = await this.prisma.$queryRaw<TenantLookupRow[]>`
      SELECT id, activo FROM app_find_tenant_by_slug(${dto.slug})
    `;
    if (checkSlug.length > 0) {
      throw new ConflictException(`El slug "${dto.slug}" ya está en uso.`);
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const tenantId = randomUUID();
    const docsVigentes = this.prisma.documentoLegal
      ? await this.prisma.documentoLegal.findMany({ where: { vigente: true } })
      : [];

    const result = await this.prisma.runAsTenant(tenantId, (tx) =>
      this.inicializarTenantTransaccional(tx, tenantId, dto, passwordHash, docsVigentes),
    );

    const tokens = await this.generateTokens({
      sub: result.admin.id,
      tenantId: result.tenant.id,
      rolId: result.admin.rolId,
      rol: result.rolNombre,
      tokenVersion: 1,
    });

    return {
      tokens,
      tenant: result.tenant,
      user: {
        id: result.admin.id,
        username: result.admin.username,
        nombreCompleto: result.admin.nombreCompleto,
        rol: result.rolNombre,
      },
    };
  }

  async login(dto: LoginDto) {
    const tenants = await this.prisma.$queryRaw<TenantLookupRow[]>`
      SELECT id, activo FROM app_find_tenant_by_slug(${dto.slug})
    `;
    if (tenants.length === 0 || !tenants[0].activo) {
      throw new UnauthorizedException('CREDENCIALES_INVALIDAS');
    }

    const tenantId = tenants[0].id;
    const user = await this.prisma.runAsTenant(tenantId, async (tx) => {
      return tx.personal.findUnique({
        where: { tenantId_username: { tenantId, username: dto.username } },
        include: { rol: true },
      });
    });

    if (!user || !user.activo || user.deletedAt) {
      throw new UnauthorizedException('CREDENCIALES_INVALIDAS');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('CREDENCIALES_INVALIDAS');
    }

    const tokens = await this.generateTokens({
      sub: user.id,
      tenantId,
      rolId: user.rolId,
      rol: user.rol.nombre,
      tokenVersion: user.tokenVersion,
    });

    return {
      tokens,
      user: {
        id: user.id,
        username: user.username,
        nombreCompleto: user.nombreCompleto,
        rol: user.rol.nombre,
      },
    };
  }

  async loginWithPin(dto: PinLoginDto) {
    const tenants = await this.prisma.$queryRaw<TenantLookupRow[]>`
      SELECT id, activo FROM app_find_tenant_by_slug(${dto.slug})
    `;
    if (tenants.length === 0 || !tenants[0].activo) {
      throw new UnauthorizedException('CREDENCIALES_INVALIDAS');
    }

    const tenantId = tenants[0].id;
    const outcome = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const user = await tx.personal.findUnique({
        where: { tenantId_username: { tenantId, username: dto.username } },
        include: { rol: true },
      });

      const fakeHash = '$2b$12$abcdefghijklmnopqrstuvwx01234567890123456789012345678';
      const isValid = await bcrypt.compare(dto.pin, user?.pinAcceso ?? fakeHash);

      if (
        !user ||
        !user.activo ||
        user.deletedAt ||
        (user.bloqueadoHasta && user.bloqueadoHasta > new Date())
      ) {
        return { ok: false as const, blocked: false, userId: user?.id ?? null };
      }

      if (!isValid) {
        const fallos = user.intentosFallidos + 1;
        const bloqueadoHasta = fallos >= 5 ? new Date(Date.now() + 15 * 60000) : null;
        await tx.personal.update({
          where: { id: user.id },
          data: {
            intentosFallidos: fallos,
            ...(bloqueadoHasta ? { bloqueadoHasta } : {}),
          },
        });
        return { ok: false as const, blocked: fallos >= 5, userId: user.id };
      }

      if (user.intentosFallidos > 0 || user.bloqueadoHasta) {
        await tx.personal.update({
          where: { id: user.id },
          data: { intentosFallidos: 0, bloqueadoHasta: null },
        });
      }

      return { ok: true as const, user };
    });

    if (!outcome.ok) {
      if (outcome.blocked && outcome.userId) {
        await this.audit.record(
          outcome.userId,
          'BLOQUEO',
          'personal',
          outcome.userId.toString(),
          null,
          { razon: 'Demasiados PIN incorrectos' },
          tenantId,
        );
      }
      throw new UnauthorizedException('CREDENCIALES_INVALIDAS');
    }

    const tokens = await this.generateTokens({
      sub: outcome.user.id,
      tenantId,
      rolId: outcome.user.rolId,
      rol: outcome.user.rol.nombre,
      tokenVersion: outcome.user.tokenVersion,
    });

    return {
      tokens,
      user: {
        id: outcome.user.id,
        username: outcome.user.username,
        nombreCompleto: outcome.user.nombreCompleto,
        rol: outcome.user.rol.nombre,
      },
    };
  }

  async refresh(oldRefreshToken: string | undefined) {
    if (!oldRefreshToken) {
      throw new UnauthorizedException('REFRESH_TOKEN_NO_PROVISTO');
    }

    const secret = this.config.getOrThrow<string>('JWT_SECRET');
    let decoded: RefreshTokenPayload;
    try {
      decoded = parseRefreshTokenPayload(jwt.verify(oldRefreshToken, secret));
    } catch {
      throw new UnauthorizedException('REFRESH_TOKEN_INVALIDO');
    }

    const outcome = await this.prisma.runAsTenant(decoded.tenantId, async (tx) => {
      const record = await tx.refreshToken.findUnique({ where: { id: decoded.jti } });
      if (!record || record.expiraEn <= new Date()) {
        return { status: 'NOT_FOUND' as const };
      }

      const hashValid = await bcrypt.compare(oldRefreshToken, record.hashToken);
      if (!hashValid) {
        return { status: 'INVALID_HASH' as const };
      }

      if (record.revocado) {
        await tx.refreshToken.updateMany({
          where: { familia: record.familia },
          data: { revocado: true },
        });
        return { status: 'BREACH' as const, familia: record.familia };
      }

      await tx.refreshToken.update({ where: { id: record.id }, data: { revocado: true } });

      const user = await tx.personal.findUnique({
        where: { id: decoded.sub },
        include: { rol: true },
      });
      if (!user || !user.activo) {
        return { status: 'INACTIVE_USER' as const };
      }

      return { status: 'OK' as const, user, familia: record.familia };
    });

    if (outcome.status === 'BREACH') {
      await this.audit.record(
        decoded.sub,
        'BRECHA_DETECTADA',
        'refresh_tokens',
        outcome.familia,
        null,
        { razon: 'Reuso de refresh token' },
        decoded.tenantId,
      );
      throw new UnauthorizedException('BRECHA_SESION_DETECTADA');
    }

    if (outcome.status !== 'OK') {
      throw new UnauthorizedException('REFRESH_TOKEN_INVALIDO');
    }

    const tokens = await this.generateTokens(
      {
        sub: outcome.user.id,
        tenantId: outcome.user.tenantId,
        rolId: outcome.user.rolId,
        rol: outcome.user.rol.nombre,
        tokenVersion: outcome.user.tokenVersion,
      },
      outcome.familia,
    );

    return { tokens };
  }

  async logout(oldRefreshToken: string | undefined): Promise<void> {
    if (!oldRefreshToken) return;
    const secret = this.config.getOrThrow<string>('JWT_SECRET');
    try {
      const decoded = parseRefreshTokenPayload(jwt.verify(oldRefreshToken, secret));
      await this.prisma.runAsTenant(decoded.tenantId, async (tx) => {
        await tx.refreshToken.updateMany({
          where: { familia: decoded.familia },
          data: { revocado: true },
        });
      });
    } catch {
      // Token ya expirado o inválido
    }
  }
  async getProfile(userId: number, tenantId: string) {
    return this.prisma.runAsTenant(tenantId, async (tx) => {
      const user = await tx.personal.findUnique({
        where: { id: userId },
        include: { rol: true },
      });
      if (!user) return null;
      return {
        id: user.id,
        username: user.username,
        nombreCompleto: user.nombreCompleto,
        rol: user.rol.nombre,
      };
    });
  }
}
