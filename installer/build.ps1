param(
    [Parameter(Mandatory=$true)][string]$AppDirectory,
    [Parameter(Mandatory=$true)][string]$OutputDirectory
)
$ErrorActionPreference='Stop'
$app=(Resolve-Path -LiteralPath $AppDirectory).Path
$source=Join-Path $PSScriptRoot 'Lazer.cs'
$packer=Join-Path $PSScriptRoot 'payload.py'
$icon=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../frontend/public/favicon.ico')).Path
$logo=Join-Path $PSScriptRoot "../frontend/public/icon.png"
$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$dest=(New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$exe=Join-Path $dest 'Mytabs Lazer.exe'
if(Test-Path -LiteralPath $exe){throw 'Choose a new output directory to avoid replacing an existing installer.'}
$stage=Join-Path $env:TEMP ('lazer-build-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
Push-Location $stage
try {
    & python $packer $app
    if($LASTEXITCODE){throw 'Could not create application payload'}
    & $compiler /nologo /platform:x64 /target:winexe /optimize+ /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/win32icon:$icon" "/resource:$icon,icon" "/resource:$logo,logo" /resource:digest.txt,digest /resource:lazer.zip,payload "/out:$exe" $source
    if($LASTEXITCODE){throw 'Could not compile installer'}
    Get-FileHash -LiteralPath $exe
} finally {
    Pop-Location
    foreach($name in @('lazer.zip','digest.txt')){
        $p=Join-Path $stage $name
        if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p}
    }
    [System.IO.Directory]::Delete($stage,$false)
}
