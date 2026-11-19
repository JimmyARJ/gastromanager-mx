// ─────────────────────────────────────────────────────────────────
// scripts/access-review.ts — Revisión periódica de accesos, roles y sesiones
// ─────────────────────────────────────────────────────────────────
// Control técnico asociado a ISO/IEC 27001:2022 A.5.18 / SOC 2 CC6.2:
// Genera un reporte auditable por tenant de cuentas activas/inactivas,
// roles asignados, permisos y familias de refresh_token vigentes,
// SIN incluir hashes de contraseña, PIN ni secretos.
//
// USO:
//   npx tsx scripts/access-review.ts

import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

interface AccessReviewAccountRow {
  tenantId: string;
  tenantSlug: string;
  personalId: number;
  username: string;
  nombreCompleto: string;
  rolNombre: string;
  permisos: string[];
  activo: boolean;
  eliminado: boolean;
  bloqueado: boolean;
  tokenVersion: number;
  familiasRefreshActivas: number;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const tenants = await prisma.tenant.findMany({
      select: { id: true, slug: true, nombre: true, activo: true },
      orderBy: { createdAt: 'asc' },
    });

    const accounts: AccessReviewAccountRow[] = [];
    const now = new Date();

    for (const tenant of tenants) {
      const personalList = await prisma.personal.findMany({
        where: { tenantId: tenant.id },
        include: {
          rol: true,
          refreshTokens: {
            where: {
              revocado: false,
              expiraEn: { gt: now },
            },
            select: { familia: true },
          },
        },
        orderBy: { id: 'asc' },
      });

      for (const p of personalList) {
        const familiasUnicas = new Set(p.refreshTokens.map((rt) => rt.familia));
        accounts.push({
          tenantId: tenant.id,
          tenantSlug: tenant.slug,
          personalId: p.id,
          username: p.username,
          nombreCompleto: p.nombreCompleto,
          rolNombre: p.rol.nombre,
          permisos: p.rol.permisos,
          activo: p.activo,
          eliminado: p.deletedAt !== null,
          bloqueado: Boolean(p.bloqueadoHasta && p.bloqueadoHasta > now),
          tokenVersion: p.tokenVersion,
          familiasRefreshActivas: familiasUnicas.size,
        });
      }
    }

    const anomalies = accounts.filter(
      (a) =>
        (!a.activo && a.familiasRefreshActivas > 0) ||
        (a.eliminado && a.familiasRefreshActivas > 0) ||
        ((a.rolNombre === 'admin' || a.rolNombre === 'gerente') && a.familiasRefreshActivas > 3),
    );

    const report = {
      controlId: 'CTRL-02-ACCESS-REVIEW',
      generatedAt: now.toISOString(),
      tenantsReviewed: tenants.length,
      totalAccounts: accounts.length,
      activeAccounts: accounts.filter((a) => a.activo && !a.eliminado).length,
      inactiveOrDeletedAccounts: accounts.filter((a) => !a.activo || a.eliminado).length,
      anomaliesDetected: anomalies.length,
      anomalies,
      accounts,
    };

    const outPath = path.resolve(
      __dirname,
      '..',
      'docs',
      'hardening',
      'artifacts',
      'access-review-report.json',
    );
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

    console.log(
      `[AccessReview] OK — ${tenants.length} tenants, ${accounts.length} cuentas revisadas, ${anomalies.length} anomalías. Reporte en docs/hardening/artifacts/access-review-report.json`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[AccessReview] ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
