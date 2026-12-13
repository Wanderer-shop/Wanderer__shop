param()
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$config = Join-Path $PSScriptRoot 'wrangler.dev.remote.toml'
if (-not (Test-Path -LiteralPath $config)) { throw 'Missing wrangler.dev.remote.toml. Keep the existing isolated TEST config.' }
$t = Get-Content -LiteralPath $config -Raw
if ($t -notmatch '(?m)^name\s*=\s*"wanderer-api-dev"\s*$' -or $t -notmatch '(?m)^database_name\s*=\s*"wanderer-shop-db-dev"\s*$' -or $t -notmatch '(?m)^DISABLE_EXTERNAL_INTEGRATIONS\s*=\s*"true"\s*$' -or ([regex]::Matches($t,'(?m)^\[\[d1_databases\]\]\s*$').Count -ne 1) -or $t -match '(?m)^\s*(SHEETS_WEBAPP_URL|PROFIT_SHEETS_WEBAPP_URL|SYNC_SHARED_SECRET)\s*=' -or $t -match '(?m)^\s*\[env\.' -or $t -match 'wanderer-central-test|wanderer\.wanderer-shop\.workers\.dev|AKfycbwBAlaboFqTY0vk0eDkeBgMoG6ELF5X8Fsl62WZnRCZ9pOAaeGdYTjp5GDVc7iVPe6F|AKfycbwdOQuh2FWyfT24o4WBuC_PeZi4iu06IjlPn8JlOMtsfwOQldGA5Da7H5ObsOMPO8n5gg') { throw 'Refusing to deploy: config is not an isolated TEST Worker and D1.' }
$uuid = [regex]::Match($t,'(?m)^database_id\s*=\s*"([0-9a-fA-F-]{36})"\s*$').Groups[1].Value
if (-not $uuid -or $uuid -eq '00000000-0000-0000-0000-000000000000' -or $uuid -eq '61eb10d8-6a2a-41c1-85e2-c4a805394746') { throw 'TEST UUID must not be empty, a placeholder, or the known production ID.' }
$rows = wrangler.cmd d1 list --json --config $config
if ($LASTEXITCODE -ne 0) { throw 'Could not verify D1 account and database.' }
$dbs = ($rows -join "`n") | ConvertFrom-Json
$test = @($dbs | Where-Object name -eq 'wanderer-shop-db-dev')
if ($test.Count -ne 1 -or $test[0].uuid -ne $uuid) { throw 'TEST D1 UUID mismatch. Stop and inspect Cloudflare dashboard.' }
foreach ($f in @('worker.mjs','members.mjs','chat.mjs')) {
  node --check $f
  if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $f" }
}
node .\tests\local-regression.mjs
if ($LASTEXITCODE -ne 0) { throw 'Local regression failed. Nothing deployed.' }
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\test-env\Build-TestSite.ps1
if ($LASTEXITCODE -ne 0) { throw 'TEST site build failed. Nothing deployed.' }
$site = Get-Content -LiteralPath .\site-dev-pages\index.html -Raw
if ($site -notmatch "const CENTRAL_API_URL\s*=\s*'https://wanderer-api-dev\.wanderer-shop\.workers\.dev';" -or $site -notmatch 'v4\.62 TEST' -or $site -match 'const CENTRAL_API_URL\s*=\s*''https://wanderer-central-test') { throw 'TEST frontend API/version verification failed.' }
Write-Host "Target Worker: wanderer-api-dev; D1: wanderer-shop-db-dev; Pages: wanderer-shop-test (production branch of TEST only)."
$confirm = Read-Host 'Type TEST to deploy these two TEST projects only'
if ($confirm -cne 'TEST') { throw 'Cancelled; nothing deployed.' }
wrangler.cmd deploy --config $config
if ($LASTEXITCODE -ne 0) { throw 'TEST Worker deploy failed. Pages not deployed.' }
$health = Invoke-RestMethod 'https://wanderer-api-dev.wanderer-shop.workers.dev/health'
if (-not $health.ok -or $health.channel -ne 'TEST' -or $health.version -ne 'v4.63') { throw 'Unexpected TEST health response. Pages not deployed.' }
wrangler.cmd pages deploy .\site-dev-pages --project-name wanderer-shop-test --branch production --commit-dirty=true
if ($LASTEXITCODE -ne 0) { throw 'TEST Pages deploy failed. Check logs; Worker may already have updated.' }
Write-Host 'TEST deployed: https://wanderer-shop-test.pages.dev/'
