# Build and package the VSIX

## Build the local candidate

Use a fresh checkout, Node 24, npm, PowerShell 7.4+, .NET 10 SDK and a clean checkout of [FLC Engine f8f8298](https://github.com/servicewell/flc-engine/commit/f8f8298b539ebd01b1561c2fa8fbd5f9e0b8c416). This revision produces Servicewell.FLC.Cli 1.0.0 with Servicewell.FLC.Engine 1.0.0 embedded. The VSIX uses the existing Microsoft.Health.Fhir.Liquid.Converter.Tool entry point. The old .NET 8 setup commands now exit with a migration message. The build refuses to replace an existing `client/engine` directory.

For a reproducible local review, use two clean checkouts at the same commit, with the same OS, timezone, Git line endings, dependency locks and toolchain. Set the VSCE timestamp from the committed source in each shell. Use the same clean Engine checkout and separate fresh output directories. Compare the resulting SHA-256 values before installation.

From FHIR-Converter run the following PowerShell commands.

```powershell
$ErrorActionPreference = 'Stop'
$env:SOURCE_DATE_EPOCH = git log -1 --format=%ct
$PSNativeCommandUseErrorActionPreference = $true
foreach ($dir in '.', 'client', 'server') { npm ci --prefix $dir --ignore-scripts --no-audit }
npm run audit:runtime
npm run test:conversion
node --test test/ai-assistance.test.cjs
./scripts/Test-Vsix.ps1 -EngineRoot ../../flc-engine -Output (Join-Path ([IO.Path]::GetTempPath()) 'flc-review.vsix')
```

The check restores the public shipping graph, builds and inspects the actual NuGet tool and extracts its framework-dependent payload. It compares all runtime bytes, notices, bundles and Skill files in the VSIX. The tool settings used by the .NET installer are excluded. The candidate runs with Microsoft.NETCore.App 10.0.16 or a later 10.0 patch. Distribution remains on hold pending rights and payload review.

## Dependency verification

The build verifies the attribution index against the JavaScript bytes retained by esbuild and checks the approved Service Well icon. It rejects the GoFSH and SQL.js dependency chain and packaged WASM. The historical Octicons credit is retained separately from the current npm inventory. The Engine, Skills and archived contributions still require distribution review.

The Windows, Linux and macOS matrix runs the extracted VSIX with an empty extension directory and a deliberately absent CLI in IG and standalone workspaces. A third run uses a deterministic external CLI fixture. For a real CLI check set `FLC_TEST_GOFSH` to the absolute path of a reviewed GoFSH installation and run `node test/run-packaged.cjs <extracted-extension-directory> --gofsh`. Optionally set `FLC_TEST_R4_PACKAGE` to the public `hl7.fhir.r4.core#4.0.1` directory to seed the disposable test cache. Audit that installation separately. The GoFSH 2.6.1 test installation had seven affected packages, including high-severity findings in tar and fhir-package-loader. Use the fixture in CI and avoid installing an affected CLI. The FLC production audits cover only the three FLC npm projects.

## Why IG automation uses a CLI

[HL7's documented commands](https://github.com/FHIR/vscode-fsh#conversion-from-fhir-json-to-fsh-and-from-fsh-to-fhir-json) open in-memory editors. The 1.19.1 public documentation does not specify a return value for automation. FLC neither imports extension internals nor reads virtual results.

An upstream contribution could expose a documented, versioned [extension API](https://code.visualstudio.com/api/references/vscode-api#Extension) that accepts FHIR JSON, conversion options and a cancellation token, and returns FSH text with structured warnings and errors without opening an editor. Specify FHIR versions, package resolution and network behavior. Test successful examples, failures, cancellation and headless use in the extension host. Once released, FLC could detect that API at runtime and use it in place of GoFSH where supported. FLC would still own input matching, metadata and output files. Retain the CLI for users without a compatible companion until support requirements change.

## Run tests

From `FHIR-Converter`, run `npm run download-templates` to prepare the conversion fixtures, then run `npm test`. On a headless Linux machine, run the tests under Xvfb.

Run `npm run test:ai-assistance` for the installer tests. The VSIX includes the Agent Skills and the [AI Assistance guide](AI-ASSISTANCE.md).

Both the test and bundle builds compile `scripts/directory/FLC.Directory.csproj` with the .NET 10 SDK. The VSIX includes the helper DLL and runtime configuration for Windows and macOS. The helper creates one directory relative to the verified parent handle. It takes no resource data and has no package dependencies.
