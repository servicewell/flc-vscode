#Requires -Version 7.4
# Run in a fresh checkout after installing all three npm lockfiles without lifecycle scripts.
param([Parameter(Mandatory)] [string] $EngineRoot, [Parameter(Mandatory)] [string] $Output)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$revision = 'f8f8298b539ebd01b1561c2fa8fbd5f9e0b8c416'
$engine = (Resolve-Path -LiteralPath $EngineRoot).Path
if ((git -C $engine rev-parse HEAD) -ne $revision -or (git -C $engine status --porcelain)) {
    throw "Use a clean Engine checkout at $revision"
}
$Output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
if (Test-Path -LiteralPath $Output) { throw 'Choose a new VSIX path' }
$tool = 'Microsoft.Health.Fhir.Liquid.Converter.Tool'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (Test-Path client/engine) { throw 'Start without the development Engine pin' }
    dotnet restore "$engine/src/$tool" --configfile "$engine/nuget.config" -p:NuGetAuditMode=all '-warnaserror:NU1900;NU1901;NU1902;NU1903;NU1904;NU1905'
    $stage = [IO.Directory]::CreateTempSubdirectory('flc-tool-').FullName
    dotnet publish "$engine/src/$tool" --no-restore -c Release -o "$stage/publish" -p:UseAppHost=false
    dotnet pack "$engine/src/$tool" --no-restore -c Release -o $stage
    $package = "$stage/Servicewell.FLC.Cli.1.0.0.nupkg"
    & "$engine/build/Test-RuntimePackage.ps1" -Archive $package -Assets "$engine/src/$tool/obj/project.assets.json" -Prefix tools/net10.0/any/ -Name $tool -Published "$stage/publish"
    [IO.Compression.ZipFile]::ExtractToDirectory($package, "$stage/unpacked")
    New-Item -ItemType Directory client/engine | Out-Null
    Get-ChildItem "$stage/unpacked/tools/net10.0/any" -Exclude DotnetToolSettings.xml | Copy-Item -Destination client/engine -Recurse
    & "$engine/build/Test-StandardCli.ps1" -PublishDirectory client/engine
    $base = 'https://github.com/servicewell/flc-vscode/blob/public/main/FHIR-Converter'
    npx --no-install vsce package --no-dependencies --baseContentUrl $base --baseImagesUrl $base --out $Output
    & "$engine/build/Test-RuntimePackage.ps1" -Archive $Output -Assets "$engine/src/$tool/obj/project.assets.json" -Prefix extension/client/engine/ -Name $tool -Published "$stage/publish"
    $zip = [IO.Compression.ZipFile]::OpenRead($Output)
    try {
        if ($zip.Entries.FullName -match '\.wasm$|/(gofsh|sql[.-](js|wasm)|fsh-sushi)(/|\.|$)') { throw 'Unexpected FSH runtime or WASM' }
        # Check both the approved original and the square canvas with 22/23 transparent rows.
        if ((Get-FileHash scripts/servicewell-logo-original.png).Hash -ne '29BC7CF335A7BBFA56913C3FB4F743BF5AC353689BD6328B0E04ECF91E00C3C2' -or
            (Get-FileHash assets/servicewell_logo_small.png).Hash -ne 'F8C45F6F0890C4D53A4EA0B1231C070D171FA9088AAA607296DB64CD96FF7A1C') {
            throw 'Review approval for the changed Service Well logo'
        }
        foreach ($entry in 'extension/client/out/extension.bundle.js', 'extension/server/out/server.bundle.js') {
            $reader = [IO.StreamReader]::new($zip.GetEntry($entry).Open())
            try {
                if ($reader.ReadToEnd() -match 'node_modules/(gofsh|sql\.js|fsh-sushi|fhir-package-loader)/|sql-wasm|gofshClient|WebAssembly\.instantiate') {
                    throw "Unexpected conversion runtime in $entry"
                }
            } finally { $reader.Dispose() }
        }
        Write-Output 'Verified that the VSIX has no bundled GoFSH, SQL.js or WASM'
        $skills = @(Get-ChildItem agent-skills -Recurse -File)
        if ($skills.Count -ne 8) { throw 'Expected six Skills and two references' }
        $files = $skills + @(Get-Item assets/servicewell_logo_small.png,client/out/extension.bundle.js,server/out/server.bundle.js,LICENSE,LICENSE-MICROSOFT,NOTICE,THIRD-PARTY-NOTICES.txt,client/out/runtime-notices.txt,skills.lock.json)
        $files += @(Get-Item client/out/FLC.Directory.dll,client/out/FLC.Directory.runtimeconfig.json)
        foreach ($file in $files) {
            $name = [IO.Path]::GetRelativePath($PWD.Path, $file.FullName).Replace('\','/')
            if ($name -ceq "LICENSE") { $name = "LICENSE.txt" }
            $stream = $zip.GetEntry("extension/$name").Open()
            try {
                if ((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash $file.FullName).Hash) { throw $name }
            } finally { $stream.Dispose() }
        }
        if ($zip.Entries.FullName -match '^extension/(dist/|client/out/extension\.js$|server/out/server\.js$|test-data/|client/scripts/install-engine\.|.*node_modules/|.*\.(tgz|tsbuildinfo)$)') { throw 'Unexpected installer or fixture' }
    } finally { $zip.Dispose() }
    Get-FileHash -LiteralPath $Output
} finally { Pop-Location }
