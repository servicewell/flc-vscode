# FLC Engine 1.0.0 for mapping authors

[Liquid Language Reference](https://github.com/servicewell/flc-engine/blob/4ad9288ed68e95af1654bc9ea82950e163264681/docs/Liquid-Language-Reference.md) · [JSON index for assistants](https://raw.githubusercontent.com/servicewell/flc-engine/4ad9288ed68e95af1654bc9ea82950e163264681/docs/liquid-reference.json)

Start with the input contract and a synthetic fixture. Inspect the parsed shape of `msg` and select the relevant input processor. Render JSON, check escaping and optional fields, then verify FHIR output separately. XML input and FHIR XML output are distinct choices.

Look up each filter in the index before generating code. Check its origin, example and limits in the shared guide. Use local terminology tables first. Never send input to a network service without explicit authorization. A CLI example does not establish support in a restricted MCP session.
