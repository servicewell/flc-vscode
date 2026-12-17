#Requires -Version 7.4
# Measure the installed payload directly, independent of registry signatures or ZIP metadata.
param([Parameter(Mandatory)][string] $Archive,
      [switch] $RequireApproval)
$ErrorActionPreference = 'Stop'

function Get-EntryDigest([string] $Path) {
    $stream = $zip.GetEntry($Path).Open()
    try { (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash.ToLowerInvariant() }
    finally { $stream.Dispose() }
}

function Get-TreeDigest([string] $Prefix, [int] $Count) {
    [string[]] $paths = foreach ($entry in $zip.Entries) {
        if ($entry.FullName.StartsWith($Prefix, [StringComparison]::Ordinal)) {
            $entry.FullName.Substring($Prefix.Length)
        }
    }
    if ($paths.Count -ne $Count) { throw "Unexpected file count in $Prefix" }
    [Array]::Sort($paths, [StringComparer]::Ordinal)
    $lines = foreach ($path in $paths) { "$(Get-EntryDigest ($Prefix + $path))  $path" }
    $bytes = [Text.Encoding]::UTF8.GetBytes($lines -join "`n")
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
}

$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
try {
    if ($zip.Entries | Group-Object FullName | Where-Object Count -gt 1) { throw 'Duplicate archive entry' }
    $dll = 'Microsoft.Health.Fhir.Liquid.Converter.dll'
    $prefix = 'extension/client/engine/'
    $actual = [ordered]@{ engineNet10 = Get-EntryDigest ($prefix + $dll) }
    $actual.cli = Get-TreeDigest $prefix 56
    $actual.skills = Get-TreeDigest 'extension/agent-skills/' 8
} finally { $zip.Dispose() }

$summary = "    $([IO.Path]::GetFileName($Archive)) components " + ($actual | ConvertTo-Json -Compress)
Write-Output $summary
if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value $summary }
if ($RequireApproval) {
    $approved = ($env:FLC_RELEASE | ConvertFrom-Json -AsHashtable).components
    if ($approved.Count -ne $actual.Count) { throw 'Missing or unexpected component approval' }
    foreach ($key in $actual.Keys) {
        if ($approved[$key] -cne $actual[$key]) { throw "Unapproved embedded content for $key" }
    }
}
