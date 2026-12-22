---
name: flc-testing
description: Execute FLC transformations with the CLI and check semantic outputs and synthetic edge cases. Use for raw conversions, FHIR validation, JSON and XML parity, and comparison with a transformation server.
license: Apache-2.0
metadata:
  author: Service Well AB
  version: "1.0.1"
---

# Test an FLC mapping

Use synthetic input. Distinguish CLI rendering, local profile validation and checks against an authorized host. An external terminology check needs its own evidence.

Use the installed executable or replace `flc` below with `dotnet /path/to/Microsoft.Health.Fhir.Liquid.Converter.Tool.dll`. Check `convert --help` for the exact flags supported by that build. Place output under an existing directory.

```sh
flc convert -d input/flc/templates -r patient -n input/flc/sampledata/patient.json -f flc-generated/patient.json --RawOutputOnly true
flc convert -d input/flc/templates -r patient -n input/flc/sampledata/patient.json -f flc-generated/patient.xml -s xml --RawOutputOnly true
```

Without raw-output mode, inspect the CLI's result envelope and status. Check exit status, inspect `.error` output and reject stale output from a previous run. For supported builds use `-u true` to enable FHIR profile validation with the declared dependencies available in the FHIR cache. Diagnose raw rendering, syntax, FHIR parsing and profile validation separately.

| Synthetic scenario | Assert |
|---|---|
| Minimal valid source | Resource type, stable ID, required fields and output types |
| Missing, null, empty string and false | The expected suppression or preservation for each value |
| Quotes, backslash, newline and non-ASCII text | Values round trip through a parser |
| Zero, one and several repeated elements | Count, order and absence of placeholder elements |
| Explicit current-record ID selects a later record | Only that record is mapped; missing or duplicate matches follow the defined contract |
| Known, default, unknown and absent terminology code | Exact expected coding system and value, or deliberate omission |
| Date-only, timestamp, invalid and absent date | FHIR precision and timezone policy match the source contract |
| Privacy flag where applicable | Sensitive fields remain suppressed according to the agreed rule |

Compare parsed values and cardinalities. Require explicit handling for missing clinical evidence. A successful conversion or skipped profile check does not establish semantic correctness. Test exact map resolution in the consuming host. Compare the same synthetic input through the deployment's transformation API when available. See `flc-packaging` for package import and API checks.
