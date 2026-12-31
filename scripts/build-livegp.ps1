param([switch]$SkipInstall)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$live=Join-Path $root 'livegp'
$destination=Join-Path $root 'dist/livegp'
$fontDir=Join-Path $live '用户资料/SoundFonts'
New-Item -ItemType Directory -Force $fontDir | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'frontend/public/soundfont/sonivox.sf2') -Destination (Join-Path $fontDir 'sonivox.sf2') -Force
Push-Location $live
try {
  if(!$SkipInstall){
    & npm.cmd ci --no-audit --no-fund
    if($LASTEXITCODE -ne 0){throw 'LiveGP dependency installation failed'}
  }
  & npm.cmd run build
  if($LASTEXITCODE -ne 0){throw 'LiveGP build failed'}
  if(!(Test-Path 'dist/index.html') -or !(Test-Path 'dist/engine/alphaTab.js')){throw 'Incomplete LiveGP build'}
  Copy-Item -LiteralPath (Join-Path $root 'licenses/SONiVOX.txt') -Destination 'dist/licenses/SONiVOX.txt' -Force
  [IO.File]::WriteAllText((Join-Path $live 'dist/mytabs-ready.json'),'{"engine":"LiveGP","version":"1.1.0","commit":"db47d4135a3580c72a905a7f9f3cb0f68eae38bd"}',[Text.UTF8Encoding]::new($false))
  New-Item -ItemType Directory -Force $destination | Out-Null
  Copy-Item -Path (Join-Path $live 'dist/*') -Destination $destination -Recurse -Force
} finally { Pop-Location }
Write-Host "Full LiveGP bundle: $destination"
