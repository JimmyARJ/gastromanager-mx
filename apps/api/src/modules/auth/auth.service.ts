import { Injectable, UnauthorizedException, ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { RegisterTenantDto, LoginDto, PinLoginDto } from './dto';
import { randomUUID } from 'crypto';
import { ROLES_DEFAULT } from '../../common/auth/permissions';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  generateToken(payload: any): string {
    const secret = this.config.get<string>('JWT_SECRET');
    return jwt.sign(payload, secret!, { expiresIn: '12h' });
  }

  verifyToken(token: string): any {
    const secret = this.config.get<string>('JWT_SECRET');
    return jwt.verify(token, secret!);
  }

  async register(dto: RegisterTenantDto) {
    const checkSlug: any[] = await this.prisma.$queryRaw`SELECT id FROM app_find_tenant_by_slug(${dto.slug})`;
    if (checkSlug.length > 0) throw new ConflictException(`El slug "${dto.slug}" ya estÃ¡ en uso. Elige otro.`);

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

    const token = this.generateToken({
      sub: result.admin.id, tenantId: result.tenant.id, rolId: result.admin.rolId, tokenVersion: 1
    });

    return { token, tenant: result.tenant, user: { id: result.admin.id, username: result.admin.username } };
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

      const token = this.generateToken({
        sub: user.id, tenantId, rolId: user.rolId, tokenVersion: user.tokenVersion
      });
      return { token, user: { id: user.id, username: user.username, rol: user.rol.nombre } };
    });
  }

  async loginWithPin(dto: PinLoginDto) {
    const tenants: any[] = await this.prisma.$queryRaw`SELECT id, activo FROM app_find_tenant_by_slug(${dto.slug})`;
    if (tenants.length === 0 || !tenants[0].activo) throw new UnauthorizedException('Credenciales invÃ¡lidas');
    const tenantId = tenants[0].id;

    return this.prisma.runAsTenant(tenantId, async (tx) => {
      const user = await tx.personal.findUnique({ where: { tenantId_username: { tenantId, username: dto.username } } });
      const fakeHash = '$2b$12$abcdefghijklmnopqrstuvwx';
      const isValid = await bcrypt.compare(dto.pin, user?.passwordHash || fakeHash);

      if (!user || !user.activo || (user.bloqueadoHasta && user.bloqueadoHasta > new Date())) {
        throw new UnauthorizedException('Credenciales invÃ¡lidas');
      }

      if (!isValid) {
        const fallos = user.intentosFallidos + 1;
        const updates: any = { intentosFallidos: fallos };
        if (fallos >= 5) updates.bloqueadoHasta = new Date(Date.now() + 15 * 60000);
        await tx.personal.update({ where: { id: user.id }, data: updates });
        throw new UnauthorizedException('Credenciales invÃ¡lidas');
      }

      if (user.intentosFallidos > 0 || user.bloqueadoHasta) {
        await tx.personal.update({ where: { id: user.id }, data: { intentosFallidos: 0, bloqueadoHasta: null } });
      }

      const token = this.generateToken({
        sub: user.id, tenantId, rolId: user.rolId, tokenVersion: user.tokenVersion || 1
      });
      return { token, user: { id: user.id, username: user.username } };
    });
  }
}
