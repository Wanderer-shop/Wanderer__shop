param([switch]$Local)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$output = Join-Path $root $(if ($Local) { 'site-dev-local' } else { 'site-dev-pages' })
$api = if ($Local) { 'http://127.0.0.1:8787' } else { 'https://wanderer-api-dev.wanderer-shop.workers.dev' }
$html = [IO.File]::ReadAllText((Join-Path $root 'index.html'))
$apiAssignment = "const CENTRAL_API_URL\s*=\s*'[^']+';"
if ([regex]::Matches($html, $apiAssignment).Count -ne 1 -or -not $html.Contains('<head>')) {
    throw 'Could not locate the API configuration in index.html'
}
$html = $html -replace $apiAssignment, "const CENTRAL_API_URL = '$api';"
if (-not $html.Contains('v4.64 Live')) { throw 'Expected v4.64 Live source HTML' }
$html = $html.Replace('v4.64 Live', 'v4.64 TEST')
$html = $html -replace 'https://(?:lineoa-001\.s6741050006\.workers\.dev|script\.google\.com|docs\.google\.com/spreadsheets)[^\s"''<>]*', ''
$html = $html -replace '(?<=["''])wanderer_', 'wanderer_test_'
$html = $html -replace "const ADMIN_USERNAME_EMAIL\s*=\s*'[^']+';", "const ADMIN_USERNAME_EMAIL = 's6741050006@kktech.ac.th';"
$html = $html -replace '(id="adminUsernameInput"[^>]*\bvalue=")[^"]*"', '$1s6741050006@kktech.ac.th"'
$html = $html -replace 'autoSchedule:\s*true', 'autoSchedule: false'
$html = $html -replace "lineId:\s*'[^']*'", "lineId: ''"
$html = $html -replace 'lineEnabled:\s*true', 'lineEnabled: false'
$html = $html -replace "((?:promptpay|kbank|wallet)(?:Num|QrUrl)):\s*'[^']*'", '$1: '''''
$html = $html -replace "((?:promptpay|kbank|wallet)Name):\s*'[^']*'", '$1: ''TEST'''
# Only the test Worker can receive Fetch/XHR from the generated site, including its integration forms.
$policy = '<meta http-equiv="Content-Security-Policy" content="connect-src ' + $api + '">'
$html = $html.Replace('<head>', "<head>`n    $policy")
New-Item -ItemType Directory -Force -Path $output | Out-Null
[IO.File]::WriteAllText((Join-Path $output 'index.html'), $html, [Text.UTF8Encoding]::new($false))
Write-Output (Join-Path $output 'index.html')
