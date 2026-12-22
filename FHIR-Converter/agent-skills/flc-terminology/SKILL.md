---
name: flc-terminology
description: Implement and test terminology mappings in FLC Liquid using local code tables or a verified FHIR terminology service. Use for get_property, ConceptMap, and external terminology dependencies.
license: Apache-2.0
metadata:
  author: Service Well AB
  version: "1.0.1"
---

# Map terminology in FLC

- Establish source system, code type, target system, target value set and policy for unmapped codes. Obtain semantic mappings from the project. Treat raw numeric IDs or display strings as source data until a code system is verified.
- For deterministic offline mappings, use the converter's `CodeSystem/CodeSystem.json` or `ValueSet/ValueSet.json` convention. These files contain a `Mapping` object and converter-defined table names. Match casing inside the archive and project. The files are separate from FHIR CodeSystem and ValueSet resources.
- `{{ msg.code | get_property: 'CodeSystem/example', 'code' | to_json_string }}` looks up a table and property. The checked implementation tries an exact code, then `__default__`. If the property stays unresolved, code and display fall back to the original input. Other properties can yield nil. Cover exact, default, unknown and absent input separately, and enforce the target's unknown-code policy explicitly.
- Start with local tables. In the corrected Engine and CLI 1.0.0 candidate, `fhir_terminology_client` accepts a trusted base and a reviewed relative GET request. Prefer a fixed request. For one or two positional values use `[p0]` and then `[p1]` with pre-encoded components. Earlier binding failures can now send requests. Review the resolved URI and network policy before running. Never derive the host from input. Use synthetic values and verify the actual service, authentication, encoding and responses. No automatic provisioning or verified Ontoserver integration is assumed. FLC MCP blocks network terminology. See the [Liquid Language Reference](https://github.com/servicewell/flc-engine/blob/ca799712ba2b61e07fa3787606493f53fc7705ed/docs/Liquid-Language-Reference.md) · [JSON index for assistants](https://raw.githubusercontent.com/servicewell/flc-engine/ca799712ba2b61e07fa3787606493f53fc7705ed/docs/liquid-reference.json).
- Use a FHIR ConceptMap for governed semantics and the base IG's external terminology dependency extension when applicable. It records the dependency package, version and resource URI. Check how the target server resolves these artifacts. Declaring a dependency in FSH or YAML alone does not provision its resources.

Sources: [local map lookup](https://github.com/servicewell/flc-engine/blob/public/main/src/Microsoft.Health.Fhir.Liquid.Converter/Filters/GeneralFilters.cs), [terminology GET filter](https://github.com/servicewell/flc-engine/blob/public/main/src/Microsoft.Health.Fhir.Liquid.Converter/Filters/FhirTerminologyServiceFilters.cs), [base IG extensions](https://github.com/servicewell/flc.fhir.base/tree/main/input/fsh/extensions).
