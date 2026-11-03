param(
  [Parameter(Mandatory = $false)]
  [string]$ServiceName = "GastroManagerPrintAgent"
)

$ErrorActionPreference = "SilentlyContinue"
Stop-ScheduledTask -TaskName $ServiceName
Unregister-ScheduledTask -TaskName $ServiceName -Confirm:$false
Write-Host "Servicio '$ServiceName' detenido y desinstalado."
