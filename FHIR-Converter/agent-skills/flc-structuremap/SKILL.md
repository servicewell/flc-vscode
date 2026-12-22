---
name: flc-structuremap
description: Author or troubleshoot the FLC StructureMap and Library that bind a versioned FHIR IG mapping to its Liquid templates and attachments.
license: Apache-2.0
metadata:
  author: Service Well AB
  version: "1.0.1"
---

# Bind a mapping to an IG

The StructureMap describes a binding to a Liquid template. This workflow does not compile or execute FHIR Mapping Language (FML).

1. Determine the actual FLC profile and extension canonicals from the version of the base IG the project uses. Use its `FLCStructureMap` and `FLCLibrary` definitions. Look at a working StructureMap from the same release before creating an instance.
2. Give the map a stable `url` and an explicit `version`. Declare source and target structures, the source input `msg`, and the Liquid rule target. Place `FhirLiquidMap` on `StructureMap.group.rule.target`. Set `flcPackage` to the package ID, `flcPackageVersion` to the package version and `liquidTemplate` to the case-exact filename with `.liquid`. Use `flcLibrary` with the intended Library canonical and version when multiple Libraries could supply templates.
3. Package the Liquid file, its snippets and `metadata.json` in the Library. The FLC attachment folder structure extension records the folder path (for example `templates`) and logical filename. The base IG example uses `content.id = "ig-loader-ExamplePatient.liquid"` and the IG Publisher's `path-binary` parameter. The runtime depends on the built attachments, so inspect their `data` and decode a sample to verify it matches the source file. Carry along the CodeSystem/ValueSet mapping files if the template uses them.
4. Confirm the generated Library `url` and `version` match the reference and the final package contains the ImplementationGuide, StructureMap, Library and any referenced artifacts. Use `flc-packaging` to run a package round trip with the exact quoted `url|version`.

Copy the attachment extension URL and slice structure from the selected base profile. The FSH example uses project-specific package and Library references. Align those values with your own package and actual generated resources.

Sources: [FLC base IG artifacts](https://github.com/servicewell/flc.fhir.base/tree/main/input/fsh), [stateless archive helpers](https://github.com/servicewell/flc-engine/tree/public/main/src/FLC.PackageManagement).
