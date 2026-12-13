param(
    [string]$Config = 'wrangler.dev.remote.toml',
    [SecureString]$Password
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    $configText = Get-Content -Raw -LiteralPath $Config
    $configName = [regex]::Match($configText, '(?m)^name\s*=\s*"([^"]+)"').Groups[1].Value
    $databaseName = [regex]::Match($configText, '(?m)^database_name\s*=\s*"([^"]+)"').Groups[1].Value
    $databaseId = [regex]::Match($configText, '(?m)^database_id\s*=\s*"([0-9a-f-]{36})"').Groups[1].Value
    if ($configName -ne 'wanderer-api-dev' -or $databaseName -ne 'wanderer-shop-db-dev' -or
        ([regex]::Matches($configText, '(?m)^\[\[d1_databases\]\]').Count -ne 1) -or !$databaseId) {
        throw 'Expected the isolated TEST Worker and D1 config'
    }
    $raw = wrangler.cmd d1 list --json --config $Config
    if ($LASTEXITCODE -ne 0) { throw 'Could not verify the TEST database' }
    $databases = ($raw -join "`n") | ConvertFrom-Json
    $test = @($databases | Where-Object name -eq 'wanderer-shop-db-dev')
    $live = @($databases | Where-Object name -eq 'wanderer-shop-db')
    if ($test.Count -ne 1 -or $live.Count -ne 1 -or $test[0].uuid -ne $databaseId -or $live[0].uuid -eq $databaseId) {
        throw 'The configured UUID does not identify the isolated TEST database'
    }
    $raw = wrangler.cmd d1 execute wanderer-shop-db-dev --config $Config --remote --json --command "SELECT email,role FROM users WHERE id='fixture-admin';"
    if ($LASTEXITCODE -ne 0) { throw 'Could not verify the TEST administrator' }
    $result = ($raw -join "`n") | ConvertFrom-Json
    $accounts = @($result.results)
    if ($accounts.Count -ne 1 -or $accounts[0].role -ne 'admin' -or $accounts[0].email -ne 's6741050006@kktech.ac.th') {
        throw 'The migrated TEST administrator account could not be verified'
    }

    if ($null -eq $Password) {
        $Password = Read-Host 'New TEST admin password' -AsSecureString
        $confirmation = Read-Host 'Confirm TEST admin password' -AsSecureString
        $first = [Net.NetworkCredential]::new('', $Password).Password
        $second = [Net.NetworkCredential]::new('', $confirmation).Password
        try {
            if ($first -cne $second) { throw 'Passwords do not match' }
        } finally {
            Remove-Variable first,second -ErrorAction SilentlyContinue
            $confirmation.Dispose()
        }
    }
    if ($Password.Length -lt 12 -or $Password.Length -gt 128) { throw 'Use 12 to 128 characters' }
    $salt = [Guid]::NewGuid().ToString()
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Password)
    try {
        $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        $kdf = [Security.Cryptography.Rfc2898DeriveBytes]::new(
            $plain, [Text.Encoding]::UTF8.GetBytes($salt), 100000, [Security.Cryptography.HashAlgorithmName]::SHA256
        )
        try { $hash = [BitConverter]::ToString($kdf.GetBytes(32)).Replace('-', '').ToLowerInvariant() }
        finally { $kdf.Dispose() }
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
        Remove-Variable plain -ErrorAction SilentlyContinue
    }
    # D1 receives only the derived hash and salt. No password is written to disk.
    $file = Join-Path $env:TEMP ('wanderer-test-admin-'+[Guid]::NewGuid()+'.sql')
    try {
        @"
UPDATE users SET password_hash='$hash',salt='$salt' WHERE id='fixture-admin' AND role='admin' AND email='s6741050006@kktech.ac.th';
DELETE FROM sessions WHERE user_id='fixture-admin' AND EXISTS(SELECT 1 FROM users WHERE id='fixture-admin' AND role='admin' AND email='s6741050006@kktech.ac.th' AND password_hash='$hash');
"@ | Set-Content -LiteralPath $file -Encoding ASCII
        wrangler.cmd d1 execute wanderer-shop-db-dev --config $Config --remote --file $file | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'TEST password update failed' }
        Write-Output 'TEST admin password updated. Existing TEST sessions were revoked.'
    } finally {
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
    }
} finally {
    Pop-Location
}
