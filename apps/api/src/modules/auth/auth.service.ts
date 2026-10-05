// ─────────────────────────────────────────────────
// auth.service.ts — Lógica de negocio de autenticación
// ─────────────────────────────────────────────────
// ¿QUÉ ES UN SERVICE EN NESTJS?
// El Service contiene la LÓGICA DE NEGOCIO — las reglas y operaciones
// que hacen funcionar tu aplicación. El Controller solo recibe la petición
// HTTP y la pasa al Service. El Service hace el trabajo real.
//
// ¿POR QUÉ SEPARAR CONTROLLER Y SERVICE?
// Porque la misma lógica podría usarse desde:
// - Una ruta HTTP (Controller)
// - Un evento WebSocket (Gateway)
// - Un job en background (Queue processor)
// - Un test unitario (sin necesitar HTTP)
//
// Si la lógica estuviera en el Controller, tendrías que duplicarla.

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

// ¿QUÉ ES UNA INTERFAZ (interface)?
// Define la FORMA de un objeto sin implementar nada.
// Es como un contrato: "cualquier objeto de tipo AuthPayload
// DEBE tener estas propiedades". TypeScript lo verifica en compilación.
interface AuthPayload {
  sub: number;        // ID del usuario (estándar JWT: "subject")
  tenantId: string;   // UUID del restaurante
  rol: string;        // nombre del rol: "admin", "mesero", etc.
  username: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ═══════════════════════════════════════════════════════
  // REGISTRO DE TENANT (crear restaurante + primer admin)
  // ═══════════════════════════════════════════════════════
  // Este es el PRIMER endpoint que un nuevo cliente usa.
  // Crea el restaurante y su primer usuario administrador.
  //
  // ¿POR QUÉ USAR UNA TRANSACCIÓN ($transaction)?
  // Porque necesitamos crear 3 registros que DEBEN existir juntos:
  //   1. El tenant (restaurante)
  //   2. Los roles predeterminados (admin, mesero, cocinero, etc.)
  //   3. El primer usuario admin
  //
  // Si el paso 3 falla (ej: el hash de la contraseña da error),
  // NO queremos que quede un tenant huérfano sin admin.
  // La transacción garantiza: "o se crean TODOS o no se crea NINGUNO".

  async register(dto: RegisterTenantDto) {
    // Verificar que el slug no está en uso
    const existingTenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.slug },
    });

    if (existingTenant) {
      // ConflictException = HTTP 409
      // Significa "el recurso que intentas crear ya existe"
      throw new ConflictException(
        `El slug "${dto.slug}" ya está en uso. Elige otro.`,
      );
    }

    // ¿QUÉ ES BCRYPT?
    // bcrypt es un algoritmo de hashing para contraseñas.
    // "Hashing" significa convertir "miContraseña123" en algo como
    // "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy"
    //
    // Es IRREVERSIBLE: no puedes obtener la contraseña original del hash.
    // Para verificar, se hashea la contraseña que el usuario ingresa
    // y se compara con el hash almacenado.
    //
    // El número 12 es el "salt rounds" — cuántas veces se procesa.
    // Más rounds = más seguro pero más lento. 12 es el estándar actual.
    const passwordHash = await bcrypt.hash(dto.password, 12);

    // Transacción: todo o nada
    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Crear el tenant (restaurante)
      const tenant = await tx.tenant.create({
        data: {
          nombre: dto.nombreRestaurante,
          slug: dto.slug,
          plan: 'trial',
          trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 días
        },
      });

      // 2. Crear roles predeterminados
      //    esSistema = true → el admin no puede borrarlos
      const rolesData = [
        { nombre: 'admin', permisos: ['*'], esSistema: true },
        { nombre: 'gerente', permisos: ['ordenes:*', 'reportes:*', 'personal:*', 'descuentos:autorizar'], esSistema: true },
        { nombre: 'mesero', permisos: ['ordenes:crear', 'ordenes:ver', 'mesas:ver'], esSistema: true },
        { nombre: 'cocinero', permisos: ['ordenes:ver', 'cocina:*'], esSistema: true },
        { nombre: 'bartender', permisos: ['ordenes:ver', 'barra:*'], esSistema: true },
        { nombre: 'cajero', permisos: ['pagos:*', 'turnos:*', 'ordenes:ver'], esSistema: true },
      ];

      // createMany inserta muchos registros en un solo query SQL — más eficiente.
      await tx.role.createMany({
        data: rolesData.map((r) => ({
          tenantId: tenant.id,
          nombre: r.nombre,
          permisos: r.permisos,
          esSistema: r.esSistema,
        })),
      });

      // Buscar el rol admin que acabamos de crear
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

    // Generar JWT para que el admin quede logueado inmediatamente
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

  // ═══════════════════════════════════════════════════════
  // LOGIN CON USERNAME + PASSWORD
  // ═══════════════════════════════════════════════════════
  // Para gerentes y admin que entran desde su computadora.

  async login(dto: LoginDto) {
    // 1. Buscar el tenant por slug
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.slug },
    });

    if (!tenant || !tenant.activo) {
      throw new NotFoundException('Restaurante no encontrado o inactivo');
    }

    // 2. Buscar al usuario en ESE tenant específico
    //    El unique constraint [tenantId, username] garantiza que
    //    "carlos.m" en "tacos-el-patron" es diferente de
    //    "carlos.m" en "sushi-express".
    const user = await this.prisma.runAsTenant(tenant.id, (tx) => 
      tx.personal.findUnique({
        where: {
          tenantId_username: {
            tenantId: tenant.id,
            username: dto.username,
          },
        },
        include: { rol: true }, // JOIN con la tabla roles
      })
    );

    if (!user || !user.activo || user.deletedAt) {
      // ⚠️ SEGURIDAD: No decimos "usuario no encontrado" ni "contraseña incorrecta"
      // por separado. Si lo hiciéramos, un atacante podría saber qué usernames existen.
      // Siempre el mismo mensaje genérico.
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // 3. Comparar la contraseña con el hash almacenado
    //    bcrypt.compare('contraseñaIngresada', hashAlmacenado) → true/false
    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);

    if (!passwordValid) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // 4. Generar JWT
    const token = this.generateToken({
      sub: user.id,
      tenantId: tenant.id,
      rol: user.rol.nombre,
      username: user.username,
    });

    return {
      token,
      tenant: {
        id: tenant.id,
        nombre: tenant.nombre,
        slug: tenant.slug,
      },
      user: {
        id: user.id,
        nombreCompleto: user.nombreCompleto,
        username: user.username,
        rol: user.rol.nombre,
      },
    };
  }

  // ═══════════════════════════════════════════════════════
  // LOGIN CON PIN (meseros en tablet)
  // ═══════════════════════════════════════════════════════
  // El PIN es de 4-6 dígitos. Es menos seguro que una contraseña,
  // pero en un restaurante la tablet está en un lugar controlado
  // y la velocidad de acceso es crítica.
  //
  // FLUJO: El mesero llega, toca la pantalla, teclea "1234", listo.
  // No necesita recordar un username.

  async loginWithPin(dto: PinLoginDto) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.slug },
    });

    if (!tenant || !tenant.activo) {
      throw new NotFoundException('Restaurante no encontrado o inactivo');
    }

    // Buscar TODOS los usuarios activos del tenant que tengan PIN
    // y comparar uno por uno.
    //
    // ¿Por qué no buscar por PIN directamente?
    // Porque el PIN está hasheado. No puedes hacer WHERE pin_acceso = '1234'
    // ya que lo que está almacenado es un hash. Necesitas bcrypt.compare()
    // para cada uno.
    //
    // ¿Es esto lento? En un restaurante típico con 20 empleados: no.
    // bcrypt.compare tarda ~100ms × 20 = 2 segundos en el PEOR caso.
    // En la práctica, encuentra match mucho antes.
    const users = await this.prisma.runAsTenant(tenant.id, (tx) => 
      tx.personal.findMany({
        where: {
          tenantId: tenant.id,
          activo: true,
          deletedAt: null,
          pinAcceso: { not: null }, // solo usuarios que tienen PIN configurado
        },
        include: { rol: true },
      })
    );

    // Iterar y comparar el PIN con cada hash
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
          tenant: {
            id: tenant.id,
            nombre: tenant.nombre,
            slug: tenant.slug,
          },
          user: {
            id: user.id,
            nombreCompleto: user.nombreCompleto,
            username: user.username,
            rol: user.rol.nombre,
          },
        };
      }
    }

    throw new UnauthorizedException('PIN incorrecto');
  }

  // ═══════════════════════════════════════════════════════
  // VERIFICAR TOKEN (para el guard de autenticación)
  // ═══════════════════════════════════════════════════════

  verifyToken(token: string): AuthPayload {
    try {
      // jwt.verify decodifica el token Y verifica que no ha sido alterado.
      // Si alguien modifica el payload, la firma no coincide → error.
      return jwt.verify(
        token,
        this.config.get<string>('JWT_SECRET')!,
      ) as unknown as AuthPayload;
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }
  }

  // ═══════════════════════════════════════════════════════
  // HELPER: Generar JWT
  // ═══════════════════════════════════════════════════════
  // ¿QUÉ ES UN JWT (JSON Web Token)?
  // Es una "credencial digital" que el servidor le da al cliente
  // después de un login exitoso. El cliente la envía en cada petición
  // posterior en el header: Authorization: Bearer <token>
  //
  // El JWT tiene 3 partes separadas por puntos:
  //   header.payload.signature
  //
  // - header:    algoritmo de firma (HS256)
  // - payload:   los datos del usuario (id, tenantId, rol)
  // - signature: firma criptográfica usando JWT_SECRET
  //
  // Nadie puede falsificar un JWT sin conocer el JWT_SECRET.

  private generateToken(payload: AuthPayload): string {
    const secret = this.config.get<string>('JWT_SECRET')!;
    const expiresIn = this.config.get<string>('JWT_EXPIRES_IN') || '24h';
    return jwt.sign(payload as object, secret, { expiresIn } as jwt.SignOptions);
  }
}
