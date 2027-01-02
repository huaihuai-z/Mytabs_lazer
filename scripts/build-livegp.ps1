param([switch]$SkipInstall)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$live=Join-Path $root 'livegp'
$destination=Join-Path $root 'dist/livegp'
# Windows PowerShell 5.1 may read a BOM-less script in the system ANSI codepage.
$resourceDir = -join ([char[]]@(0x7528,0x6237,0x8d44,0x6599))
$fontDir=Join-Path $live (Join-Path $resourceDir 'SoundFonts')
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
  if(!(Test-Path 'dist/SoundFonts/sonivox.sf2')){throw 'LiveGP soundfont missing from build (playback cannot start)'}
  Copy-Item -LiteralPath (Join-Path $root 'licenses/SONiVOX.txt') -Destination 'dist/licenses/SONiVOX.txt' -Force
  [IO.File]::WriteAllText((Join-Path $live 'dist/mytabs-ready.json'),'{"engine":"LiveGP","version":"1.1.0","commit":"b3a2fac5299b297abb6f2f782307c63fc1ae1106"}',[Text.UTF8Encoding]::new($false))
  New-Item -ItemType Directory -Force $destination | Out-Null
  Copy-Item -Path (Join-Path $live 'dist/*') -Destination $destination -Recurse -Force
} finally { Pop-Location }
Write-Host "Full LiveGP bundle: $destination"
