#Requires -Version 7.4
# Run in a fresh checkout after installing all three npm lockfiles without lifecycle scripts.
param([Parameter(Mandatory)] [string] $EngineRoot, [Parameter(Mandatory)] [string] $Output)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$revision = '7b82ed5ffaa3f74ec64eeb819653216fffa168bc'
$engine = (Resolve-Path -LiteralPath $EngineRoot).Path
if ((git -C $engine rev-parse HEAD) -ne $revision -or (git -C $engine status --porcelain)) {
    throw "Use a clean Engine checkout at $revision"
}
if (Test-Path -LiteralPath $Output) { throw 'Choose a new VSIX path' }
$tool = 'Microsoft.Health.Fhir.Liquid.Converter.Tool'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (Test-Path client/engine) { throw 'Start without the development Engine pin' }
    dotnet restore "$engine/src/$tool" --configfile "$engine/nuget.config" -p:NuGetAuditMode=all '-warnaserror:NU1900;NU1901;NU1902;NU1903;NU1904;NU1905'
    dotnet publish "$engine/src/$tool" --no-restore -c Release -o client/engine
    & "$engine/build/Test-StandardCli.ps1" -PublishDirectory client/engine
    $base = 'https://github.com/servicewell/flc-vscode/blob/public/main/FHIR-Converter'
    npx --no-install vsce package --no-dependencies --baseContentUrl $base --baseImagesUrl $base --out $Output
    & "$engine/build/Test-RuntimePackage.ps1" -Archive $Output -Assets "$engine/src/$tool/obj/project.assets.json" -Prefix extension/client/engine/ -Name $tool -Published client/engine
    $zip = [IO.Compression.ZipFile]::OpenRead($Output)
    try {
        $skills = @(Get-ChildItem agent-skills -Recurse -File)
        if ($skills.Count -ne 8) { throw 'Expected six Skills and two references' }
        $files = $skills + @(Get-Item client/out/extension.js,server/out/server.js,THIRD-PARTY-NOTICES.txt)
        foreach ($file in $files) {
            $name = [IO.Path]::GetRelativePath($PWD.Path, $file.FullName).Replace('\','/')
            $stream = $zip.GetEntry("extension/$name").Open()
            try {
                if ((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash $file.FullName).Hash) { throw $name }
            } finally { $stream.Dispose() }
        }
        if ($zip.Entries.FullName -match '^extension/(test-data/|client/scripts/install-engine\.|.*\.tgz$)') { throw 'Unexpected installer or fixture' }
    } finally { $zip.Dispose() }
    Get-FileHash -LiteralPath $Output
} finally { Pop-Location }
