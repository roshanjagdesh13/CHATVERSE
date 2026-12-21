$ErrorActionPreference = 'Stop'
# Windows PowerShell 5.1 requires the enum assembly to be loaded explicitly.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$entries = @('START_CHATVERSE.cmd','START_CHATVERSE.ps1','Dockerfile','Caddyfile','railway.json','scripts/railway.Caddyfile','.dockerignore','compose.yaml','package.json','package-lock.json','.gitignore','.github/workflows/ci.yml','packages/backend/.env.example','packages/frontend/next.config.js','packages/frontend/tailwind.config.ts','packages/frontend/postcss.config.js')
$entries += @('README.md','REQUIREMENTS_MATRIX.md','CHANGELOG.md','CONTRIBUTING.md','SECURITY.md','lint.config.mjs','packages/frontend/.env.example','start.sh')
$entries += Get-ChildItem -LiteralPath (Join-Path $root 'docs') -File -Filter '*.md' | ForEach-Object { 'docs/' + $_.Name }
foreach ($project in 'frontend','backend','shared') {
  $entries += "packages/$project/package.json","packages/$project/tsconfig.json"
}
foreach ($folder in 'packages/frontend/src','packages/backend/src','packages/shared/src','packages/backend/prisma','scripts','tests') {
  $entries += Get-ChildItem -LiteralPath (Join-Path $root $folder) -Recurse -File | Where-Object { $_.Extension -in @('.ts','.tsx','.css','.svg','.sql','.toml','.prisma','.mjs','.ps1') } | ForEach-Object { $_.FullName.Substring($root.Length+1).Replace('\','/') }
}
$dest = Join-Path $root ('Chatverse-source-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.zip')
$zip = [System.IO.Compression.ZipFile]::Open($dest,[System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($entry in ($entries | Sort-Object -Unique)) {
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $root $entry),$entry)
  }
} finally { $zip.Dispose() }
$zip = [System.IO.Compression.ZipFile]::OpenRead($dest)
try {
  foreach ($item in $zip.Entries) {
    if ($item.FullName -match '(\.db|\.env$|\.env\.local|node_modules|\.next/)') { throw 'Unexpected runtime data' }
    $stream=$item.Open()
    try {
      $source = Join-Path $root $item.FullName
      if ((Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash) {
        throw "Archive differs from source $($item.FullName)"
      }
    } finally { $stream.Dispose() }
  }
  Write-Output "$($zip.Entries.Count) files validated"
} finally { $zip.Dispose() }
Get-FileHash -LiteralPath $dest | Format-List
