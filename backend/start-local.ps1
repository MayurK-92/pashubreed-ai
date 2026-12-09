param(
    [string]$Python = "python",
    [string]$PostgresBin = "C:/Program Files/PostgreSQL/18/bin"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$private = Join-Path $PSScriptRoot "private"
$config = Join-Path $private "postgres-url.txt"
$cluster = Join-Path $private "postgres-data"
$pgCtl = Join-Path $PostgresBin "pg_ctl.exe"

if (!(Test-Path -LiteralPath $config) -or !(Test-Path -LiteralPath (Join-Path $cluster "PG_VERSION"))) {
    throw "The local PostgreSQL cluster has not been provisioned."
}

& $pgCtl -D $cluster status | Out-Null
if ($LASTEXITCODE -ne 0) {
    & $pgCtl -D $cluster -l (Join-Path $private "postgres.log") -w start
    if ($LASTEXITCODE -ne 0) { throw "Could not start local PostgreSQL." }
}

$previousUrl = $env:DATABASE_URL
Push-Location $root
try {
    $env:DATABASE_URL = (Get-Content -LiteralPath $config -Raw).Trim()
    & $Python -m uvicorn app.main:app --app-dir backend --port 7860 --no-access-log --reload --reload-dir backend/app
    if ($LASTEXITCODE -ne 0) { throw "The application server exited with an error." }
} finally {
    $env:DATABASE_URL = $previousUrl
    Pop-Location
}
