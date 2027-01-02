param([string]$ElectronDist, [switch]$SkipInstall)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
function Invoke-Checked([string]$Program, [string[]]$Params) {
    & $Program @Params
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
if (!$IsWindows -and $PSVersionTable.PSEdition -eq 'Core') { throw 'Windows required' }
$version=(Get-Content desktop/package.json -Raw | ConvertFrom-Json).version
$dest="out/Mytabs-lazer-$version-win-x64"
if (Test-Path $dest) { throw "Move the previous $dest before packaging." }
if (!$ElectronDist) {
    Invoke-Checked npm.cmd @('install','--prefix','.cache/runtime','--no-save','--no-audit','--no-fund','electron@45.2.3')
    $ElectronDist='.cache/runtime/node_modules/electron/dist'
    if (!(Test-Path "$ElectronDist/electron.exe")) {
        Invoke-Checked node @('.cache/runtime/node_modules/electron/install.js')
    }
}
if ((Get-Content "$ElectronDist/version" -Raw).Trim() -ne '45.2.3') {throw 'Unexpected Electron version'}
if (!(Test-Path "$ElectronDist/electron.exe") -or (Test-Path "$ElectronDist/resources/app")) {throw 'Use a clean Electron distribution'}
# Fail early if Chromium cannot even initialize outside the application.
Invoke-Checked node @('tests/runtime.mjs',"$ElectronDist/electron.exe")
Push-Location frontend
try {
    if (!$SkipInstall) { Invoke-Checked deno @('install','--frozen') }
    Invoke-Checked node @('node_modules/vite/bin/vite.js','build','--config','build.mjs')
} finally { Pop-Location }
& "$PSScriptRoot/build-livegp.ps1" -SkipInstall:$SkipInstall
Invoke-Checked node @('--check','desktop/main.js')
Invoke-Checked node @('--check','desktop/preload.js')
Invoke-Checked node @('tests/library.mjs')
Invoke-Checked node @('tests/updater.mjs')
Invoke-Checked node @('tests/themes.mjs')
Invoke-Checked node @('tests/archive.mjs')
Invoke-Checked node @('tests/chord.mjs')
Invoke-Checked node @('tests/cursor.mjs')
Invoke-Checked node @('tests/song.mjs')
Invoke-Checked node @('tests/tab-rests.mjs')
Invoke-Checked node @('tests/tuner.mjs')
Invoke-Checked node @('tests/livegp.mjs')
Push-Location livegp
try { Invoke-Checked node @('--test','tests/preview.mjs','tests/performance.mjs','tests/navigation.mjs','tests/duration.mjs') } finally { Pop-Location }
Invoke-Checked node @('tests/synth.mjs')
Invoke-Checked node @('tests/smoke.mjs')
New-Item -ItemType Directory -Path $dest -Force | Out-Null
Copy-Item "$ElectronDist/*" -Destination $dest -Recurse
Rename-Item -LiteralPath "$dest/electron.exe" -NewName 'Mytabs-lazer.exe'
New-Item -ItemType Directory -Path "$dest/resources/backend" -Force | Out-Null
New-Item -ItemType Directory -Path "$dest/resources/app" -Force | Out-Null
Copy-Item frontend/public/favicon.ico "$dest/resources/app/Mytabs.ico"
Copy-Item desktop/main.js,desktop/library.js,desktop/preload.js,desktop/updater.js,desktop/package.json -Destination "$dest/resources/app"
$server="$dest/resources/backend/mytabs-server.exe"
Invoke-Checked deno @('compile','--frozen','-A','--include','deno.jsonc','--include','dist','--include','extra','--include','backend','--output',$server,'backend/main.ts')
Invoke-Checked node @('tests/smoke.mjs',$server)
Invoke-Checked node @('tests/desktop.mjs',"$dest/Mytabs-lazer.exe")
Copy-Item LICENSE "$dest/LICENSE-MyTabs"
Copy-Item THIRD_PARTY_NOTICES.md,licenses,README.md -Destination $dest -Recurse
Invoke-Checked tar.exe @('-a','-c','-f',"$dest.zip",'-C','out',(Split-Path $dest -Leaf))
$probe=Join-Path 'out' ('extract-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $probe | Out-Null
Invoke-Checked tar.exe @('-xf',"$dest.zip",'-C',$probe)
$unpacked=Join-Path $probe (Split-Path $dest -Leaf)
Invoke-Checked node @('tests/desktop.mjs',"$unpacked/Mytabs-lazer.exe")
$hash=(Get-FileHash "$dest.zip" -Algorithm SHA256).Hash.ToLower()
"$hash  $(Split-Path $dest -Leaf).zip" | Set-Content "$dest.zip.sha256" -Encoding ascii
