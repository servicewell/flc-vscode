# FLC for VS Code

**FLC — Open Source Data Transformation Engine**

*Develop with AI. Execute anywhere.* An Open Source initiative by Service Well.

Convert HL7v2, C-CDA, XML and JSON with Liquid templates, compare results and validate FHIR R4 resources against local profiles.

Upgrading from FHIR Liquid Converter 1.4.x? Install the new VSIX over the existing extension. The ID `servicewell.vscode-fhir-liquid-converter`, settings and keybindings stay the same. Update pinned VSIX paths in development containers. The bundled .NET 10 CLI replaces the previous .NET 8 runtime files. Check any custom Engine path before converting.

## Getting Started

1. Install desktop VS Code 1.106.3 or later and the **.NET 10 runtime** (Microsoft.NETCore.App 10.0.16 or a later 10.0 patch) on the machine that runs the extension. Check `dotnet --list-runtimes` there. VS Code supplies the Node.js 22+ extension host.
2. Install **FLC for VS Code**. If you have a VSIX, use **Extensions: Install from VSIX…** in the Command Palette.
3. Run **FLC: Create or Configure Workspace**. Choose **Transformation workspace** for a standalone project, then select your template folder (including `metadata.json`), data folder and a new workspace file. For a FHIR Implementation Guide (IG), choose **FHIR IG folder** or **FHIR IG workspace file** and select the IG root in a trusted workspace.
4. In Explorer, right-click a `.liquid` file and choose **FLC: Select as template**. Right-click a synthetic input and choose **FLC: Select as data**. Run **FLC: Convert → Default** or press `Ctrl+R`. Look for the result in `flc-generated/`.

FLC bundles the converter CLI and Engine, Liquid language support and local FHIR R4 profile validation. You can run the steps above without a separate FLC installation, FSH tooling or an AI assistant. On Linux, avoid a literal dollar sign in workspace paths.

For an IG, put templates and their `metadata.json` in `input/flc/templates/` and sample data in `input/flc/sampledata/`. Keep the IG root first in a saved workspace. You can also open a folder directly without adding recommendations.

## Optional Companion Tools

| Goal | What to use |
| --- | --- |
| Author FSH or convert manually between FHIR JSON and FSH | For IG development, we recommend HL7’s [FSH Language Support](https://marketplace.visualstudio.com/items?itemName=FHIR-Shorthand.vscode-fsh) (`FHIR-Shorthand.vscode-fsh`). Its context menu provides **FHIR to FSH** and **FSH to FHIR JSON**. |
| Write mapped IG examples after a transformation | FLC can invoke a separately installed GoFSH CLI in a trusted workspace. Read the security note below before enabling this. |
| Give a coding assistant project guidance | Six **Agent Skills** are bundled for optional use. In Explorer, choose **AI Assistance → Install Skills**, review the preview and apply only the changes you want. |
| Run transformations from an MCP client | [FLC MCP](https://github.com/servicewell/flc-mcp) is a separate, optional local server. Follow its setup guide and configure your client explicitly. |

IG setup adds a [native VS Code recommendation](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_workspace-recommended-extensions) to `.vscode/extensions.json` for a folder or `extensions.recommendations` in the selected `.code-workspace` file. Open Extensions and search for `@recommended` to decide what to install. FLC respects existing recommendations and opt-outs. Generic workspace creation adds no FHIR recommendation. FLC never installs companion extensions or executables automatically.

**GoFSH security note.** On 16 December 2026, a separate npm production audit of GoFSH 2.6.1 reported seven affected packages, including high-severity findings in `tar` and `fhir-package-loader`. We do not recommend installing this version. GoFSH can contact package servers and process downloaded archives. Review the [archive extraction advisory](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4), the audit of your chosen installation and your package sources. Leave automation disabled unless you have an approved CLI. Use synthetic data.

See [AI Assistance](AI-ASSISTANCE.md) for optional Skills and project instructions.

### Generate examples for an IG

For this workflow, use only a separately reviewed [GoFSH CLI](https://fshschool.org/docs/gofsh/running/) on the extension host. Choose its absolute path outside your workspace in the **User** setting `vscode-fhir-liquid-converter.gofshPath`. If empty, FLC searches the host PATH. Windows npm installations can use `gofsh.cmd` with Node.js on PATH. Restart VS Code after changing PATH. Workspace configuration cannot choose the executable.

See [the full example](flc-config.example.yaml). In a trusted IG folder, add the following to `flc-config.yaml` at the project root.

```yaml
includeInIG:
  examples:
    enabled: true
    autoGenerateOnTransform: false
    outputExamplesFolder: input/fsh/examples
    generateExampleFrom:
      - input: input/flc/sampledata/ExamplePatient.json
        output: Example-Patient.fsh
        title: Patient example
        description: Synthetic patient from the example template
```

Set `autoGenerateOnTransform` to `true` to create or replace `input/fsh/examples/Example-Patient.fsh` after a successful single conversion of the mapped input to FHIR JSON. Keep it `false` to generate only on request. Each output must be a workspace `.fsh` file. With enabled mappings and a working CLI, use **FLC: Generate IG example (FSH)** on a saved result from this session or a directly mapped FHIR JSON file. The command keeps its ID, `vscode-fhir-liquid-converter.convertFhirToFsh`. Save pending edits first.

Use a dedicated path for each generated example. Keep the parent folders stable during generation, especially on Windows and macOS. See [directory and concurrent write limitations](AI-ASSISTANCE.md). Creating a new example requires a filesystem that supports hard links. This protects a file created by another writer during generation. FLC can replace a saved file that was already there when the command started. If it detects a new, changed or deleted target during generation, it skips the write. Review your edits before running the command again.

FLC passes one resource to GoFSH in a temporary directory, then removes the directory. GoFSH can use its own FHIR cache and contact package servers. Use synthetic data and trusted tools and packages. If GoFSH is missing, the action stays hidden and the FHIR result remains available. The first skipped automatic example offers setup guidance once per workspace. The optional official extension and the CLI work independently.

## Batch conversion

Select a template, then right-click the input folder and choose **Batch convert folder**. Batch output goes to `input/resources/` in the workspace.

## Validate against FHIR R4 profiles

1. Put the Implementation Guide packages that define the profiles, and their required packages, in the local FHIR package cache.
2. Include the canonical profile URL in `meta.profile` in the generated resource.
3. Choose **With profile validation** in the conversion menu. The bundled engine uses Firely to resolve profiles and validate the output against the local cache.

Set `vscode-fhir-liquid-converter.fhirCacheFolder` if you use a custom cache directory. Leave it empty to use the default FHIR cache.

## Settings

| Setting | Purpose |
| --- | --- |
| `vscode-fhir-liquid-converter.gofshPath` | Optional absolute CLI path. Set this in User settings on the extension host. |
| `vscode-fhir-liquid-converter.engineFolderPath` | Override the bundled engine directory in a trusted workspace. |
| `vscode-fhir-liquid-converter.templateFolder` | Set the template root. The default is `input/flc/templates`. |
| `vscode-fhir-liquid-converter.resultFolder` | Set the individual result directory. The default is `flc-generated`. |
| `vscode-fhir-liquid-converter.fhirCacheFolder` | Set the local FHIR package cache for profile validation. |

## Build the VSIX from source

Contributors can follow the [build and verification guide](BUILDING.md). The SDK, npm and build tools are only needed to build from source.

## Licenses

Service Well AB modifications use [Apache-2.0](LICENSE). The original Microsoft code uses [MIT](LICENSE-MICROSOFT). [Third-party notices](THIRD-PARTY-NOTICES.txt) include Firely and the other dependencies redistributed with the VSIX.
