# FLC for VS Code

**FLC — Open Source Data Transformation Engine**

*Develop with AI. Execute anywhere.* An Open Source initiative by Service Well.

Develop and test Liquid transformations in a FHIR Implementation Guide (IG) workspace. FLC for VS Code uses [FLC Engine](https://github.com/servicewell/flc-engine) to convert HL7v2, C-CDA, XML and JSON, with optional FHIR profile validation.

Service Well AB maintains this fork of the [Microsoft FHIR Converter VS Code extension](https://github.com/microsoft/vscode-azurehealthcareapis-tools/tree/main/FHIR-Converter).

## AI Assistance

FLC for VS Code bundles native Agent Skills for GitHub Copilot, Claude Code and OpenAI Codex. Install and update them from the extension's **AI Assistance** view. See the [AI Assistance guide](FHIR-Converter/AI-ASSISTANCE.md) for install paths and version management.

## Getting started

1. Install the extension from a VSIX and make the Microsoft.NETCore.App 10.0.16 or a later .NET 10 patch available on your `PATH`.
2. Open your FHIR IG folder in VS Code. Put Liquid templates and their `metadata.json` under `input/flc/templates` and sample inputs under `input/flc/sampledata`.
3. Select a template and an input from the Explorer context menu, then run **Convert data**. By default, the extension writes individual results under `flc-generated/`.

Use **With profile validation** to validate FHIR R4 output against the profiles declared in `meta.profile`. The bundled Firely validator resolves profiles from a local FHIR package cache. See the [extension guide](FHIR-Converter/README.md) for setup, batch conversion, and cache settings.

For manual FHIR JSON and FSH conversion, we recommend the optional [HL7 FSH Language Support extension](https://marketplace.visualstudio.com/items?itemName=FHIR-Shorthand.vscode-fsh). [Automated IG examples](FHIR-Converter/README.md#generate-examples-for-an-ig) can use a separate GoFSH CLI. Both tools are optional.

## Development

See [Build and package the VSIX](FHIR-Converter/BUILDING.md) to build the extension from source. Use the [issue tracker](https://github.com/servicewell/flc-vscode/issues) to report bugs or discuss changes.

## Licenses

Service Well AB modifications are licensed under [Apache-2.0](LICENSE). The original Microsoft code is licensed under [MIT](LICENSE-MICROSOFT). The [third-party notices](FHIR-Converter/THIRD-PARTY-NOTICES.txt) document the licenses and attributions for the dependencies redistributed in the VSIX.
