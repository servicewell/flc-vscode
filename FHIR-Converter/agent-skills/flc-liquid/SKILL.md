---
name: flc-liquid
description: Author or debug FLC DotLiquid templates for JSON, XML, HL7v2, C-CDA or FHIR inputs. Use for msg access, includes, converter filters and tags, JSON escaping, output formats, or optional fields.
license: Apache-2.0
metadata:
  author: Service Well AB
  version: "1.0.2"
---

# Write FLC Liquid

[Liquid Language Reference](https://github.com/servicewell/flc-engine/blob/d027467d687b339fbea992429db2a2746a031c1d/docs/Liquid-Language-Reference.md) · [JSON index for assistants](https://raw.githubusercontent.com/servicewell/flc-engine/d027467d687b339fbea992429db2a2746a031c1d/docs/liquid-reference.json)

Check syntax and host restrictions before proposing a mapping. Use `is_nan` for nonnumeric input in the corrected 1.0.0 candidate. Test empty, missing, nonfinite and locale-specific strings. Preserve historical `is_na_n` where a mapping relies on it. Earlier builds could pass the input through unchanged for `is_nan`.

- Read the source contract, `metadata.json` and an actual synthetic fixture first. Input is bound to `msg`. For JSON use `msg.patient.id`, `msg["key with spaces"]`, and `for row in msg.rows`. Preserve arrays, Boolean types and numeric types from the contract. XML, C-CDA and HL7v2 expose different parsed shapes.
- Use standard Liquid `assign`, `if`, `for`, `capture`, `include`, `slice` and `default` where supported by DotLiquid. Treat `nil`, a blank string, zero and `false` deliberately. Use explicit Boolean checks when `false` is meaningful and guard optional fields before emitting their entire JSON property.
- For a present JSON string, write `"family": {{ msg.family | to_json_string }}`. The converter filter supplies the quotes and escapes the value. Inspect the raw rendered text if it fails to parse. The filter produces no text for null, so omit the optional field or explicitly emit the literal `null` if your target contract allows it.
- Put JSON commas between fields or emitted items. A conditional loop may skip the first or last item, so use an emitted-item flag when necessary. Use the converter output formatter for FHIR XML when the installed CLI supports it. See [FLC extensions and formats](references/engine.md).
- Keep disk filenames case-exact and reference Liquid templates using extensionless logical keys. For example, `patient.liquid` is `patient` in `convert -r patient`. Preserve the convention for nested snippets and inspect how the root template's parent path affects lookup. The FLC StructureMap extension stores the filename **with** `.liquid`.

For versioned records, select the record matching the source's explicit current-record key. Define the no-match and duplicate-key behavior from the source contract and cover it in fixtures. Confirm masking, terminology and date rules with the project. Test source values with quotes, backslashes, newlines and absent optional fields. See `flc-testing`.
