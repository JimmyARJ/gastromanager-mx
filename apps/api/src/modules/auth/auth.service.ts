import { Injectable, UnauthorizedException, ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { RegisterTenantDto, LoginDto, PinLoginDto } from './dto';
import { randomUUID } from 'crypto';
import { ROLES_DEFAULT } from '../../common/auth/permissions';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService, 
    private readonly config: ConfigService,
    private readonly audit: AuditService
  ) {}

  private async generateTokens(payload: any, familiaExistente?: string) {
    const secret = this.config.get<string>('JWT_SECRET');
    const accessToken = jwt.sign(payload, secret!, { expiresIn: '15m' });
    
    const familia = familiaExistente || randomUUID();
    const rtId = randomUUID();
    const rtPayload = { sub: payload.sub, tenantId: payload.tenantId, jti: rtId, familia };
    const refreshToken = jwt.sign(rtPayload, secret!, { expiresIn: '12h' });
    
    const hashToken = await bcrypt.hash(refreshToken, 10);
    
    // RLS garantiza que esto ocurra para su propio tenant
    await this.prisma.runAsTenant(payload.tenantId, (tx) => 
      tx.refreshToken.create({
        data: {
          id: rtId,
          tenantId: payload.tenantId,
          personalId: payload.sub,
          familia,
          hashToken,
          expiraEn: new Date(Date.now() + 12 * 60 * 60 * 1000)
        }
      })
    );

    return { accessToken, refreshToken };
  }

  async register(dto: RegisterTenantDto) {
    const checkSlug: any[] = await this.prisma.$queryRaw`SELECT id FROM app_find_tenant_by_slug(${dto.slug})`;
    if (checkSlug.length > 0) throw new ConflictException(`El slug "${dto.slug}" ya está en uso.`);

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const tenantId = randomUUID();

    const result = await this.prisma.runAsTenant(tenantId, async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          id: tenantId, nombre: dto.nombreRestaurante, slug: dto.slug,
          plan: 'trial', trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), 
        },
      });

      const rolesData = Object.entries(ROLES_DEFAULT).map(([nombre, permisos]) => ({
        tenantId: tenant.id, nombre, permisos: permisos as string[], esSistema: true
      }));

      await tx.role.createMany({ data: rolesData });
      const adminRole = await tx.role.findFirst({ where: { tenantId: tenant.id, nombre: 'admin' } });

      const admin = await tx.personal.create({
        data: {
          tenantId: tenant.id, nombreCompleto: dto.nombreCompleto,
          username: dto.username, passwordHash, rolId: adminRole!.id, activo: true,
        },
      });

      return { tenant, admin };
    });

    const tokens = await this.generateTokens({
      sub: result.admin.id, tenantId: result.tenant.id, rolId: result.admin.rolId, tokenVersion: 1
    });

    return { tokens, tenant: result.tenant, user: { id: result.admin.id, username: result.admin.username } };
  }

  async login(dto: LoginDto) {
    const tenants: any[] = await this.prisma.$queryRaw`SELECT id, activo FROM app_find_tenant_by_slug(${dto.slug})`;
    if (tenants.length === 0 || !tenants[0].activo) throw new UnauthorizedException('Credenciales incorrectas');
    
    const tenantId = tenants[0].id;
    return this.prisma.runAsTenant(tenantId, async (tx) => {
      const user = await tx.personal.findUnique({ where: { tenantId_username: { tenantId, username: dto.username } }, include: { rol: true } });
      if (!user || !user.activo || user.deletedAt) throw new UnauthorizedException('Credenciales incorrectas');

      const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
      if (!passwordValid) throw new UnauthorizedException('Credenciales incorrectas');

      const tokens = await this.generateTokens({ sub: user.id, tenantId, rolId: user.rolId, tokenVersion: user.tokenVersion });
      return { tokens, user: { id: user.id, username: user.username, rol: user.rol.nombre } };
    });
  }

  async loginWithPin(dto: PinLoginDto) {
    const tenants: any[] = await this.prisma.$queryRaw`SELECT id, activo FROM app_find_tenant_by_slug(${dto.slug})`;
    if (tenants.length === 0 || !tenants[0].activo) throw new UnauthorizedException('Credenciales inválidas');
    
    const tenantId = tenants[0].id;
    return this.prisma.runAsTenant(tenantId, async (tx) => {
      const user = await tx.personal.findUnique({ where: { tenantId_username: { tenantId, username: dto.username } }, include: { rol: true } });
      const fakeHash = '$2b$12$abcdefghijklmnopqrstuvwx';
      const isValid = await bcrypt.compare(dto.pin, user?.passwordHash || fakeHash);

      if (!user || !user.activo || (user.bloqueadoHasta && user.bloqueadoHasta > new Date())) {
        throw new UnauthorizedException('Credenciales inválidas');
      }

      if (!isValid) {
        const fallos = user.intentosFallidos + 1;
        const updates: any = { intentosFallidos: fallos };
        if (fallos >= 5) {
          updates.bloqueadoHasta = new Date(Date.now() + 15 * 60000);
          this.audit.record(user.id, 'BLOQUEO', 'personal', user.id.toString(), null, { razon: 'Demasiados PIN incorrectos' });
        }
        await tx.personal.update({ where: { id: user.id }, data: updates });
        throw new UnauthorizedException('Credenciales inválidas');
      }

      if (user.intentosFallidos > 0 || user.bloqueadoHasta) {
        await tx.personal.update({ where: { id: user.id }, data: { intentosFallidos: 0, bloqueadoHasta: null } });
      }

      const tokens = await this.generateTokens({ sub: user.id, tenantId, rolId: user.rolId, tokenVersion: user.tokenVersion || 1 });
      return { tokens, user: { id: user.id, username: user.username, rol: user.rol.nombre } };
    });
  }

  async refresh(oldRefreshToken: string) {
    const secret = this.config.get<string>('JWT_SECRET');
    let decoded: any;
    try {
      decoded = jwt.verify(oldRefreshToken, secret!);
    } catch {
      throw new UnauthorizedException('Refresh token expirado o inválido');
    }

    return this.prisma.runAsTenant(decoded.tenantId, async (tx) => {
      const record = await tx.refreshToken.findUnique({ where: { id: decoded.jti } });
      
      if (!record) throw new UnauthorizedException('Token no encontrado');

      if (record.revocado) {
        // ROTATION BREACH DETECTED: Revoke all tokens in family
        await tx.refreshToken.updateMany({
          where: { familia: record.familia },
          data: { revocado: true }
        });
        this.audit.record(decoded.sub, 'BRECHA_DETECTADA', 'refresh_tokens', record.familia, null, { razon: 'Reuso de refresh token' });
        throw new UnauthorizedException('Brecha de sesión. Todos los dispositivos cerrados.');
      }

      // Mark old as revoked
      await tx.refreshToken.update({ where: { id: record.id }, data: { revocado: true } });

      const user = await tx.personal.findUnique({ where: { id: decoded.sub } });
      if (!user || !user.activo) throw new UnauthorizedException('Usuario inactivo');

      const tokens = await this.generateTokens({ sub: user.id, tenantId: user.tenantId, rolId: user.rolId, tokenVersion: user.tokenVersion }, record.familia);
      return { tokens };
    });
  }

  async logout(oldRefreshToken: string) {
    if (!oldRefreshToken) return;
    const secret = this.config.get<string>('JWT_SECRET');
    try {
      const decoded: any = jwt.verify(oldRefreshToken, secret!);
      await this.prisma.runAsTenant(decoded.tenantId, async (tx) => {
        await tx.refreshToken.updateMany({
          where: { familia: decoded.familia },
          data: { revocado: true }
        });
      });
    } catch {
      // Ignorar fallos durante logout (el token ya era invalido)
    }
  }
}
