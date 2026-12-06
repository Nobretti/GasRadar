<#
.SYNOPSIS
  Copies the data in the local GasRadar database (docker compose "db") into another database,
  e.g. Railway's PostGIS. Replaces the target's station/price/EV data; the schema stays.

.EXAMPLE
  # Railway > PostGIS service > Variables (or Connect) > DATABASE_PUBLIC_URL
  .\server\scripts\copy-db-to-railway.ps1 -TargetUrl "postgresql://postgres:...@xxx.proxy.rlwy.net:12345/railway"

.NOTES
  - Needs Docker with the local db container running (npm run db:up). pg_dump/psql run inside it,
    so nothing has to be installed on Windows.
  - Use the PUBLIC url (...proxy.rlwy.net); the private *.railway.internal one only works inside Railway.
  - Missing migrations are applied to the target first, so the API doesn't need to have deployed yet.
  - Everything is imported in one transaction: on any error the target is left unchanged.
#>
param(
  [Parameter(Mandatory = $true)][string]$TargetUrl,
  [string]$Container = '',
  [string]$LocalUser = 'gasradar',
  [string]$LocalDb = 'gasradar',
  # Also write the dump here (handy as a backup or to import by hand).
  [string]$OutFile = ''
)
$ErrorActionPreference = 'Stop'

# Tables with fetched data. Not schema_migrations (target has its own) nor spatial_ref_sys (PostGIS-owned).
$tables = 'fuel_types', 'stations', 'prices', 'price_history', 'osm_stations', 'ingest_runs',
          'ev_stations', 'ev_connectors', 'ev_status'

function Invoke-Native([string]$what) {
  if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" }
}

if (-not $Container) {
  $Container = docker ps --format '{{.Names}}' | Where-Object { $_ -match '^gasradar-db' } | Select-Object -First 1
  if (-not $Container) { throw 'Local GasRadar db container not running. Start it with: npm run db:up' }
}
if ($TargetUrl -match '\.railway\.internal') {
  throw 'That is Railway''s private URL. Use DATABASE_PUBLIC_URL (...proxy.rlwy.net) from the PostGIS service.'
}
Write-Host "Source: local container '$Container'"

# 1. Target reachable + PostGIS available.
$check = docker exec $Container psql $TargetUrl -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_available_extensions WHERE name = 'postgis'"
Invoke-Native 'Connecting to the target database'
if ($check.Trim() -ne '1') { throw 'The target has no PostGIS. On Railway use a PostGIS template, not plain Postgres.' }

# 2. Bring the target schema up to date (same SQL files and bookkeeping as src/db/migrate.ts).
docker exec $Container psql $TargetUrl -q -v ON_ERROR_STOP=1 -c 'SET client_min_messages = warning' -c "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
Invoke-Native 'Creating schema_migrations'
$applied = docker exec $Container psql $TargetUrl -At -v ON_ERROR_STOP=1 -c 'SELECT name FROM schema_migrations'
Invoke-Native 'Reading target migrations'
$migrationsDir = Join-Path $PSScriptRoot '..\src\db\migrations'
foreach ($file in Get-ChildItem $migrationsDir -Filter *.sql | Sort-Object Name) {
  if ($applied -contains $file.Name) { continue }
  Write-Host "Applying migration $($file.Name) to the target"
  docker cp $file.FullName "${Container}:/tmp/$($file.Name)" | Out-Null
  docker exec $Container psql $TargetUrl -q -v ON_ERROR_STOP=1 --single-transaction `
    -f "/tmp/$($file.Name)" -c "INSERT INTO schema_migrations (name) VALUES ('$($file.Name)')"
  Invoke-Native "Migration $($file.Name)"
}

# 3. Dump the local data (COPY format, UTF-8, no owners/grants).
$tableArgs = $tables | ForEach-Object { "--table=public.$_" }
Write-Host 'Dumping local data...'
docker exec $Container pg_dump -U $LocalUser -d $LocalDb --data-only --no-owner --no-privileges --encoding=UTF8 `
  @tableArgs --file=/tmp/gasradar-data.sql
Invoke-Native 'pg_dump'

# 4. Import into the target in ONE transaction: empty the tables, keep the price-history trigger
#    from duplicating the copied history, load, re-enable.
$truncate = 'TRUNCATE ' + (($tables | ForEach-Object { "public.$_" }) -join ', ') + ' RESTART IDENTITY CASCADE'
Write-Host 'Importing into the target (single transaction)...'
# (-o /dev/null hides the setval/set_config result rows; errors still print.)
docker exec $Container psql $TargetUrl -q -o /dev/null -v ON_ERROR_STOP=1 --single-transaction `
  -c $truncate `
  -c 'ALTER TABLE public.prices DISABLE TRIGGER USER' `
  -f /tmp/gasradar-data.sql `
  -c 'ALTER TABLE public.prices ENABLE TRIGGER USER'
Invoke-Native 'Import'

if ($OutFile) {
  docker cp "${Container}:/tmp/gasradar-data.sql" $OutFile | Out-Null
  Write-Host "Dump saved to $OutFile"
}
docker exec $Container rm -f /tmp/gasradar-data.sql | Out-Null

# 5. Show what the target now holds.
Write-Host "`nTarget row counts:"
$counts = ($tables | ForEach-Object { "SELECT '$_' AS table, count(*) AS rows FROM $_" }) -join ' UNION ALL '
docker exec $Container psql $TargetUrl -v ON_ERROR_STOP=1 -c $counts
Invoke-Native 'Counting rows'
Write-Host 'Done.'
