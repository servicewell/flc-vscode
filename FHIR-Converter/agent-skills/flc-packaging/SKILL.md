---
name: flc-packaging
description: Build, inspect and exercise versioned FLC mapping IG packages. Use for SUSHI and IG Publisher, file-based CLI checks, mapping publication or FLC Server transformation API checks.
license: Apache-2.0
metadata:
  author: Service Well AB
  version: "1.0.1"
---

# Package a versioned FLC mapping

1. Verify the selected SUSHI version, IG Publisher, FHIR version and pinned base IG dependency. Run the project build. For an FLC IG like the base example, run `sushi build .` and the project's IG Publisher wrapper, or `java -jar /path/to/publisher.jar -ig ig.ini`. SUSHI produces resources for the publisher. Inspect the Publisher's validation results and `output/package.tgz`.
2. List the archive with `tar -tzf output/package.tgz`. Verify `package/package.json`, the ImplementationGuide, StructureMap and Library resources. Check their canonical URLs, package and resource versions, and the Library's decoded attachments. Ensure the map can resolve its template, metadata and any included artifacts on a case-sensitive filesystem.
3. Have the host resolve the exact `url|version` to a reviewed directory and entry template. Test those files with `flc convert`. Use [versioned package and API checks](references/runtime.md).
4. For requested publication, use the project's approved FHIR package registry or release pipeline. Review the package manifest and hash, the map's canonical/version and synthetic smoke tests before promotion. Preserve prior released versions and pin the version at the consumer. FLC Server owns package administration. The file-based CLI has no store or OCI commands.

Sources: [FLC base IG and publisher configuration](https://github.com/servicewell/flc.fhir.base), [FLC CLI implementation](https://github.com/servicewell/flc-engine/tree/public/main/src/Microsoft.Health.Fhir.Liquid.Converter.Tool).
