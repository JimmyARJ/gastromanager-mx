const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');

const IGNORED_FILES = new Set([
  'scripts/scan-secrets.js',
  'apps/api/src/common/utils/log-redactor.ts',
  'apps/api/src/common/utils/log-redactor.spec.ts',
  'apps/api/src/common/config/env.validation.spec.ts',
]);

const SECRET_PATTERNS = [
  {
    id: 'PRIVATE_KEY_HEADER',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
    description: 'Llave privada PEM/SSH en texto plano',
  },
  {
    id: 'STRIPE_LIVE_SECRET_KEY',
    regex: /\bsk_live_[A-Za-z0-9]{20,}\b/,
    description: 'Llave secreta de producción de Stripe (sk_live_)',
  },
  {
    id: 'AWS_ACCESS_KEY_ID',
    regex: /\bAKIA[0-9A-Z]{16}\b/,
    description: 'AWS Access Key ID (AKIA...)',
  },
  {
    id: 'GITHUB_PAT',
    regex: /\bghp_[A-Za-z0-9]{36}\b/,
    description: 'GitHub Personal Access Token (ghp_)',
  },
];

function main() {
  const trackedRaw = execFileSync('git', ['ls-files'], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
  });
  const files = trackedRaw
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean);

  const findings = [];

  for (const relPath of files) {
    const normalized = relPath.replace(/\\/g, '/');
    if (IGNORED_FILES.has(normalized)) continue;
    if (normalized.endsWith('.png') || normalized.endsWith('.ico') || normalized.endsWith('.lock')) {
      continue;
    }

    const fullPath = path.join(ROOT_DIR, relPath);
    if (!fs.existsSync(fullPath)) continue;

    const content = fs.readFileSync(fullPath, 'utf8');
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const pattern of SECRET_PATTERNS) {
        if (pattern.regex.test(line)) {
          findings.push({
            file: normalized,
            line: i + 1,
            ruleId: pattern.id,
            description: pattern.description,
          });
        }
      }
    }
  }

  if (findings.length > 0) {
    console.error('[SecretScanner] ERROR: Se detectaron posibles secretos en el repositorio:');
    for (const f of findings) {
      console.error(`  - ${f.file}:${f.line} [${f.ruleId}] ${f.description}`);
    }
    process.exit(1);
  }

  console.log(`[SecretScanner] OK — ${files.length} archivos verificados, 0 secretos expuestos.`);
}

main();
