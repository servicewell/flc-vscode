## 1.5.0

- Check templates that use `is_nan`. It now returns a Boolean for nonnumeric or nonfinite input. The historical `is_na_n` keeps its previous behavior.
- Review network permissions before running existing templates. The bundled Engine now binds one or two pre-encoded values to a relative terminology GET request. Previous argument failures can become outbound calls.

- Remove the Marketplace Preview designation for FLC for VS Code 1.5.0. FLC MCP remains a separate Developer Preview.
- Use the shared Liquid Language Reference, a synthetic first conversion and clearer boundaries for local profile checks and terminology.
- Use the FLC display name in the Output channel. List Programming Languages and Linters. Center the original artwork on a transparent square.

- Preview FSH from saved FHIR JSON and set up IG examples from the result menu. New examples keep the original JSON for validation and a separate FSH file for review.
- Show both FSH actions while FLC checks GoFSH. Offer setup help once per workspace if GoFSH is unavailable when viewing FHIR JSON.
- Add native workspace recommendations during explicit IG setup.
- Recommend HL7 FSH Language Support for manual conversions. Keep the existing FLC command ID for mapped IG examples with the optional GoFSH CLI. Remove bundled GoFSH, SQL.js and WASM.
- Preserve the approved Service Well icon and correct the historical GitHub Octicons attribution.
- Bundle six FLC Agent Skills at version 1.0.2 for Copilot, Claude Code and Codex.
- Add the AI Assistance view for previewing and installing Skills, inspecting versions and refreshing project context.
- Adopt the audited, file-only FLC CLI 1.0.0 for JSON and XML. The extension host requires .NET 10.0.16 or a newer 10.0 patch. The consuming host handles package administration.

## 1.4.3
### Updated
* FHIR Converter Engine - v5.1.0.

## 1.4.2
### Added
* Support for more filters such as split_data_by_segments.

### Updated
* FHIR Converter Engine - v4.5.0.
  
## 1.4.1
### Added
* Support for converting data from JSON to FHIR with liquid templates

## 1.4.0
### Added
* Support for macOS.
* Feature to detect and create metadata.json file when converting data

### Updated
* Keyboard shortcuts of pulling sample data and Microsoft templates.
* FHIR Converter Engine - v4.2.0.

## 1.3.0
### Added
* Support for converting data from C-CDA to FHIR with liquid templates

### Updated
* FHIR Converter Engine - v4.0.
* Commands for pulling templates and sample data published by Microsoft (support Hl7v2 and C-CDA).

## 1.2.1
### Added
* Activation event when the workspace contains liquid files.

### Updated
* FHIR Converter Engine - v3.5.1.

## 1.2.0
### Added
* Ability to pull a specific version of the Microsoft published templates.
* Diagnostic for unused data segments in the FHIR results.

### Updated
* FHIR Converter Engine - v3.3.2.

## 1.1.0
### Added
* Support for template management using Azure Container Registry (login, logout, pull, and push).
* Commands for pulling templates and sample data published by Microsoft.
* Extension icon.
* Telemetry.

### Updated
* FHIR Converter Engine - v3.1.2.

## 1.0.0
### Added
* Support for converting data from Hl7v2 to FHIR with liquid templates (FHIR Converter Engine - v3.0).
* Support for templates and data editing.
* Support for differential view of the conversion results.
