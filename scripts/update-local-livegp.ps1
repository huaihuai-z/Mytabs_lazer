param([switch]$SkipInstall,[string]$AppDirectory)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if(!$AppDirectory){$AppDirectory=Join-Path (Split-Path $root -Parent) 'outputs/Mytabs-lazer'}
$app=(Resolve-Path $AppDirectory).Path
$server=Join-Path $app 'resources/backend/mytabs-server.exe'
if(!(Test-Path $server)){throw 'Existing desktop installation was not found'}
if(Get-Process Mytabs-lazer,mytabs-server -ErrorAction SilentlyContinue){throw 'Close Mytabs before updating'}
Push-Location $root
try {
  Push-Location frontend
  try {
    & node node_modules/vite/bin/vite.js build --config build.mjs
    if($LASTEXITCODE -ne 0){throw 'Mytabs frontend build failed'}
  } finally {Pop-Location}
  & "$PSScriptRoot/build-livegp.ps1" -SkipInstall:$SkipInstall
  $new=Join-Path $root 'out/mytabs-full-livegp.exe'
  & deno compile --cached-only --frozen -A --include deno.jsonc --include dist --include extra --include backend --output $new backend/main.ts
  if($LASTEXITCODE -ne 0){throw 'Backend compile failed'}
  & node tests/smoke.mjs $new
  if($LASTEXITCODE -ne 0){throw 'Backend smoke test failed'}
  $backup=$server+'.before-full-livegp'
  if(!(Test-Path $backup)){Copy-Item -LiteralPath $server -Destination $backup}
  Copy-Item -LiteralPath $new -Destination $server -Force
  Copy-Item README.md,THIRD_PARTY_NOTICES.md -Destination $app -Force
  Copy-Item licenses/LiveGP.txt -Destination (Join-Path $app 'licenses/LiveGP.txt') -Force
  if((Get-FileHash $new).Hash -ne (Get-FileHash $server).Hash){throw 'Installed backend hash mismatch'}
  Write-Host "Updated $app/Mytabs-lazer.exe"
} finally {Pop-Location}
