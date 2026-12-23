# Manda el Excel al portal cada vez que cambia. Déjalo abierto en una PC que siempre esté encendida.
# Los datos van en configuracion.txt, en esta misma carpeta.
param([switch]$UnaVez)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$conf = @{}
Get-Content (Join-Path $PSScriptRoot 'configuracion.txt') -Encoding UTF8 | ForEach-Object {
  if ($_ -match '^\s*([A-Z]+)\s*=\s*(.+?)\s*$') { $conf[$Matches[1]] = $Matches[2] }
}
foreach ($k in 'PORTAL', 'CLAVE', 'EXCEL') { if (-not $conf[$k]) { throw "Falta $k en configuracion.txt" } }
if (-not (Test-Path -LiteralPath $conf.EXCEL)) { throw "No encuentro el Excel: $($conf.EXCEL)" }
$anterior = ''
while ($true) {
  try {
    # se abre en modo compartido para no estorbar a Excel ni a OneDrive
    $f = [IO.File]::Open($conf.EXCEL, 'Open', 'Read', [IO.FileShare]'ReadWrite, Delete')
    try { $m = New-Object IO.MemoryStream; $f.CopyTo($m); $bytes = $m.ToArray() } finally { $f.Dispose() }
    $sha = [Security.Cryptography.SHA256]::Create()
    $huella = [BitConverter]::ToString($sha.ComputeHash($bytes))
    $cambio = $huella -ne $anterior
    $url = $conf.PORTAL.TrimEnd('/') + '/api/pc?nombre=' + [Uri]::EscapeDataString([IO.Path]::GetFileName($conf.EXCEL))
    if ($cambio) { $envio = $bytes } else { $envio = [byte[]]@() }
    $r = Invoke-WebRequest -UseBasicParsing -Method Post -Uri $url -Headers @{ Authorization = 'Bearer ' + $conf.CLAVE } -ContentType 'application/octet-stream' -Body $envio -TimeoutSec 60
    $anterior = $huella
    if ($cambio) { Write-Host "$(Get-Date -Format 'HH:mm:ss')  Enviado al portal" }
  } catch { Write-Host "$(Get-Date -Format 'HH:mm:ss')  No se pudo enviar: $($_.Exception.Message). Se intenta de nuevo." -ForegroundColor Yellow }
  if ($UnaVez) { break }
  Start-Sleep -Seconds 20
}
