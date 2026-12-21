# Run in Windows PowerShell or PowerShell 7. Ctrl+C stops both child processes.
[CmdletBinding()]
param([switch]$Rebuild, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    if (!(Get-Command node.exe -ErrorAction SilentlyContinue) -or !(Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        throw 'Install Node.js 24 with npm first.'
    }
    node.exe -e "if (Number(process.versions.node.split('.')[0]) < 24) process.exit(1)"
    if ($LASTEXITCODE) { throw 'Use Node.js 24 with npm.' }
    $env:NEXT_TELEMETRY_DISABLED = '1'
    node.exe scripts/local.mjs --probe
    if ($LASTEXITCODE -eq 2) {
        $global:LASTEXITCODE = 0
        if (!$NoBrowser) { Start-Process 'http://127.0.0.1:3300' }
        return
    }
    if ($LASTEXITCODE) { throw 'Ports 3300 and 3301 must be available.' }
    if (!(Test-Path -LiteralPath 'node_modules/next/dist/bin/next') -or !(Test-Path -LiteralPath 'node_modules/prisma/build/index.js')) {
        npm.cmd ci --ignore-scripts
        if ($LASTEXITCODE) { throw 'Dependency installation failed.' }
        $Rebuild = $true
    }
    if (!(Test-Path -LiteralPath 'packages/backend/.env')) { $Rebuild = $true }
    if ($Rebuild -or !(Test-Path 'packages/frontend/.next/BUILD_ID') -or !(Test-Path 'packages/backend/dist/main.js') -or !(Test-Path 'packages/shared/dist/fixtures.js') -or !(Test-Path 'node_modules/.prisma/client/index.js')) {
        npm.cmd run setup
        if ($LASTEXITCODE) { throw 'Database setup failed.' }
        npm.cmd run build
        if ($LASTEXITCODE) { throw 'Production build failed.' }
    } else {
        node.exe scripts/setup.mjs --migrate-only
        if ($LASTEXITCODE) { throw 'Database migration failed.' }
    }
    if ($NoBrowser) { node.exe scripts/local.mjs } else { node.exe scripts/local.mjs --open }
    if ($LASTEXITCODE) { throw 'Chatverse stopped unexpectedly.' }
} finally { Pop-Location }
