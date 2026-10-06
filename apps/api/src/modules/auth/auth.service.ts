import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { RegisterTenantDto, LoginDto, PinLoginDto } from './dto';
import { randomUUID } from 'crypto';

interface AuthPayload {
  sub: number;        
  tenantId: string;   
  rol: string;        
  username: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterTenantDto) {
    // 1. Validar slug de forma atómica y segura mediante la función RLS-bypass
    const checkSlug: any[] = await this.prisma.$queryRaw`
      SELECT id FROM app_find_tenant_by_slug(${dto.slug})
    `;

    if (checkSlug.length > 0) {
      throw new ConflictException(`El slug "${dto.slug}" ya está en uso. Elige otro.`);
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const tenantId = randomUUID(); // Generación del ID en la aplicación para abrir el contexto

    // Transacción: todo o nada con contexto RLS pre-iniciado
    const result = await this.prisma.runAsTenant(tenantId, async (tx) => {
      // 1. Crear el tenant 
      const tenant = await tx.tenant.create({
        data: {
          id: tenantId,
          nombre: dto.nombreRestaurante,
          slug: dto.slug,
          plan: 'trial',
          trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), 
        },
      });

      // 2. Crear roles predeterminados
      const rolesData = [
        { nombre: 'admin', permisos: ['*'], esSistema: true },
        { nombre: 'gerente', permisos: ['ordenes:*', 'reportes:*', 'personal:*', 'descuentos:autorizar'], esSistema: true },
        { nombre: 'mesero', permisos: ['ordenes:crear', 'ordenes:ver', 'mesas:ver'], esSistema: true },
        { nombre: 'cocinero', permisos: ['ordenes:ver', 'cocina:*'], esSistema: true },
        { nombre: 'bartender', permisos: ['ordenes:ver', 'barra:*'], esSistema: true },
        { nombre: 'cajero', permisos: ['pagos:*', 'turnos:*', 'ordenes:ver'], esSistema: true },
      ];

      await tx.role.createMany({
        data: rolesData.map((r) => ({
          tenantId: tenant.id,
          nombre: r.nombre,
          permisos: r.permisos,
          esSistema: r.esSistema,
        })),
      });

      const adminRole = await tx.role.findFirst({
        where: { tenantId: tenant.id, nombre: 'admin' },
      });

      // 3. Crear el primer usuario admin
      const admin = await tx.personal.create({
        data: {
          tenantId: tenant.id,
          nombreCompleto: dto.nombreCompleto,
          username: dto.username,
          passwordHash,
          rolId: adminRole!.id,
          activo: true,
        },
      });

      return { tenant, admin };
    });

    const token = this.generateToken({
      sub: result.admin.id,
      tenantId: result.tenant.id,
      rol: 'admin',
      username: result.admin.username,
    });

    return {
      token,
      tenant: {
        id: result.tenant.id,
        nombre: result.tenant.nombre,
        slug: result.tenant.slug,
        plan: result.tenant.plan,
      },
      user: {
        id: result.admin.id,
        nombreCompleto: result.admin.nombreCompleto,
        username: result.admin.username,
        rol: 'admin',
      },
    };
  }

  async login(dto: LoginDto) {
    const tenants: any[] = await this.prisma.$queryRaw`
      SELECT id, nombre, slug, activo FROM app_find_tenant_by_slug(${dto.slug})
    `;

    if (tenants.length === 0 || !tenants[0].activo) {
      throw new NotFoundException('Restaurante no encontrado o inactivo');
    }
    
    const tenant = tenants[0];

    const user = await this.prisma.runAsTenant(tenant.id, (tx) => 
      tx.personal.findUnique({
        where: {
          tenantId_username: {
            tenantId: tenant.id,
            username: dto.username,
          },
        },
        include: { rol: true }, 
      })
    );

    if (!user || !user.activo || user.deletedAt) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);

    if (!passwordValid) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    const token = this.generateToken({
      sub: user.id,
      tenantId: tenant.id,
      rol: user.rol.nombre,
      username: user.username,
    });

    return {
      token,
      tenant: { id: tenant.id, nombre: tenant.nombre, slug: tenant.slug },
      user: { id: user.id, nombreCompleto: user.nombreCompleto, username: user.username, rol: user.rol.nombre },
    };
  }

  async loginWithPin(dto: PinLoginDto) {
    const tenants: any[] = await this.prisma.$queryRaw`
      SELECT id, nombre, slug, activo FROM app_find_tenant_by_slug(${dto.slug})
    `;

    if (tenants.length === 0 || !tenants[0].activo) {
      throw new NotFoundException('Restaurante no encontrado o inactivo');
    }
    
    const tenant = tenants[0];

    const users = await this.prisma.runAsTenant(tenant.id, (tx) => 
      tx.personal.findMany({
        where: {
          tenantId: tenant.id,
          activo: true,
          deletedAt: null,
          pinAcceso: { not: null }, 
        },
        include: { rol: true },
      })
    );

    for (const user of users) {
      if (!user.pinAcceso) continue;

      const pinValid = await bcrypt.compare(dto.pin, user.pinAcceso);
      if (pinValid) {
        const token = this.generateToken({
          sub: user.id,
          tenantId: tenant.id,
          rol: user.rol.nombre,
          username: user.username,
        });

        return {
          token,
          tenant: { id: tenant.id, nombre: tenant.nombre, slug: tenant.slug },
          user: { id: user.id, nombreCompleto: user.nombreCompleto, username: user.username, rol: user.rol.nombre },
        };
      }
    }

    throw new UnauthorizedException('PIN incorrecto');
  }

  verifyToken(token: string): AuthPayload {
    try {
      return jwt.verify(
        token,
        this.config.get<string>('JWT_SECRET')!,
      ) as unknown as AuthPayload;
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }
  }

  private generateToken(payload: AuthPayload): string {
    const secret = this.config.get<string>('JWT_SECRET')!;
    const expiresIn = this.config.get<string>('JWT_EXPIRES_IN') || '24h';
    return jwt.sign(payload as object, secret, { expiresIn } as jwt.SignOptions);
  }
}
