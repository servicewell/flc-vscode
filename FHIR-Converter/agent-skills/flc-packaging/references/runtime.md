# Versioned package and API checks

## CLI package round trip

Run these commands from an isolated test project with a local package store. Check the installed CLI's help first. Recent Service Well builds include the package verbs. The examined CLI uses a SQLite fallback under the current directory when no package-management settings are supplied. Check settings so imports go to a test store.

```sh
MAP='https://example.invalid/fhir/StructureMap/patient|0.1.0'
flc import-package output/package.tgz -d .flc-test/packages
flc list-packages
flc validate-package -n "$MAP"
flc flc-convert -m "$MAP" -n input/flc/sampledata/patient.json -f flc-generated/patient-package.json --RawOutputOnly true
```

Inspect the import result and parsed FHIR output as well as the exit status. The checked package resolver loads templates and `metadata.json` from the Library's extracted folder. The checked extractor selects a single Library for the package, so use one Library per package unless you have tested multi-Library support in your release. Check `validate-package --help` for lookup options by StructureMap or ImplementationGuide canonical.

## FLC Server

A verified Service Well FLC Server contract uses `POST /fhir/StructureMap/$transform` with the canonical and version in URL query parameter `source`. Send the raw source payload with its content type. The synthetic JSON route returned a FHIR JSON resource. Verify paths, supported media types and authentication with the actual deployment before using it. Other products and releases may expose different conversion APIs.

```sh
curl --fail-with-body --url-query "source=$MAP" \
  -H 'Content-Type: application/json' -H 'Accept: application/json' \
  --data-binary @input/flc/sampledata/patient.json \
  "$FLC_BASE/fhir/StructureMap/\$transform"
```

Use the approved package-loading process to make the mapping available to the test server. In the verified server fixture, `POST /fhir/$x-load-package` accepted the reviewed FHIR IG tarball as `application/gzip` and returned an `OperationOutcome`. Confirm that the package installed successfully, then compare the parsed response with the direct CLI result and expected resource. Exercise an unavailable version on the test server to confirm it cannot silently resolve a different version.
