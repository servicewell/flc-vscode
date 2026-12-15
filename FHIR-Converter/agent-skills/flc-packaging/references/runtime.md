# Versioned package and API checks

## FLC CLI 1.0

Follow the [Engine migration guide](https://github.com/servicewell/flc-engine/blob/a9b1c89780b98cad273bcc53db13e9a21467a5fc/docs/CLI-migration.md). Confirm the package digest and exact map version with the host. Review the selected Library, then use an approved directory containing its metadata, templates and local resources. Reject a missing or ambiguous version. The standard CLI does no import, listing, package resolution or persistence.

```sh
flc convert -d input/flc/templates -r patient -n input/flc/sampledata/patient.json -f flc-generated/patient.json --RawOutputOnly true
```

Check exit status, parsed output and rejection behavior. Compare against direct conversion of the same synthetic source. Do not execute untrusted packages.

## FLC Server

Check the [Server repository](https://github.com/servicewell/flc-server) and the approved deployment contract. An earlier FLC Server contract uses `POST /fhir/StructureMap/$transform` with the canonical and version in URL query parameter `source`. Send the raw source payload with its content type. The synthetic JSON route returned a FHIR JSON resource. Verify paths, supported media types and authentication with the actual deployment before using it. Other products and releases may expose different conversion APIs.

```sh
MAP='https://example.invalid/fhir/StructureMap/patient|0.1.0'
curl --fail-with-body --url-query "source=$MAP" \
  -H 'Content-Type: application/json' -H 'Accept: application/json' \
  --data-binary @input/flc/sampledata/patient.json \
  "$FLC_BASE/fhir/StructureMap/\$transform"
```

Use the approved package-loading process to make the mapping available to the test server. In the verified server fixture, `POST /fhir/$x-load-package` accepted the reviewed FHIR IG tarball as `application/gzip` and returned an `OperationOutcome`. Confirm that the package installed successfully, then compare the parsed response with the direct CLI result and expected resource. Exercise an unavailable version on the test server to confirm it cannot silently resolve a different version.
