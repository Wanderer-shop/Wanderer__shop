param(
    [string]$Config = 'wrangler.dev.toml',
    [string]$LocalState,
    [switch]$Remote
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    $configText = Get-Content -Raw -LiteralPath $Config
    if ($configText -notmatch '(?m)^name\s*=\s*"wanderer-api-dev"\s*$' -or
        $configText -notmatch '(?m)^database_name\s*=\s*"wanderer-shop-db-dev"\s*$' -or
        ([regex]::Matches($configText, '(?m)^\[\[d1_databases\]\]').Count -ne 1)) {
        throw 'This script requires the isolated TEST Worker and D1 config'
    }
    if ($Remote) {
        $databases = wrangler.cmd d1 list --json --config $Config
        if ($LASTEXITCODE -ne 0) { throw 'Could not list D1 databases' }
        $dbList = ($databases -join "`n") | ConvertFrom-Json
        $testDb = @($dbList | Where-Object name -eq 'wanderer-shop-db-dev')
        $prodDb = @($dbList | Where-Object name -eq 'wanderer-shop-db')
        $idMatch = [regex]::Match($configText, '(?m)^database_id\s*=\s*"([0-9a-f-]+)"\s*$')
        if ($testDb.Count -ne 1 -or $prodDb.Count -ne 1 -or $testDb[0].uuid -eq $prodDb[0].uuid -or
            $idMatch.Groups[1].Value -ne $testDb[0].uuid) {
            throw 'The config UUID must match wanderer-shop-db-dev in the authenticated account'
        }
        $target = @('--remote')
    } else {
        if (-not $LocalState) { $LocalState = Join-Path $root '.wrangler/dev-isolated' }
        $target = @('--local', '--persist-to', $LocalState)
    }
    foreach ($file in @(
        'test-env/schema.sql',
        'migration_v417_review_images.sql',
        'migration_v421_private_costs.sql',
        'migration_v429_analytics.sql',
        'migration_v457_members.sql',
        'migration_v458_chat.sql',
        'migration_v459_chat_ui.sql',
        'test-env/seed.sql',
        'migration_v460_order_sheet_outbox.sql'
    )) {
        if ($file -eq 'migration_v459_chat_ui.sql') {
            $schema = wrangler.cmd d1 execute wanderer-shop-db-dev --config $Config @target --json --command "SELECT COUNT(*) AS present FROM pragma_table_info('chat_messages') WHERE name='request_id';"
            if ($LASTEXITCODE -ne 0) { throw 'Could not check the chat migration' }
            $check = ($schema -join "`n") | ConvertFrom-Json
            if ($check.results.present -eq 1) { continue }
        }
        wrangler.cmd d1 execute wanderer-shop-db-dev --config $Config @target --file $file
        if ($LASTEXITCODE -ne 0) { throw "Failed to apply $file" }
    }
} finally {
    Pop-Location
}
