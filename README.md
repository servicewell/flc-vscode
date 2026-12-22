# FLC for VS Code

**FLC — Open Source Data Transformation Engine**

*Develop with AI. Execute anywhere.* An Open Source initiative by Service Well.

Transform HL7v2, C-CDA, XML and JSON into FHIR R4 resources. FLC for VS Code includes [FLC Engine](https://github.com/servicewell/flc-engine) and supports standalone workspaces and FHIR Implementation Guides.

Service Well AB maintains this fork of the [Microsoft FHIR Converter VS Code extension](https://github.com/microsoft/vscode-azurehealthcareapis-tools/tree/main/FHIR-Converter).

## Getting Started

1. Install desktop VS Code 1.106.3 or later and the **.NET 10 runtime** (Microsoft.NETCore.App 10.0.16 or a later 10.0 patch) on the machine that runs the extension. Check `dotnet --list-runtimes` there. VS Code supplies the Node.js 22+ extension host.
2. Install **FLC for VS Code**. If you have a VSIX, use **Extensions: Install from VSIX…** in the Command Palette.
3. Run **FLC: Create or Configure Workspace**. Choose **Transformation workspace** for a standalone project, then select your template folder (including `metadata.json`), data folder and a new workspace file. For a FHIR Implementation Guide (IG), choose **FHIR IG folder** or **FHIR IG workspace file** and select the IG root in a trusted workspace.
4. In Explorer, right-click a `.liquid` file and choose **FLC: Select as template**. Right-click a synthetic input and choose **FLC: Select as data**. Run **FLC: Convert → Default** or press `Ctrl+R`. Look for the result in `flc-generated/`.

FLC bundles the converter CLI and Engine, Liquid language support and local FHIR R4 profile validation. You can run the steps above without a separate FLC installation, FSH tooling or an AI assistant. On Linux, avoid a literal dollar sign in workspace paths.

For an IG, put templates and their `metadata.json` in `input/flc/templates/` and sample data in `input/flc/sampledata/`. Keep the IG root first in a saved workspace. You can also open a folder directly without adding recommendations. Use **With profile validation** to check FHIR R4 profiles in your local package cache. See the [extension guide](FHIR-Converter/README.md) for batch conversion and settings.

## Optional Companion Tools

| Goal | What to use |
| --- | --- |
| Author FSH or convert manually between FHIR JSON and FSH | For IG development, we recommend HL7’s [FSH Language Support](https://marketplace.visualstudio.com/items?itemName=FHIR-Shorthand.vscode-fsh) (`FHIR-Shorthand.vscode-fsh`). Its context menu provides **FHIR to FSH** and **FSH to FHIR JSON**. |
| Review or add a FHIR JSON example | With an external GoFSH CLI, choose **FLC: Convert to FSH** for a preview or **FLC: Add as an example** for original JSON and review FSH. Read the security note below before enabling this. |
| Give a coding assistant project guidance | Six **Agent Skills** are bundled for optional use. In Explorer, choose **AI Assistance → Install Skills**, review the preview and apply only the changes you want. |
| Run transformations from an MCP client | [FLC MCP](https://github.com/servicewell/flc-mcp) is a separate, optional local server. Follow its setup guide and configure your client explicitly. |

IG setup adds a [native VS Code recommendation](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_workspace-recommended-extensions) to `.vscode/extensions.json` for a folder or `extensions.recommendations` in the selected `.code-workspace` file. Open Extensions and search for `@recommended` to decide what to install. FLC respects existing recommendations and opt-outs. Generic workspace creation adds no FHIR recommendation. FLC never installs companion extensions or executables automatically.

**GoFSH security note.** On 16 December 2026, a separate npm production audit of GoFSH 2.6.1 reported seven affected packages, including high-severity findings in `tar` and `fhir-package-loader`. We do not recommend installing this version. GoFSH can contact package servers and process downloaded archives. Review the [archive extraction advisory](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4), the audit of your chosen installation and your package sources. Leave automation disabled unless you have an approved CLI. Use synthetic data.

See [IG example generation](FHIR-Converter/README.md#generate-examples-for-an-ig) for the mappings, trust requirements and executable path. The [AI Assistance guide](FHIR-Converter/AI-ASSISTANCE.md) explains how to preview and install the Skills.

## Development

See [Build and package the VSIX](FHIR-Converter/BUILDING.md) to build the extension from source. Use the [issue tracker](https://github.com/servicewell/flc-vscode/issues) to report bugs or discuss changes.

## Licenses

Service Well AB modifications are licensed under [Apache-2.0](LICENSE). The original Microsoft code is licensed under [MIT](LICENSE-MICROSOFT). The [third-party notices](FHIR-Converter/THIRD-PARTY-NOTICES.txt) document the licenses and attributions for the dependencies redistributed in the VSIX.
