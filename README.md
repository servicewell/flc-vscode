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

See [IG example generation](FHIR-Converter/README.md#generate-examples-for-an-ig) for the mappings, trust requirements and executable path. The [AI Assistance guide](FHIR-Converter/AI-ASSISTANCE.md) explains how to preview and install the Skills.

## Development

See [Build and package the VSIX](FHIR-Converter/BUILDING.md) to build the extension from source. Use the [issue tracker](https://github.com/servicewell/flc-vscode/issues) to report bugs or discuss changes with a minimal synthetic example. Fork from `public/main`, link your issue in the pull request and include verification results. Report vulnerabilities privately to **security@servicewell.se**. See the [security policy](SECURITY.md).

## Licenses

Service Well AB maintains FLC for VS Code. It builds on the [Microsoft FHIR Converter VS Code extension](https://github.com/microsoft/vscode-azurehealthcareapis-tools/tree/main/FHIR-Converter).

Service Well AB modifications are licensed under [Apache-2.0](LICENSE). The original Microsoft code is licensed under [MIT](LICENSE-MICROSOFT). The [third-party notices](FHIR-Converter/THIRD-PARTY-NOTICES.txt) document the licenses and attributions for the dependencies redistributed in the VSIX.
