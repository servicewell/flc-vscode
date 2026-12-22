# FLC for VS Code

**FLC — Open Source Data Transformation Engine**

**Develop with AI. Execute anywhere.**

**An open source initiative by Service Well.**

Transform HL7v2, C-CDA, XML and JSON with Liquid templates. Compare the output side by side and check FHIR R4 resources against locally cached profiles. FLC for VS Code 1.5.0 bundles FLC CLI and FLC Engine 1.0.0.

## Getting Started

Use desktop VS Code 1.106.3 or later in the supported 1.x line. Install the .NET 10 runtime on the machine that runs the extension. Check `dotnet --list-runtimes` for Microsoft.NETCore.App 10.0.16 or a later 10.0 patch. You can complete this example without a separate CLI, AI client, GoFSH installation or cloud account. On Linux, avoid a literal dollar sign in workspace paths.

### Try a transformation

1. Install the reviewed VSIX with **Extensions: Install from VSIX…**. In a new folder, create `templates` and `inputs`.
2. Save `{"type":"json"}` in `templates/metadata.json` and `{"key":"DEMO-1","active":false}` in `inputs/example.json`.
3. Save this template as `templates/Patient.liquid`.

```liquid
{
  "resourceType": "Patient",
  "id": {{ msg.key | downcase | to_json_string }},
  "active": {% if msg.active %}true{% else %}false{% endif %}
}
```

4. Run **FLC: Create or Configure Workspace**. Choose **Transformation workspace**, select the two folders and save a new workspace file.
5. In Explorer, right-click `Patient.liquid` and choose **FLC: Select as template**. Right-click `example.json` and choose **FLC: Select as data**. Choose **FLC: Convert → Default** or press `Ctrl+R`.
6. Open the result in `flc-generated/`. Check that the ID is `demo-1` and `active` is the Boolean `false`. Change the synthetic ID and convert again to compare outputs.

### Upgrading from 1.4.x

Install the reviewed VSIX over your existing extension. The extension ID `servicewell.vscode-fhir-liquid-converter`, setting keys and command IDs remain stable. Update any pinned VSIX path in a development container. Check the extension host runtime and any custom engine directory before converting. Test an existing mapping on a copy and compare the result. Review batch and example writes before committing generated files.

## Work with a FHIR Implementation Guide

In a trusted workspace, choose **FHIR IG folder** or **FHIR IG workspace file** during setup. Keep the IG root first. Put `metadata.json` and templates in `input/flc/templates/` and synthetic inputs in `input/flc/sampledata/`. Opening a folder directly skips setup recommendations.

Use Liquid diagnostics, the FLC Output channel and the result comparison to investigate a mapping. FLC does not provide breakpoint debugging or execute FHIR Mapping Language (FML). A StructureMap binding to Liquid is a separate convention.

## Liquid Language Reference

Use the [shared FLC Engine 1.0.0 reference](https://github.com/servicewell/flc-engine/blob/d027467d687b339fbea992429db2a2746a031c1d/docs/Liquid-Language-Reference.md) and its [machine-readable index](https://raw.githubusercontent.com/servicewell/flc-engine/d027467d687b339fbea992429db2a2746a031c1d/docs/liquid-reference.json) for tested examples and limitations.

- [Standard Liquid](https://shopify.github.io/liquid/) covers variables, conditions, loops and filters. Check compatibility with DotLiquid 2.2.580.
- [Microsoft FHIR Converter](https://github.com/microsoft/FHIR-Converter/blob/066edf0818c490e2737bc68466a1e2af5b796c0f/docs/Filters-and-Tags.md) adds converter filters and tags, including JSON escaping and snippet evaluation.
- [Service Well extensions](https://github.com/servicewell/flc-engine/blob/39e1063af07a0a9efa3510d8830ec4d44988de0b/src/Microsoft.Health.Fhir.Liquid.Converter/Filters/LiquidBindings.cs) include `is_nan` for nonnumeric values and `fhir_terminology_client` for [FHIR Terminology Services](https://github.com/servicewell/flc-engine/blob/d027467d687b339fbea992429db2a2746a031c1d/docs/FHIR-Terminology-Services.md). Use a trusted base and a supported relative GET request with up to two pre-encoded values. FLC MCP blocks these network calls. The historical `is_na_n` spelling retains its original parsing behavior.

## FHIR Terminology Services

Start with local code tables. YAML declarations do not install terminology packages or run live validation. For remote lookups use an approved FHIR server that supports your GET operation and terminology version. SNOMED CT is a terminology. Its system identifier is separate from the server URL. Never send confidential input to an external service.

**Live FHIR Terminology Services interoperability testing** remains outstanding. The bundled Engine was tested against a controlled loopback endpoint.

## Optional Companion Tools

| Goal | What to use |
| --- | --- |
| Author FSH or convert manually between FHIR JSON and FSH | For IG development, we recommend HL7’s [FSH Language Support](https://marketplace.visualstudio.com/items?itemName=FHIR-Shorthand.vscode-fsh) (`FHIR-Shorthand.vscode-fsh`). Its context menu provides **FHIR to FSH** and **FSH to FHIR JSON**. |
| Review or add a FHIR JSON example | With an external GoFSH CLI, choose **FLC: Convert to FSH** for a preview or **FLC: Add as an example** for original JSON and review FSH. Read the security note below before enabling this. |
| Give a coding assistant project guidance | Six **Agent Skills** (1.0.2) are bundled for optional use. In Explorer, choose **AI Assistance → Install Skills**, review the preview and apply only the changes you want. |
| Run transformations from an MCP client | FLC MCP is a separate, optional local stdio tool. Its unpublished preview uses synthetic examples. Configure a reviewed installation explicitly. |

IG setup adds a [native VS Code recommendation](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_workspace-recommended-extensions) to `.vscode/extensions.json` for a folder or `extensions.recommendations` in the selected `.code-workspace` file. Open Extensions and search for `@recommended` to decide what to install. FLC respects existing recommendations and opt-outs. Generic workspace creation adds no FHIR recommendation. FLC never installs companion extensions or executables automatically.

**GoFSH security note.** On 16 December 2026, a separate npm production audit of GoFSH 2.6.1 reported seven affected packages, including high-severity findings in `tar` and `fhir-package-loader`. We do not recommend installing this version. GoFSH can contact package servers and process downloaded archives. Review the [archive extraction advisory](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4), the audit of your chosen installation and your package sources. Leave automation disabled unless you have an approved CLI. Use synthetic data.

See [AI Assistance](AI-ASSISTANCE.md) for optional Skills and project instructions.

### Generate examples for an IG

For this workflow, use only a separately reviewed [GoFSH CLI](https://fshschool.org/docs/gofsh/running/) on the extension host. Choose its absolute path outside your workspace in the **User** setting `vscode-fhir-liquid-converter.gofshPath`. If empty, FLC searches the host PATH. Windows npm installations can use `gofsh.cmd` with Node.js on PATH. Restart VS Code after changing PATH. Workspace configuration cannot choose the executable.

Open a saved FHIR `.json` result (not `.jsonc`) in a trusted local workspace. Opening the file, including in a diff editor, starts FLC even when the workspace has no Liquid templates or configuration. Right-click the result in the editor or Explorer. Both actions appear immediately and stay greyed out until FLC verifies GoFSH. If the menu is already open, reopen it after the check. You can also run the commands from the Command Palette once enabled.

- **FLC: Convert to FSH** opens an untitled editor. It needs no IG mapping and leaves the project unchanged.
- **FLC: Add as an example** suggests a file name. Confirm or edit it to save the example and add a mapping to `flc-config.yaml` in the first workspace folder. Use a synthetic resource. For a result created in this session, FLC remembers the transformation input. For a directly selected resource, it maps the selected JSON file. Keep that input in the project.

For example, confirming `Patient-synthetic` creates two files for the pull request.

| File | Purpose |
| --- | --- |
| `input/examples/Patient-synthetic.json` | Exact bytes from the result. Run the project's `_genonce` script and inspect `output/qa.html` for validation results. |
| `review/fsh/Patient-synthetic.fsh` | A readable rendering for review. Keep it outside [SUSHI's input folder](https://fshschool.org/docs/sushi/project/) so it cannot produce a second instance. GoFSH may change how values are represented. |

If GoFSH fails on the resource, FLC saves the original JSON and warns when the review file is missing or stale. Fix the transformation and regenerate before relying on the FSH diff. The command checks for the same top-level resource type and ID in other JSON files directly in `input/examples` and `input/resources`. Review existing FSH definitions and custom IG resource folders separately.

FLC creates this mapping on first use and reuses it on subsequent runs. The first run refuses to replace unrelated files. A new configuration defaults to manual generation. An existing `autoGenerateOnTransform` setting applies to new mappings as well.

```yaml
includeInIG:
  examples:
    enabled: true
    autoGenerateOnTransform: false
    generateExampleFrom:
      - input: input/flc/sampledata/ExamplePatient.json
        exampleName: Patient-synthetic
```

#### Existing FSH-only mappings

Mappings with `output` keep their existing behavior and command ID. To move one to JSON validation, move its previous FSH instance out of `input/fsh` and replace `output` with `exampleName` as shown above. Check that the same instance is defined only once. FLC does not migrate or delete existing examples automatically.

See [the full example](flc-config.example.yaml) for the FSH-only configuration.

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

Set `autoGenerateOnTransform` to `true` to create or replace `input/fsh/examples/Example-Patient.fsh` after a successful single conversion of the mapped input to FHIR JSON. Keep it `false` to generate only on request. Each output must be a workspace `.fsh` file. **FLC: Add as an example** (`vscode-fhir-liquid-converter.convertFhirToFsh`) regenerates that mapped FSH file. Save pending edits first.

Use a dedicated path for each generated example. Keep the parent folders stable during generation, especially on Windows and macOS. See [directory and concurrent write limitations](AI-ASSISTANCE.md). Creating a new example requires a filesystem that supports hard links. This protects a file created by another writer during generation. FLC can replace a saved file that was already there when the command started. If it detects a new, changed or deleted target during generation, it skips the write. Review your edits before running the command again.

FLC passes one resource to GoFSH in a temporary directory, then removes the directory. GoFSH can use its own FHIR cache and contact package servers. Use synthetic data and trusted tools and packages. If FLC cannot verify GoFSH, the actions stay greyed out and the FHIR result remains available. FLC offers setup guidance once per workspace when you view a saved FHIR JSON resource or an automatic FSH example is skipped. Choose **Open GoFSH setting** or **View setup guide**. FSH Language Support is optional and does not provide the GoFSH CLI.

## Batch conversion

Select a template, then right-click the input folder and choose **Batch convert folder**. Batch output goes to `input/resources/` in the workspace. Review changes before committing. Normalization can also rewrite the generated block in `sushi-config.yaml`.

## Validate against FHIR R4 profiles

1. Put the Implementation Guide packages that define the profiles, and their required packages, in the local FHIR package cache.
2. Include the canonical profile URL in `meta.profile` in the generated resource.
3. Choose **With profile validation** in the conversion menu. The bundled engine uses Firely to resolve profiles and validate the output against the local cache.

Check diagnostics for skipped resources, especially if `meta.profile` is missing. Passing local checks does not establish terminology or IG conformance. Run your IG QA workflow as well.

Set `vscode-fhir-liquid-converter.fhirCacheFolder` if you use a custom cache directory. Leave it empty to use the default FHIR cache.

## Settings

| Setting | Purpose |
| --- | --- |
| `vscode-fhir-liquid-converter.gofshPath` | Optional absolute CLI path. Set this in User settings on the extension host. |
| `vscode-fhir-liquid-converter.engineFolderPath` | Override the bundled engine directory in a trusted workspace. |
| `vscode-fhir-liquid-converter.templateFolder` | Set the template root. The default is `input/flc/templates`. |
| `vscode-fhir-liquid-converter.resultFolder` | Set the individual result directory. The default is `flc-generated`. |
| `vscode-fhir-liquid-converter.fhirCacheFolder` | Set the local FHIR package cache for profile validation. |

## Report a problem or contribute

[Report an extension bug or propose a change](https://github.com/servicewell/flc-vscode/issues) with your extension version, OS, VS Code version and a minimal synthetic example. Keep clinical data, credentials and sensitive logs out of reports. Send vulnerabilities privately to **security@servicewell.se**.

## Build the VSIX from source

Contributors can follow the [build and verification guide](BUILDING.md). The SDK, npm and build tools are only needed to build from source.

## Licenses

Service Well AB maintains FLC for VS Code. It builds on the [Microsoft FHIR Converter VS Code extension](https://github.com/microsoft/vscode-azurehealthcareapis-tools/tree/main/FHIR-Converter).

Service Well AB modifications use [Apache-2.0](LICENSE). The original Microsoft code uses [MIT](LICENSE-MICROSOFT). [Third-party notices](THIRD-PARTY-NOTICES.txt) include Firely and the other dependencies redistributed with the VSIX.
