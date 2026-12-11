---
name: flc-project-setup
description: Initialize or orient a FHIR Liquid Converter (FLC) transformation project. Use when choosing the source format, configuring metadata.json, locating the converter, or setting up an FLC implementation guide.
license: Apache-2.0
metadata:
  author: Service Well AB
  version: "1.0.0"
---

# Set up an FLC project

1. Inspect the project's instructions, `flc-config.yaml`, `sushi-config.yaml`, `ig.ini`, and existing build scripts where present. Check the installed FLC CLI with `--version` and `convert --help`. Extension, engine, IG and map versions are separate.
2. Keep templates in `input/flc/templates/`, synthetic source examples in `input/flc/sampledata/`, and generated conversions in `flc-generated/`. Use lowercase directory names and case-exact filenames so the project works on Linux. An existing project may configure other paths.
3. Create `input/flc/templates/metadata.json` at the template root. Set `{"type":"json"}` for JSON. The CLI parses the `type` value case-insensitively. Inspect the build's supported source processors before selecting another value. The checked converter supports `Hl7v2`, `Ccda`, `Json`, `Fhir`, `XmlLeafing` and `XmlAlwaysArray` in standalone `convert`. Use a separate template root for each parser when a project has multiple input formats.
4. Start with one root `.liquid` file and a minimal source fixture. Run a direct CLI conversion before adding an IG. Load `flc-liquid` for authoring and `flc-testing` for the exact CLI invocation.
5. For a versioned FHIR IG, keep authored FSH in `input/fsh/`. Set a stable package ID, canonical, package version and FHIR release in `sushi-config.yaml`. Wire the Library and StructureMap using `flc-structuremap`, then build and import using `flc-packaging`.

The CLI can use a template directory and metadata directly. Treat `flc-config.yaml` as a project convention and verify which fields your tooling reads. The sample config in the FLC base IG documents planned fields alongside active project settings.

Open the project root in VS Code to use **Select as data**, **Select as template**, and **Convert data**. In the **AI Assistance** view, **Refresh Project Context** records which conventional paths exist. Inspect the actual source contract and synthetic inputs before choosing fields or inferring the meaning of source codes.
