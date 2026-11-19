# ==============================================================================
# docs/hardening/evidencia.ps1 — Recolección Reproducible de Evidencia de Auditoría
# ==============================================================================
# Ejecuta controles técnicos automatizados sin exponer secretos ni PII,
# generando artefactos fechados en UTF-8 sin BOM bajo docs/hardening/artifacts/.

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$ArtifactsDir = Join-Path $PSScriptRoot "artifacts"
if (-not (Test-Path $ArtifactsDir)) {
  New-Item -ItemType Directory -Path $ArtifactsDir | Out-Null
}

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $utf8NoBom)
}

function Assert-ExitZero([string]$StepName) {
  if ($LASTEXITCODE -ne 0) {
    throw "Fallo en paso [$StepName] con codigo de salida $LASTEXITCODE"
  }
}

function Load-EnvFile([bool]$UseTestDb) {
  if (-not (Test-Path ".env")) { return }
  Get-Content ".env" | ForEach-Object {
    if ($_ -match '^([^#=]+)=(.*)$') {
      $k = $matches[1].Trim()
      $v = $matches[2].Trim().Trim('"')
      if ($UseTestDb -and ($k -eq 'DATABASE_URL' -or $k -eq 'APP_DATABASE_URL')) {
        $v = $v -replace 'gastromanager_dev', 'gastromanager_test'
      }
      Set-Item -Path "env:$k" -Value $v
    }
  }
}

Push-Location $RepoRoot
try {
  $startedAt = (Get-Date).ToUniversalTime().ToString("o")
  $gitCommit = (git rev-parse --short HEAD).Trim()
  $gitBranch = (git rev-parse --abbrev-ref HEAD).Trim()

  Write-Host "[Evidencia 1/6] Verificando UTF-8 sin BOM y escaneo de secretos..."
  node scripts/check-bom.js; Assert-ExitZero "check-bom"
  node scripts/scan-secrets.js; Assert-ExitZero "scan-secrets"

  Write-Host "[Evidencia 2/6] Ejecutando pruebas unitarias (print, print-agent, api + cobertura)..."
  pnpm --filter @gastromanager/print test; Assert-ExitZero "print-test"
  pnpm --filter @gastromanager/print-agent test; Assert-ExitZero "print-agent-test"
  pnpm --filter @gastromanager/api test -- --coverage --coverageReporters="json-summary" --coverageReporters="text-summary"; Assert-ExitZero "api-unit-test"

  Write-Host "[Evidencia 3/6] Ejecutando Quality Gate (Prettier + ESLint Ratchet + Cobertura crítica >=80%)..."
  pnpm quality:gate; Assert-ExitZero "quality-gate"

  Write-Host "[Evidencia 4/6] Ejecutando revisión periódica de accesos, roles y sesiones..."
  Load-EnvFile $false
  npx tsx scripts/access-review.ts; Assert-ExitZero "access-review"

  Write-Host "[Evidencia 5/6] Recolectando resumen de dependencias (pnpm audit --prod)..."
  $auditStatus = "ok"
  $auditSummary = @{ critical = 0; high = 0; moderate = 0; low = 0; info = 0 }
  try {
    $auditRaw = & pnpm audit --prod --json 2>$null
    $auditParsed = ($auditRaw -join "`n") | ConvertFrom-Json
    if ($auditParsed.metadata.vulnerabilities) {
      $v = $auditParsed.metadata.vulnerabilities
      $auditSummary = @{
        critical = [int]$v.critical
        high     = [int]$v.high
        moderate = [int]$v.moderate
        low      = [int]$v.low
        info     = [int]$v.info
      }
    }
  } catch {
    $auditStatus = "warning_or_offline"
  }

  Write-Host "[Evidencia 6/6] Verificando recreación de BD de pruebas, RLS y aceptación legal (RTO simulado)..."
  $restoreStart = Get-Date
  Load-EnvFile $true
  pnpm --filter @gastromanager/api exec jest --config ./test/jest-e2e.json --testPathPatterns="rls|legal-and-hardening"; Assert-ExitZero "rls-and-legal-e2e"
  $restoreSeconds = [math]::Round(((Get-Date) - $restoreStart).TotalSeconds, 2)

  $summaryObj = [ordered]@{
    generatedAtUtc         = (Get-Date).ToUniversalTime().ToString("o")
    startedAtUtc           = $startedAt
    gitBranch              = $gitBranch
    gitCommit              = $gitCommit
    bomCheck               = "PASS"
    secretScan             = "PASS"
    qualityGate            = "PASS"
    accessReview           = "PASS"
    accessReviewReport     = "docs/hardening/artifacts/access-review-report.json"
    qualityMetricsReport   = "docs/hardening/artifacts/quality-metrics-after.json"
    pnpmAuditStatus        = $auditStatus
    pnpmAuditProdCounts    = $auditSummary
    rlsAndLegalE2E         = "PASS"
    simulatedRestoreRtoSec = $restoreSeconds
    rtoObjectiveSec        = 1800
    rtoWithinObjective     = ($restoreSeconds -le 1800)
  }

  $summaryJson = ($summaryObj | ConvertTo-Json -Depth 5) + "`n"
  $outPath = Join-Path $ArtifactsDir "evidencia-resumen.json"
  Write-Utf8NoBom $outPath $summaryJson
  Write-Host "[Evidencia] OK — Resumen escrito en docs/hardening/artifacts/evidencia-resumen.json"
} finally {
  Pop-Location
}
