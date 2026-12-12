$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $version = (Get-Content -Raw -LiteralPath nsh.json | ConvertFrom-Json).version
    $prefix = "nstats-$version-windows-x64"
    $nshBin = Split-Path (Get-Command nsh).Source
    $runtime = Join-Path $nshBin '../runtime'
    if (!$env:NSH_RUNTIME -and (Test-Path (Join-Path $runtime 'windows'))) {
        $env:NSH_RUNTIME = (Resolve-Path -LiteralPath $runtime).Path
    }
    $iscc = (Get-Command ISCC.exe -ErrorAction SilentlyContinue).Source
    if (!$iscc) { $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" }
    if (!(Test-Path -LiteralPath $iscc)) { throw 'Inno Setup 6 is required.' }

    nsh package --target windows --out .nsh/release
    if ($LASTEXITCODE -ne 0) { throw 'Failed to package NStats' }
    $dist = New-Item -Path dist -ItemType Directory -Force
    $app = '.nsh/release/NStats'
    Copy-Item -LiteralPath licenses -Destination $app -Recurse -Force
    & $iscc '/Q' "/O$($dist.FullName)" "/F$prefix-setup" '.nsh/release/NStats.iss'
    if ($LASTEXITCODE -ne 0) { throw 'Inno Setup failed' }
    Compress-Archive -LiteralPath $app -DestinationPath "dist/$prefix-update.zip" -Force
    Get-Item -LiteralPath "dist/$prefix-setup.exe", "dist/$prefix-update.zip"
} finally {
    Pop-Location
}
