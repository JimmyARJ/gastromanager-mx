import { createHmac, timingSafeEqual } from 'crypto';

export interface AutofacturaTokenPayload {
  t: string;
  o: string;
  v: 1;
}

export interface DownloadTokenPayload {
  t: string;
  c: string;
  exp: number;
  v: 1;
}

function hmacB64Url(input: string, secret: string): string {
  return createHmac('sha256', secret).update(input, 'utf8').digest('base64url');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function signAutofacturaToken(
  params: { tenantId: string; ordenId: bigint | string },
  secret: string,
): string {
  const payload: AutofacturaTokenPayload = {
    t: params.tenantId,
    o: params.ordenId.toString(),
    v: 1,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = hmacB64Url(`af:${body}`, secret);
  return `${body}.${sig}`;
}

export function verifyAutofacturaToken(
  token: string,
  secret: string,
): { tenantId: string; ordenId: bigint } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = hmacB64Url(`af:${body}`, secret);
  if (!safeEqualStrings(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as Partial<AutofacturaTokenPayload>;
    if (
      parsed.v !== 1 ||
      typeof parsed.t !== 'string' ||
      !/^[0-9a-fA-F-]{36}$/.test(parsed.t) ||
      typeof parsed.o !== 'string' ||
      !/^\d+$/.test(parsed.o)
    ) {
      return null;
    }
    return { tenantId: parsed.t, ordenId: BigInt(parsed.o) };
  } catch {
    return null;
  }
}

export function signDownloadToken(
  params: { tenantId: string; cfdiId: string; ttlSeconds?: number },
  secret: string,
  nowMs = Date.now(),
): string {
  const ttl = params.ttlSeconds ?? 900;
  const payload: DownloadTokenPayload = {
    t: params.tenantId,
    c: params.cfdiId,
    exp: Math.floor(nowMs / 1000) + ttl,
    v: 1,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = hmacB64Url(`dl:${body}`, secret);
  return `${body}.${sig}`;
}

export function verifyDownloadToken(
  token: string,
  secret: string,
  nowMs = Date.now(),
): { tenantId: string; cfdiId: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = hmacB64Url(`dl:${body}`, secret);
  if (!safeEqualStrings(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as Partial<DownloadTokenPayload>;
    if (
      parsed.v !== 1 ||
      typeof parsed.t !== 'string' ||
      typeof parsed.c !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(nowMs / 1000)) {
      return null;
    }
    return { tenantId: parsed.t, cfdiId: parsed.c };
  } catch {
    return null;
  }
}

export function isWithinAutofacturaDeadline(
  fechaVenta: Date,
  modo: string,
  diasNaturales?: number | null,
  now = new Date(),
): boolean {
  if (modo === 'DIAS_NATURALES' && diasNaturales && diasNaturales > 0) {
    const limit = new Date(fechaVenta.getTime() + diasNaturales * 24 * 60 * 60 * 1000);
    return now.getTime() <= limit.getTime();
  }
  const endOfMonthUtc = new Date(
    Date.UTC(fechaVenta.getUTCFullYear(), fechaVenta.getUTCMonth() + 1, 0, 23, 59, 59, 999),
  );
  return now.getTime() <= endOfMonthUtc.getTime();
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  consume(key: string, maxRequests: number, windowMs: number, nowMs = Date.now()): boolean {
    const cutoff = nowMs - windowMs;
    const prev = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (prev.length >= maxRequests) {
      this.buckets.set(key, prev);
      return false;
    }
    prev.push(nowMs);
    this.buckets.set(key, prev);
    return true;
  }
}
