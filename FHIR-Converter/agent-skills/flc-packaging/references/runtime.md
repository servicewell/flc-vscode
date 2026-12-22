# Versioned package and API checks

## FLC CLI 1.0

Follow the [Engine migration guide](https://github.com/servicewell/flc-engine/blob/ec2c607330f96ec066b9639ffef8475a986ad17a/docs/CLI-migration.md). Confirm the package digest and exact map version with the host. Review the selected Library, then use an approved directory containing its metadata, templates and local resources. Reject a missing or ambiguous version. The standard CLI does no import, listing, package resolution or persistence.

```sh
flc convert -d input/flc/templates -r patient -n input/flc/sampledata/patient.json -f flc-generated/patient.json --RawOutputOnly true
```

Check exit status, parsed output and rejection behavior. Compare against direct conversion of the same synthetic source. Do not execute untrusted packages.

## Optional host verification

Use the approved deployment contract and a test environment. Confirm authentication, media types, exact mapping version and digest before sending synthetic fixtures. Compare parsed results with the CLI and reject unavailable versions. No server API or registry is included in these Skills.
