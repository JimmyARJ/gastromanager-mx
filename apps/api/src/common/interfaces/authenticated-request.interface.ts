import { Request } from 'express';
import { JwtPayload } from 'jsonwebtoken';

export interface JwtUserPayload {
  sub: number;
  tenantId: string;
  rolId: number;
  rol?: string;
  tokenVersion: number;
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: number;
  tenantId: string;
  jti: string;
  familia: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedRequest extends Request {
  user: JwtUserPayload;
}

export function parseJwtUserPayload(decoded: string | JwtPayload): JwtUserPayload {
  if (typeof decoded === 'string' || !decoded || typeof decoded !== 'object') {
    throw new Error('JWT_PAYLOAD_INVALIDO');
  }
  const obj = decoded as Record<string, unknown>;
  if (
    typeof obj.sub !== 'number' ||
    typeof obj.tenantId !== 'string' ||
    typeof obj.rolId !== 'number' ||
    typeof obj.tokenVersion !== 'number'
  ) {
    throw new Error('JWT_PAYLOAD_INVALIDO');
  }
  return {
    sub: obj.sub,
    tenantId: obj.tenantId,
    rolId: obj.rolId,
    rol: typeof obj.rol === 'string' ? obj.rol : undefined,
    tokenVersion: obj.tokenVersion,
  };
}

export function parseRefreshTokenPayload(decoded: string | JwtPayload): RefreshTokenPayload {
  if (typeof decoded === 'string' || !decoded || typeof decoded !== 'object') {
    throw new Error('REFRESH_PAYLOAD_INVALIDO');
  }
  const obj = decoded as Record<string, unknown>;
  if (
    typeof obj.sub !== 'number' ||
    typeof obj.tenantId !== 'string' ||
    typeof obj.jti !== 'string' ||
    typeof obj.familia !== 'string'
  ) {
    throw new Error('REFRESH_PAYLOAD_INVALIDO');
  }
  return {
    sub: obj.sub,
    tenantId: obj.tenantId,
    jti: obj.jti,
    familia: obj.familia,
  };
}
