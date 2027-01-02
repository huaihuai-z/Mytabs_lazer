param([Parameter(Mandatory=$true)][string]$Setup,[Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference='Stop'
$setupPath=(Resolve-Path -LiteralPath $Setup).Path
$base=(New-Item -ItemType Directory -Path $Root).FullName
$target=Join-Path $base 'Mytabs Lazer'
$profile=Join-Path $base 'simulated-profile'
New-Item -ItemType Directory -Path $profile | Out-Null
Set-Content -LiteralPath (Join-Path $profile 'library-sentinel') -Value 'personal-library'
function Verify([string]$directory,[int]$expected) {
    $process=Start-Process -FilePath $setupPath -ArgumentList @('--verify', ('"'+$directory+'"')) -Wait -PassThru -WindowStyle Hidden
    if($process.ExitCode -ne $expected){throw "Unexpected installer result: $($process.ExitCode), expected $expected"}
}
Verify $target 0
$marker=Join-Path $target '.lazer-package'
$newDigest=(Get-Content -LiteralPath $marker -Raw).Trim()
Set-Content -LiteralPath $marker -Value ('0'*64) -NoNewline
Set-Content -LiteralPath (Join-Path $target 'old-program-sentinel') -Value 'old'
Verify $target 0
if((Get-Content -LiteralPath $marker -Raw).Trim() -ne $newDigest){throw 'New marker missing'}
$previous=@(Get-ChildItem -LiteralPath $base -Directory -Filter 'Mytabs Lazer.previous-*')
if($previous.Count -ne 1 -or !(Test-Path -LiteralPath (Join-Path $previous[0].FullName 'old-program-sentinel'))){throw 'Rollback copy missing'}
if((Get-Content -LiteralPath (Join-Path $profile 'library-sentinel')) -ne 'personal-library'){throw 'Profile modified'}
Verify $target 0
if(@(Get-ChildItem -LiteralPath $base -Directory -Filter 'Mytabs Lazer.previous-*').Count -ne 1){throw 'Same-version install created a backup unnecessarily'}
$unmanaged=Join-Path $base 'unmanaged'
New-Item -ItemType Directory -Path $unmanaged | Out-Null
Set-Content -LiteralPath (Join-Path $unmanaged 'personal.txt') -Value 'keep me'
Verify $unmanaged 1
if((Get-Content -LiteralPath (Join-Path $unmanaged 'personal.txt')) -ne 'keep me'){throw 'Unmanaged file modified'}
Write-Host 'PASS: first install, verified in-place upgrade, rollback directory, untouched library, idempotence and unrelated-folder refusal'
