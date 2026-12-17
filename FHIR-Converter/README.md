# FLC for VS Code

**FLC — Open Source Data Transformation Engine**

*Develop with AI. Execute anywhere.*

An Open Source initiative by Service Well.

Work with Liquid templates inside a FHIR Implementation Guide (IG) workspace. Convert HL7v2, C-CDA, XML, and JSON into FHIR and validate FHIR R4 output against profiles.

## Requirements

- Use desktop VS Code 1.106.3 or later with an extension host running Node 22 or later. VS Code supplies the host runtime. Installing Node separately cannot upgrade it.
- The [verification build](BUILDING.md) requires Microsoft.NETCore.App 10.0.16 or a later 10.0 patch on the extension host. The historical .NET 8 pin is blocked from packaging.

Install the VSIX with **Extensions: Install from VSIX…** in the Command Palette. On Linux, use a workspace path without a literal dollar sign until the conversion path handling is fixed.

## AI Assistance

Open the **AI Assistance** view in Explorer to install the FLC Agent Skills for GitHub Copilot, Claude Code and OpenAI Codex. The extension previews changes before writing project-local Skills and instructions. See the [AI Assistance guide](AI-ASSISTANCE.md) for setup, version management and project context.

## Convert in an IG workspace

1. Open the IG folder in VS Code. Put Liquid templates and their `metadata.json` under `input/flc/templates` and sample inputs under `input/flc/sampledata`. See [the example configuration](flc-config.example.yaml) for project settings.
2. In the Explorer, use the context menu to select a `.liquid` template and a `.json`, `.xml`, `.hl7`, or `.ccda` input.
3. Run **Convert data** (`Ctrl+R`). VS Code opens the input, template, and result. The default result folder is `flc-generated/`.

For batch conversion, select a template, then right-click the input folder and choose **Batch convert folder**. Batch output goes to `input/resources/` in the workspace.

## Validate against FHIR R4 profiles

1. Put the Implementation Guide packages that define the profiles, and their required packages, in the local FHIR package cache.
2. Include the canonical profile URL in `meta.profile` in the generated resource.
3. Choose **With profile validation** in the conversion menu. The bundled engine uses Firely to resolve profiles and validate the output against the local cache.

Set `vscode-fhir-liquid-converter.fhirCacheFolder` if you use a custom cache directory. Leave it empty to use the default FHIR cache.

## FHIR Shorthand (optional)

For **manual conversion**, install HL7's [FSH Language Support](https://marketplace.visualstudio.com/items?itemName=FHIR-Shorthand.vscode-fsh) (`FHIR-Shorthand.vscode-fsh`). Right-click a FHIR JSON file and choose **FHIR to FSH**, or a FSH file and choose **FSH to FHIR JSON**. The official extension opens the results. Neither it nor a separate GoFSH installation is needed for Liquid conversion, validation or batch output.

### Generate examples for an IG

Use a separately installed [GoFSH CLI](https://fshschool.org/docs/gofsh/running/) on the extension host for this workflow. Review its dependency audit and package sources before use. FLC does not install it. Put `gofsh` on PATH or set the machine setting `vscode-fhir-liquid-converter.gofshPath` to an absolute executable path outside the workspace. Windows npm installations can use `gofsh.cmd`. Ensure Node.js is on PATH for npm installations. Restart VS Code after changing PATH.

In a trusted IG folder, add the following to `flc-config.yaml` at the project root.

```yaml
includeInIG:
  examples:
    enabled: true
    autoGenerateOnTransform: true
    outputExamplesFolder: input/fsh/examples
    generateExampleFrom:
      - input: input/flc/sampledata/ExamplePatient.json
        output: Example-Patient.fsh
        title: Patient example
        description: Synthetic patient from the example template
```

A successful single conversion of the mapped input to FHIR JSON creates or replaces `input/fsh/examples/Example-Patient.fsh`. Each output must be a workspace `.fsh` file. Set `autoGenerateOnTransform` to `false` to generate only on request. With enabled mappings and a working CLI, use **FLC: Generate IG example (FSH)** on a saved result from this session or a directly mapped FHIR JSON file. The command keeps its ID, `vscode-fhir-liquid-converter.convertFhirToFsh`. Save pending edits first.

FLC passes one resource to GoFSH in a temporary directory, then removes the directory. GoFSH can use its own FHIR cache and contact package servers. Use synthetic data and trusted tools and packages. If GoFSH is missing, the example action stays hidden and the FHIR result remains available. The optional official extension and the CLI work independently.

## Workspace settings

| Setting | Purpose |
| --- | --- |
| `vscode-fhir-liquid-converter.engineFolderPath` | Override the bundled engine directory. |
| `vscode-fhir-liquid-converter.templateFolder` | Set the template root. The default is `input/flc/templates`. |
| `vscode-fhir-liquid-converter.resultFolder` | Set the individual result directory. The default is `flc-generated`. |
| `vscode-fhir-liquid-converter.fhirCacheFolder` | Set the local FHIR package cache for profile validation. |

## Build the VSIX

Install Node.js 22 or later and npm 10 or later. On Windows, install Git for Windows with Git Bash. From `FHIR-Converter`, run `npm run package`. See [BUILDING.md](BUILDING.md) for details.

## Licenses

Service Well AB modifications use [Apache-2.0](LICENSE). The original Microsoft code uses [MIT](LICENSE-MICROSOFT). [Third-party notices](THIRD-PARTY-NOTICES.txt) include Firely and the other dependencies redistributed with the VSIX.
