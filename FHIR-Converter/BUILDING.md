# Build and package the VSIX

## Verification candidate

FLC is a Service Well Open Source initiative. Keep examples, workflows and packages organization-neutral. Keep assignments and delivery records in separate private projects.

The old .NET 8 pin remains available for development comparisons and contains an advisory. Packaging rejects it. For local verification, use a fresh extension checkout and a clean sibling Engine checkout at `7b82ed5ffaa3f74ec64eeb819653216fffa168bc`, PowerShell 7.4+, .NET SDK 10 (runtime 10.0.16 or later in the 10.0 line), Node 24 and npm. From FHIR-Converter run

```powershell
foreach ($dir in '.', 'client', 'server') { npm ci --prefix $dir --ignore-scripts --no-audit }
npm run test:conversion
node --test test/ai-assistance.test.cjs
./scripts/Test-Vsix.ps1 -EngineRoot ../../flc-engine -Output (Join-Path ([IO.Path]::GetTempPath()) 'flc-review.vsix')
```

The check uses NuGet.org, verifies the CLI and compares the embedded files, notices, JS bundles and all Skill files. Use a new output path. CI also runs the extension host, language server and npm audits. No upload, deployment or installation into an editor is performed. Keep distribution on hold until the new package pin, installer, notices and test results are approved.


## Distribution hold

The verification VSIX is only for local inspection. Run `npm run audit:runtime` to check all three production dependency trees. The standard package command requires clean audits. The client and server still include affected JavaScript packages, even with the reviewed .NET payload. Keep both candidates out of distribution. The historical pin includes SQL client assets with separate [redistribution terms](THIRD-PARTY-NOTICES.txt). The file-only candidate excludes those assets.

## Run tests

From `FHIR-Converter`, run `npm run download-templates` to prepare the conversion fixtures, then run `npm test`. On a headless Linux machine, run the tests under Xvfb.

Run `npm run test:ai-assistance` for the installer tests. The VSIX includes the Agent Skills and the [AI Assistance guide](AI-ASSISTANCE.md).
