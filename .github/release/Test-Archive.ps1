#Requires -Version 7.4
param([Parameter(Mandatory)][string] $Archive, [Parameter(Mandatory)][string] $EngineRoot)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

function Assert-Inventory([string] $Name, [string[]] $Actual) {
    [Array]::Sort($Actual, [StringComparer]::Ordinal)
    $expected = Get-Content -LiteralPath "$PSScriptRoot/$Name"
    if ($Actual.Count -ne $expected.Count) { throw "Unexpected inventory size for $Name" }
    for ($i = 0; $i -lt $Actual.Count; $i++) {
        if (![StringComparer]::Ordinal.Equals($Actual[$i], $expected[$i])) {
            throw "Unexpected inventory for $Name at index $i"
        }
    }
}

function Assert-Graph([string] $Name, [string] $Assets) {
    $graph = Get-Content -LiteralPath $Assets -Raw | ConvertFrom-Json -AsHashtable
    $libs = $graph.libraries
    $cache = $graph.project.restore.packagesPath
    $packages = foreach ($key in $libs.Keys) {
        $lib = $libs[$key]
        if ($lib.type -ne 'package') { continue }
        $source = Get-Content -Raw -LiteralPath "$cache/$($lib.path)/.nupkg.metadata" | ConvertFrom-Json
        if ($source.source -cne 'https://api.nuget.org/v3/index.json' -or $source.contentHash -cne $lib.sha512) {
            throw "Unexpected NuGet source or hash for $key"
        }
        "$key $($lib.sha512)"
    }
    Assert-Inventory "$Name.sha512" $packages
}

function Read-Entry([string] $Name) {
    $reader = [IO.StreamReader]::new($zip.GetEntry($Name).Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Assert-Bytes([string] $Name, [string] $Source) {
    $stream = $zip.GetEntry($Name).Open()
    try {
        if ((Get-FileHash -InputStream $stream).Hash -cne (Get-FileHash -LiteralPath $Source).Hash) {
            throw "Attribution or payload mismatch for $Name"
        }
    } finally { $stream.Dispose() }
}

$tool = 'Microsoft.Health.Fhir.Liquid.Converter.Tool'
if ((git -C $EngineRoot rev-parse HEAD) -cne 'd0928f162766994077c0ab2ba3b01bae846c12f5' -or
    (git -C $EngineRoot status --porcelain)) { throw 'Unexpected Engine source' }
Assert-Graph cli "$EngineRoot/src/$tool/obj/project.assets.json"
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
try {
    Assert-Inventory 'vscode.files' $zip.Entries.FullName
    foreach ($entry in $zip.Entries) {
        if (($entry.ExternalAttributes -band 0xF0000000) -eq 0xA0000000) { throw 'Unexpected symbolic link' }
    }
    $metadata = ([xml](Read-Entry 'extension.vsixmanifest')).PackageManifest.Metadata
    $identity = $metadata.Identity
    $package = Read-Entry 'extension/package.json' | ConvertFrom-Json
    $client = Read-Entry 'extension/client/package.json' | ConvertFrom-Json
    if ($package.preview -or $client.preview -or $metadata.GalleryFlags -match '\bPreview\b') {
        throw 'Unexpected Preview designation in the stable VSIX'
    }
    if ($identity.Id -cne 'vscode-fhir-liquid-converter' -or $identity.Publisher -cne 'servicewell' -or
        $identity.Version -cne '1.5.0' -or $identity.TargetPlatform -or
        $metadata.Properties.Property.Id -ccontains 'Microsoft.VisualStudio.Code.PreRelease' -or
        $package.name -cne $identity.Id -or $package.publisher -cne $identity.Publisher -or
        $package.main -cne './client/out/extension.bundle.js' -or
        $package.version -cne $identity.Version -or $package.license -cne 'Apache-2.0') {
        throw 'Unexpected Marketplace identity or license'
    }
    Assert-Bytes 'extension/LICENSE.txt' 'FHIR-Converter/LICENSE'
    foreach ($file in 'NOTICE','LICENSE-MICROSOFT','THIRD-PARTY-NOTICES.txt','client/out/runtime-notices.txt','skills.lock.json',
        'client/out/FLC.Directory.dll','client/out/FLC.Directory.runtimeconfig.json') {
        Assert-Bytes "extension/$file" "FHIR-Converter/$file"
    }
    $prefix = 'extension/client/engine/'
    foreach ($file in 'LICENSE','NOTICE','LICENSE-MICROSOFT.txt') { Assert-Bytes "$prefix$file" "$EngineRoot/$file" }
    Assert-Bytes "${prefix}THIRD-PARTY-NOTICES.txt" "$EngineRoot/src/$tool/THIRD-PARTY-NOTICES.txt"
    $deps = (Read-Entry "$prefix$tool.deps.json" | ConvertFrom-Json -AsHashtable).libraries
    if (!$deps.Contains("$tool/1.0.0") -or !$deps.Contains('Servicewell.FLC.Engine/1.0.0')) {
        throw 'Unexpected CLI or Engine'
    }
    $skills = 'extension/agent-skills'
    $lockPath = 'FHIR-Converter/skills.lock.json'
    $lock = Get-Content -Raw -LiteralPath $lockPath | ConvertFrom-Json -AsHashtable
    if ($lock.repo -cne 'servicewell/flc-mcp' -or $lock.commit -cne '711e1a7fe79974be671ec1ce8839cc07d87cc053' -or
        $lock.files.Count -ne 8) { throw 'Unreviewed Skills revision' }
    foreach ($path in $lock.files.Keys) {
        $stream = $zip.GetEntry("$skills/$path").Open()
        try {
            if ((Get-FileHash -InputStream $stream).Hash -ne $lock.files[$path]) { throw "Skill drift at $path" }
        } finally { $stream.Dispose() }
        if ($path.EndsWith('/SKILL.md')) {
            $text = Read-Entry "$skills/$path"
            if ($text -cnotmatch '(?m)^  version: "1\.0\.2"\r?$' -or $text -cnotmatch '(?m)^license: Apache-2.0\r?$') {
                throw 'Unexpected Skill version or license'
            }
        }
    }
} finally { $zip.Dispose() }
