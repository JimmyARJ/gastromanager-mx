const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const WEB_DIR = path.join(ROOT_DIR, 'apps', 'web');
const API_COVERAGE_SUMMARY = path.join(
  ROOT_DIR,
  'apps',
  'api',
  'src',
  'coverage',
  'coverage-summary.json',
);
const ARTIFACT_OUT = path.join(
  ROOT_DIR,
  'docs',
  'hardening',
  'artifacts',
  'quality-metrics-after.json',
);

// Umbrales Ratchet: el CI falla si algún cambio empeora estas métricas
const RATCHET_CEILINGS = {
  eslintErrors: 0,
  complexityWarnings: 56,
  maxDepthWarnings: 7,
  maxLinesWarnings: 62,
  maxParamsWarnings: 4,
};

const CRITICAL_MODULES_MIN_LINE_PCT = 80.0;
const CRITICAL_MODULES = [
  'src/modules/operaciones/domain/pricing.ts',
  'src/modules/auth/auth.service.ts',
  'src/modules/auth/auth.guard.ts',
  'src/modules/auth/guards/permissions.guard.ts',
  'src/prisma/prisma.service.ts',
  'src/modules/audit/audit.service.ts',
  'src/modules/billing/limits.service.ts',
  'src/modules/billing/domain/estado-efectivo.ts',
  'src/modules/billing/guards/tenant-status.guard.ts',
  'src/modules/inventario/domain/inventario-costos.ts',
  'src/modules/impresion/domain/ruteo-estaciones.ts',
  'src/common/config/env.validation.ts',
  'src/common/utils/log-redactor.ts',
  'src/modules/legal/legal.service.ts',
  'src/modules/facturacion/domain/csd-vault.ts',
  'src/modules/facturacion/domain/cfdi-builder.ts',
  'src/modules/facturacion/domain/autofactura-token.ts',
  'src/modules/facturacion/domain/zip-builder.ts',
];

const GLOBAL_COVERAGE_FLOOR = {
  statements: 60.0,
  branches: 40.0,
  functions: 44.0,
  lines: 60.0,
};

function findPrettierBin() {
  const pnpmDir = path.join(ROOT_DIR, 'node_modules', '.pnpm');
  if (fs.existsSync(pnpmDir)) {
    const entries = fs.readdirSync(pnpmDir);
    const prettierEntry = entries.find((e) => e.startsWith('prettier@'));
    if (prettierEntry) {
      const binPath = path.join(
        pnpmDir,
        prettierEntry,
        'node_modules',
        'prettier',
        'bin',
        'prettier.cjs',
      );
      if (fs.existsSync(binPath)) return binPath;
    }
  }
  return require.resolve('prettier/bin/prettier.cjs', { paths: [ROOT_DIR, WEB_DIR] });
}

async function runStaticAnalysis() {
  const prettierBin = findPrettierBin();
  console.log('[QualityGate] 1/3 Verificando formato con Prettier (--check)...');
  execFileSync(
    process.execPath,
    [
      prettierBin,
      '--check',
      'packages/*/src/**/*.ts',
      'apps/print-agent/src/**/*.ts',
      'apps/api/src/**/*.ts',
      'apps/web/src/**/*.{ts,tsx}',
    ],
    { cwd: ROOT_DIR, stdio: 'inherit' },
  );

  console.log('[QualityGate] 2/3 Ejecutando ESLint + Reglas de Complejidad Ciclomática...');
  const eslintPkgPath = require.resolve('eslint', { paths: [WEB_DIR, ROOT_DIR] });
  const { ESLint } = require(eslintPkgPath);

  const eslint = new ESLint({
    cwd: ROOT_DIR,
    overrideConfigFile: path.join(WEB_DIR, 'eslint.config.mjs'),
  });

  const results = await eslint.lintFiles([
    'apps/web/src/**/*.ts',
    'apps/web/src/**/*.tsx',
    'apps/api/src/**/*.ts',
    'packages/shared-types/src/**/*.ts',
    'packages/print/src/**/*.ts',
    'apps/print-agent/src/**/*.ts',
  ]);

  let errors = 0;
  let warnings = 0;
  let complexityWarnings = 0;
  let maxDepthWarnings = 0;
  let maxLinesWarnings = 0;
  let maxParamsWarnings = 0;

  for (const r of results) {
    errors += r.errorCount;
    warnings += r.warningCount;
    for (const m of r.messages) {
      if (m.ruleId === 'complexity') complexityWarnings++;
      if (m.ruleId === 'max-depth') maxDepthWarnings++;
      if (m.ruleId === 'max-lines-per-function') maxLinesWarnings++;
      if (m.ruleId === 'max-params') maxParamsWarnings++;
      if (m.severity === 2) {
        console.error(
          `  [ESLint Error] ${path.relative(ROOT_DIR, r.filePath)}:${m.line} (${m.ruleId}): ${m.message}`,
        );
      }
    }
  }

  if (errors > RATCHET_CEILINGS.eslintErrors) {
    throw new Error(
      `Ratchet falló: ${errors} errores de ESLint detectados (máximo permitido: ${RATCHET_CEILINGS.eslintErrors}).`,
    );
  }
  if (complexityWarnings > RATCHET_CEILINGS.complexityWarnings) {
    throw new Error(
      `Ratchet falló: advertencias de complejidad ciclomática (${complexityWarnings}) superan el techo (${RATCHET_CEILINGS.complexityWarnings}).`,
    );
  }
  if (maxDepthWarnings > RATCHET_CEILINGS.maxDepthWarnings) {
    throw new Error(
      `Ratchet falló: advertencias de max-depth (${maxDepthWarnings}) superan el techo (${RATCHET_CEILINGS.maxDepthWarnings}).`,
    );
  }
  if (maxLinesWarnings > RATCHET_CEILINGS.maxLinesWarnings) {
    throw new Error(
      `Ratchet falló: advertencias de max-lines-per-function (${maxLinesWarnings}) superan el techo (${RATCHET_CEILINGS.maxLinesWarnings}).`,
    );
  }
  if (maxParamsWarnings > RATCHET_CEILINGS.maxParamsWarnings) {
    throw new Error(
      `Ratchet falló: advertencias de max-params (${maxParamsWarnings}) superan el techo (${RATCHET_CEILINGS.maxParamsWarnings}).`,
    );
  }

  return {
    tool: 'ESLint 9.39.5 + typescript-eslint 8.70.0 + Prettier 3.9.6',
    filesAnalyzed: results.length,
    errors,
    warnings,
    breakdown: {
      complexityOver10: complexityWarnings,
      maxDepthOver4: maxDepthWarnings,
      maxLinesPerFunctionOver80: maxLinesWarnings,
      maxParamsOver5: maxParamsWarnings,
    },
    ratchetCeilings: RATCHET_CEILINGS,
    prettierCheck: { passed: true, unformattedFiles: 0 },
  };
}

function verifyCoverageRatchet() {
  console.log(
    '[QualityGate] 3/3 Verificando cobertura (>= 80% en módulos críticos + Ratchet global)...',
  );
  if (!fs.existsSync(API_COVERAGE_SUMMARY)) {
    throw new Error(
      `No se encontró ${API_COVERAGE_SUMMARY}. Ejecuta primero jest --coverage en apps/api.`,
    );
  }

  const raw = JSON.parse(fs.readFileSync(API_COVERAGE_SUMMARY, 'utf8'));
  const total = raw.total;

  if (total.lines.pct < GLOBAL_COVERAGE_FLOOR.lines) {
    throw new Error(
      `Ratchet global de líneas falló: ${total.lines.pct}% < ${GLOBAL_COVERAGE_FLOOR.lines}%`,
    );
  }
  if (total.statements.pct < GLOBAL_COVERAGE_FLOOR.statements) {
    throw new Error(
      `Ratchet global de sentencias falló: ${total.statements.pct}% < ${GLOBAL_COVERAGE_FLOOR.statements}%`,
    );
  }

  const normalizedMap = new Map();
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'total') continue;
    const rel = k.replace(/\\/g, '/');
    normalizedMap.set(rel, v);
  }

  const criticalResults = {};
  for (const modSuffix of CRITICAL_MODULES) {
    const matchEntry = Array.from(normalizedMap.entries()).find(([k]) => k.endsWith(modSuffix));
    if (!matchEntry) {
      throw new Error(`Módulo crítico no encontrado en reporte de cobertura: ${modSuffix}`);
    }
    const linePct = matchEntry[1].lines.pct;
    criticalResults[modSuffix] = linePct;
    if (linePct < CRITICAL_MODULES_MIN_LINE_PCT) {
      throw new Error(
        `Umbral crítico incumplido en ${modSuffix}: ${linePct}% < ${CRITICAL_MODULES_MIN_LINE_PCT}%`,
      );
    }
  }

  return {
    tool: 'Jest 30.5.2 (apps/api)',
    global: {
      statementsPct: total.statements.pct,
      branchesPct: total.branches.pct,
      functionsPct: total.functions.pct,
      linesPct: total.lines.pct,
    },
    globalFloor: GLOBAL_COVERAGE_FLOOR,
    criticalThresholdPct: CRITICAL_MODULES_MIN_LINE_PCT,
    criticalModulesLinesPct: criticalResults,
  };
}

async function main() {
  const staticAnalysis = await runStaticAnalysis();
  const coverage = verifyCoverageRatchet();

  const report = {
    stage: 'AFTER_PASO_3',
    verifiedAt: new Date().toISOString(),
    staticAnalysis,
    coverage,
  };

  fs.mkdirSync(path.dirname(ARTIFACT_OUT), { recursive: true });
  fs.writeFileSync(ARTIFACT_OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`[QualityGate] OK — Reporte guardado en ${path.relative(ROOT_DIR, ARTIFACT_OUT)}`);
}

main().catch((err) => {
  console.error('[QualityGate] ERROR:', err.message || err);
  process.exit(1);
});
