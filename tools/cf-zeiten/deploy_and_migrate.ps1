param(
  [switch]$SkipExport,
  [switch]$SwitchApp
)

$ErrorActionPreference = 'Continue'
$env:WRANGLER_HIDE_BANNER = 'true'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
Set-Location $Here

Write-Host "=== OmegaSim Zeitenmessung -> Cloudflare D1 Deploy & Verlustfreie Migration ===" -ForegroundColor Cyan

# 1. Cloudflare-Anmeldung pruefen (oder Login starten)
$who = & npx.cmd wrangler whoami 2>&1 | Out-String
if ($LASTEXITCODE -ne 0 -or $who -match 'not authenticated') {
  Write-Host "Cloudflare-Login erforderlich - starte 'npx wrangler login' ..." -ForegroundColor Yellow
  & npx.cmd wrangler login
  if ($LASTEXITCODE -ne 0) { throw "Cloudflare-Login abgebrochen." }
}
Write-Host "Cloudflare angemeldet." -ForegroundColor Green

# 2. Frischen Komplett-Export aus Google Apps Script ziehen
if (-not $SkipExport) {
  Write-Host "`n[1/5] Exportiere alle aktuellen Zeiten & Drivatar-Spuren von Google Apps Script ..." -ForegroundColor Cyan
  & node "$Here\export_google_to_d1.mjs"
  if ($LASTEXITCODE -ne 0) { throw "Export fehlgeschlagen." }
}
$backup = Get-Content "$Here\migration\backup_google_export.json" -Raw | ConvertFrom-Json

# 3. D1-Datenbank 'omegasim-zeiten' finden oder anlegen + database_id eintragen
Write-Host "`n[2/5] Pruefe Cloudflare D1-Datenbank 'omegasim-zeiten' ..." -ForegroundColor Cyan
$listRaw = & npx.cmd wrangler d1 list --json 2>$null | Out-String
$dbId = $null
try {
  $dbs = $listRaw | ConvertFrom-Json
  $found = $dbs | Where-Object { $_.name -eq 'omegasim-zeiten' } | Select-Object -First 1
  if ($found) { $dbId = $found.uuid }
} catch {}

if (-not $dbId) {
  Write-Host "Lege neue D1-Datenbank 'omegasim-zeiten' (EU) an ..."
  $createOut = & npx.cmd wrangler d1 create omegasim-zeiten --location weur 2>&1 | Out-String
  Write-Host $createOut
  $m = [regex]::Match($createOut, '"database_id"\s*:\s*"([0-9a-fA-F-]+)"')
  if (-not $m.Success) { $m = [regex]::Match($createOut, '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})') }
  if (-not $m.Success) { throw "Konnte database_id nicht auslesen." }
  $dbId = $m.Groups[1].Value
}
Write-Host "Verwende D1 database_id: $dbId" -ForegroundColor Green

$wranglerPath = "$Here\wrangler.jsonc"
$wText = Get-Content $wranglerPath -Raw
$wText = [regex]::Replace($wText, '"database_id"\s*:\s*"[^"]*"', "`"database_id`": `"$dbId`"")
Set-Content -Path $wranglerPath -Value $wText -NoNewline

# 4. Schema + historische Daten einspielen (idempotent)
Write-Host "`n[3/5] Spiele schema.sql & migration_from_google.sql in Cloudflare D1 ein ..." -ForegroundColor Cyan
& npx.cmd wrangler d1 execute omegasim-zeiten --remote --file="$Here\schema.sql" --yes
if ($LASTEXITCODE -ne 0) { throw "schema.sql fehlgeschlagen." }
& npx.cmd wrangler d1 execute omegasim-zeiten --remote --file="$Here\migration\migration_from_google.sql" --yes
if ($LASTEXITCODE -ne 0) { throw "migration_from_google.sql fehlgeschlagen." }

# 5. Worker deployen
Write-Host "`n[4/5] Deploye Cloudflare Worker 'omegasim-zeiten' ..." -ForegroundColor Cyan
$depOut = & npx.cmd wrangler deploy 2>&1 | Out-String
Write-Host $depOut
if ($LASTEXITCODE -ne 0) { throw "wrangler deploy fehlgeschlagen." }
$urlMatch = [regex]::Match($depOut, 'https://omegasim-zeiten\.[A-Za-z0-9-]+\.workers\.dev')
if (-not $urlMatch.Success) { throw "Konnte workers.dev-URL nicht aus Deploy-Ausgabe lesen." }
$cfUrl = $urlMatch.Value
Write-Host "Live Cloudflare-URL: $cfUrl" -ForegroundColor Green

# 6. Live-Verifikation gegen Google-Export (Verlustfreiheit pruefen, inkl. Edge-Propagation-Retry!)
Write-Host "`n[5/5] Pruefe Live-Datenbank gegen Google-Backup ..." -ForegroundColor Cyan
function Get-CfJsonRetry([string]$Uri) {
  for ($i = 0; $i -lt 8; $i++) {
    try {
      return Invoke-RestMethod -Uri $Uri -ErrorAction Stop
    } catch {
      if ($i -eq 7) { throw }
      Start-Sleep -Seconds 3
    }
  }
}
$cap = Get-CfJsonRetry "$cfUrl/?faehig=1"
$dbg = Get-CfJsonRetry "$cfUrl/?debug=1"
Write-Host ("  faehig: backend={0} virtuell={1} vstrecken={2} tagAnonym={3}" -f $cap.backend, $cap.virtuell, $cap.vstrecken, $cap.tagAnonym)
Write-Host ("  zeiten: {0} (Backup: {1})" -f $dbg.zeilen, $backup.counts.zeiten)
Write-Host ("  community_strecken: {0} (Backup: {1})" -f $dbg.community_strecken, $backup.counts.community_strecken)
Write-Host ("  community_zeiten: {0} (Backup: {1})" -f $dbg.community_zeiten, $backup.counts.community_zeiten)
Write-Host ("  strecken_zeiten: {0} (Backup: {1})" -f $dbg.strecken_zeiten, $backup.counts.strecken_zeiten)
Write-Host ("  strecken_virtuell: {0} (Backup: {1})" -f $dbg.strecken_virtuell, $backup.counts.strecken_virtuell)
Write-Host ("  spuren: {0} (Backup: {1})" -f $dbg.spuren, $backup.counts.spuren)

if ($dbg.zeilen -lt $backup.counts.zeiten -or
    $dbg.community_strecken -lt $backup.counts.community_strecken -or
    $dbg.community_zeiten -lt $backup.counts.community_zeiten -or
    $dbg.strecken_zeiten -lt $backup.counts.strecken_zeiten -or
    $dbg.strecken_virtuell -lt $backup.counts.strecken_virtuell -or
    $dbg.spuren -lt $backup.counts.spuren) {
  throw "FEHLER: Live-Zeilenzahl kleiner als Google-Backup! Abbruch vor App-Umstellung."
}
Write-Host "`nVERIFIZIERT: 100 % aller historischen Zeiten & Drivatar-Spuren live auf Cloudflare D1!" -ForegroundColor Green

if ($SwitchApp) {
  Write-Host "`nStelle CH_STANDARD_URL in src/72-challenges.js & tools/challenges_sync.py auf $cfUrl um ..." -ForegroundColor Cyan
  $chJs = "$Repo\src\72-challenges.js"
  $s = Get-Content $chJs -Raw
  $s = [regex]::Replace($s, "const CH_STANDARD_URL\s*=\s*'[^']+';", "const CH_STANDARD_URL = '$cfUrl';")
  Set-Content -Path $chJs -Value $s -NoNewline

  $syncPy = "$Repo\tools\challenges_sync.py"
  $p = Get-Content $syncPy -Raw
  $p = [regex]::Replace($p, "URL = os\.environ\.get\('CH_URL'\) or \([^)]+\)", "URL = os.environ.get('CH_URL') or '$cfUrl'")
  Set-Content -Path $syncPy -Value $p -NoNewline
  Write-Host "Fertig umgestellt! Bitte jetzt 'python tools/build.py' und 'python tools/build.py --check' ausfuehren." -ForegroundColor Green
}
