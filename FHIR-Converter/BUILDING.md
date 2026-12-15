# Build and package the VSIX

## Build the local candidate

Use a fresh checkout, Node 24, npm, PowerShell 7.4+, .NET 10 SDK and a clean checkout of [FLC Engine a9b1c89](https://github.com/servicewell/flc-engine/commit/a9b1c89780b98cad273bcc53db13e9a21467a5fc). This revision produces Servicewell.Fhir.Liquid.Converter.Tool 1.0.0-rc.1. The legacy .NET 8 downloader is excluded from installation and packaging. Do not mix its files into the candidate.

From FHIR-Converter run the following PowerShell commands.

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
foreach ($dir in '.', 'client', 'server') { npm ci --prefix $dir --ignore-scripts --no-audit }
npm run audit:runtime
npm run test:conversion
node --test test/ai-assistance.test.cjs
./scripts/Test-Vsix.ps1 -EngineRoot ../../flc-engine -Output (Join-Path ([IO.Path]::GetTempPath()) 'flc-review.vsix')
```

The check restores the public shipping graph, builds and inspects the actual NuGet tool and extracts its framework-dependent payload. It compares all runtime bytes, notices, bundles and Skill files in the VSIX. The tool settings used by the .NET installer are excluded. The candidate runs with Microsoft.NETCore.App 10.0.16 or a later 10.0 patch. Distribution remains on hold pending rights and payload review.

## Dependency verification

The client pins patched tar and rimraf through npm overrides. The bundle adapts the archive stream used by fhir-package-loader and the cleanup callback used by temp. Recheck these adapters on dependency updates. The production audits cover installed dependencies. Keep the GoFSH WASM asset beside the client bundle. The matrix loads the extracted VSIX and requires an actual conversion and FSH result. GoFSH resolves FHIR definitions using its local cache and public package servers. Use synthetic data.

## Run tests

From `FHIR-Converter`, run `npm run download-templates` to prepare the conversion fixtures, then run `npm test`. On a headless Linux machine, run the tests under Xvfb.

Run `npm run test:ai-assistance` for the installer tests. The VSIX includes the Agent Skills and the [AI Assistance guide](AI-ASSISTANCE.md).
