# FLC Engine 1.0.0 for mapping authors

[Liquid Language Reference](https://github.com/servicewell/flc-engine/blob/d027467d687b339fbea992429db2a2746a031c1d/docs/Liquid-Language-Reference.md) · [JSON index for assistants](https://raw.githubusercontent.com/servicewell/flc-engine/d027467d687b339fbea992429db2a2746a031c1d/docs/liquid-reference.json)

Start with the input contract and a synthetic fixture. Inspect the parsed shape of `msg` and select the relevant input processor. Render JSON, check escaping and optional fields, then verify FHIR output separately. XML input and FHIR XML output are distinct choices.

Use `is_nan` to detect missing, nonnumeric or nonfinite values. Decimal strings use a point and no grouping. The historical `is_na_n` returns the original parser result and is a different test.

Look up each filter in the index before generating code. Check its origin, example and limits in the shared guide. Use local terminology tables first. Never send input to a network service without explicit authorization. A CLI example does not establish support in a restricted MCP session.
