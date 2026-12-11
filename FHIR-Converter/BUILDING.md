# Build and package the VSIX

## Prerequisites

- Node.js 20 or later and npm 10 or later.
- Bash, curl, and unzip for downloading and unpacking the bundled engine. On Windows, install Git for Windows with Git Bash.
- .NET 8 runtime on `PATH` to run the engine and exercise the conversion commands.

## Create the package

From the repository root, run

```sh
cd FHIR-Converter
npm run package
```

The package command installs the locked dependencies, downloads the pinned conversion engine from NuGet, and builds the client and language server. Packaging checks that the third-party notices cover the locked runtime dependencies and the pinned engine.

Install the resulting `vscode-fhir-liquid-converter-<version>.vsix` with **Extensions: Install from VSIX…** in VS Code.

## Redistribute the VSIX

The package includes the license and notice files. Review the separate redistribution terms for Microsoft.Data.SqlClient.SNI.runtime in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt), including the terms for distributors and external end users, before distributing the VSIX.

## Run tests

From `FHIR-Converter`, run `npm run download-templates` to prepare the conversion fixtures, then run `npm test`. On a headless Linux machine, run the tests under Xvfb.

Run `npm run test:ai-assistance` for the installer tests. The VSIX includes the Agent Skills and the [AI Assistance guide](AI-ASSISTANCE.md).
