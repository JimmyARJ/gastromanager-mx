param(
  [Parameter(Mandatory = $false)]
  [string]$ServiceName = "GastroManagerPrintAgent",

  [Parameter(Mandatory = $false)]
  [string]$ApiUrl = "https://api.gastromanager.mx/api/v1",

  [Parameter(Mandatory = $false)]
  [string]$PairingCode = "",

  [Parameter(Mandatory = $false)]
  [int]$LanPort = 9101
)

$ErrorActionPreference = "Stop"

$AgentRoot = Split-Path -Parent $PSScriptRoot
$NodePath = (Get-Command node -ErrorAction Stop).Source
$CliScript = Join-Path $AgentRoot "dist\apps\print-agent\src\cli.js"
$StateDir = Join-Path $env:ProgramData "GastroManager\PrintAgent"
$StatePath = Join-Path $StateDir "print-agent-state.json"
$WrapperBat = Join-Path $StateDir "run-agent.bat"

if (-not (Test-Path $StateDir)) {
  New-Item -ItemType Directory -Path $StateDir -Force | Out-Null
}

$BatLines = @(
  "@echo off",
  "set GASTROMANAGER_API_URL=$ApiUrl",
  "set GASTROMANAGER_AGENT_STATE_PATH=$StatePath",
  "set GASTROMANAGER_AGENT_LAN_PORT=$LanPort"
)
if ($PairingCode -ne "") {
  $BatLines += "set GASTROMANAGER_PAIRING_CODE=$PairingCode"
}
$BatLines += "`"$NodePath`" `"$CliScript`""

[System.IO.File]::WriteAllLines($WrapperBat, $BatLines, (New-Object System.Text.UTF8Encoding($false)))

# Registra tarea programada de sistema al arranque de Windows (no requiere NSSM externo)
$Action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$WrapperBat`""
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
$Principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask -TaskName $ServiceName -Action $Action -Trigger $Trigger -Settings $Settings -Principal $Principal -Force | Out-Null
Start-ScheduledTask -TaskName $ServiceName

Write-Host "Servicio '$ServiceName' instalado e iniciado exitosamente en $StateDir"
