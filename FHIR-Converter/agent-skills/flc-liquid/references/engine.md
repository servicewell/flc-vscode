# DotLiquid engine reference

## Extension filters and tags

FLC inherits converter filters from Microsoft FHIR Converter and adds Service Well features. Use snake_case names in the checked DotLiquid engine. The effective list comes from the chosen release's `BaseProcessor`, `Filters`, `FlcFilters` and `TemplateUtility`. Check repository tests and render a small fixture before relying on a version-dependent filter.

| Purpose | Examples |
|---|---|
| JSON and text | `to_json_string`, `evaluate` (select a JSON path from JSON text as a scalar), `get_object` (select a token as text from JSON text; guard missing paths), `base64_encode`, `base64_decode` |
| FHIR ID and date | `generate_uuid` (deterministic for identical input), `generate_id_input`, `add_hyphens_date`, `format_as_date_time` |
| HL7v2 segment access | `get_first_segments`, `get_segment_lists`, `get_related_segment_list`, `get_parent_segment`, `has_segments`, `split_data_by_segments` |
| Collection and terminology | `to_array`, `batch_render`, `batch_render_parallel`, `get_property` |
| Service Well terminology | `fhir_terminology_client` (HTTP GET to a FHIR service; use the terminology skill before calling it) |

`evaluate` is also a custom tag. For example, `{% evaluate bundleId using 'ID/Bundle' Data: msg %}` renders a named snippet with `Data` bound to `msg` and assigns its trimmed output to `bundleId`. `mergeDiff` and `validate` are also registered custom tags. Read `docs/Filters-and-Tags.md` and the renderer tests for their grammar and behavior. Standard Liquid does not provide these tags or the converter-specific filters. Verify any proposed function or filter against the actual engine, including compatibility differences from Shopify, LiquidJS, and the IG Publisher's narrative Liquid.

`escape_special_chars` handles HL7v2 escape sequences. For JSON string values use `to_json_string`. DotLiquid's standard `escape` HTML-escapes special characters.

## Loading and formats

- `include` is a Liquid tag. FLC's template provider resolves extensionless keys by logical path, with slash-separated paths and a convention of stripping the leading underscore after a directory separator. For example, follow the shipped pattern `{% include 'Resource/Patient' … %}` for `Resource/_Patient.liquid`. Prefer a working example from the same selected template root.
- `XmlLeafing` and `XmlAlwaysArray` select XML input parsing. Inspect an XML converter fixture or parser tests for the root name, namespaces, attributes and array shape. Test one and many occurrences, including an absent element. C-CDA has its own processor.
- For JSON and XML FHIR output, render FHIR JSON in the template. Use the CLI's `-s xml` option on a version that advertises it to serialize the parsed FHIR resource as FHIR XML. Test both representations for the same resource ID, values and cardinalities. Some newer `convert` builds advertise `text` in addition to JSON and XML. Verify that mode with a fixture before using it for arbitrary text or rendered non-FHIR XML.

Sources: [converter filter/tag reference](https://github.com/servicewell/FHIR-Liquid-Converter/blob/public/main/docs/Filters-and-Tags.md), [converter sources and tests](https://github.com/servicewell/FHIR-Liquid-Converter/tree/public/main/src), [XML fixtures](https://github.com/servicewell/FHIR-Liquid-Converter/tree/public/main/data/Templates/XML).
