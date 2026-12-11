---
name: flc-terminology
description: Implement and test terminology mappings in FLC Liquid using local code tables or a verified FHIR terminology service. Use for get_property, ConceptMap, and external terminology dependencies.
license: Apache-2.0
metadata:
  author: Service Well AB
  version: "1.0.0"
---

# Map terminology in FLC

- Establish source system, code type, target system, target value set and policy for unmapped codes. Obtain semantic mappings from the project. Treat raw numeric IDs or display strings as source data until a code system is verified.
- For deterministic offline mappings, use the converter's `CodeSystem/CodeSystem.json` or `ValueSet/ValueSet.json` convention. These files contain a `Mapping` object and converter-defined table names. Match casing inside the archive and project. The files are separate from FHIR CodeSystem and ValueSet resources.
- `{{ msg.code | get_property: 'CodeSystem/example', 'code' | to_json_string }}` looks up a table and property. The checked implementation tries an exact code, then `__default__`. If the property stays unresolved, code and display fall back to the original input. Other properties can yield nil. Cover exact, default, unknown and absent input separately, and enforce the target's unknown-code policy explicitly.
- Service Well builds that register `fhir_terminology_client` can call a supported FHIR GET operation through the configured terminology base. The filter takes the server URL as its input, a relative request string and optional substitution values for `[p0]`, `[p1]`, etc. Substitution is string replacement. Use correctly encoded query parameters and inspect the returned FHIR response, including success, multiple matches and no match. Use an approved test service and synthetic values. Confirm the release actually exposes the filter before depending on it.
- Use a FHIR ConceptMap for governed semantics and the base IG's external terminology dependency extension when applicable. It records the dependency package, version and resource URI. Check how the target server resolves these artifacts. Declaring a dependency in FSH or YAML alone does not provision its resources.

Sources: [local map lookup](https://github.com/servicewell/FHIR-Liquid-Converter/blob/public/main/src/Microsoft.Health.Fhir.Liquid.Converter/Filters/GeneralFilters.cs), [terminology GET filter](https://github.com/servicewell/FHIR-Liquid-Converter/blob/public/main/src/Microsoft.Health.Fhir.Liquid.Converter/Filters/FhirTerminologyServiceFilters.cs), [base IG extensions](https://github.com/servicewell/flc.fhir.base/tree/main/input/fsh/extensions).
