# Marketplace release checklist

**Publication is on hold.** Preserve [the distribution hold in PR #14](https://github.com/servicewell/flc-vscode/pull/14). Clear archived editor, Engine and Skills rights, and resolve the human review of generated-file overwrites and case aliases. The existing logo approval applies to the documented icon and listing.

## Administrator settings

1. Preserve existing rules and review changes to the workflow and release tooling. Keep the Trusted Publishing policy bound to `servicewell/flc-vscode`, `publish.yml` and `marketplace-production`. Confirm the [Marketplace policy](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) for publisher `servicewell` and extension `vscode-fhir-liquid-converter`.
2. In **Settings → Environments → marketplace-production**, require independent human reviewers, enable **Prevent self-review** and disable administrator bypass. Select only the exact protected branch `public/main` with one branch rule and no tags. The workflow checks these settings before staging and again after approval.
3. In **Settings → Secrets and variables → Actions → Variables**, use repository variables only. Leave `FLC_RELEASE` unset until the rights holder and release authority have approved distribution, including access to the staged Actions artifact. `FLC_RELEASE` is the only required repository variable. No environment variables or publishing secrets need manual configuration. GitHub supplies the job token and OIDC runtime values.

## Release record

MCP is optional. No MCP download, public repository, standalone Skills release or prior NuGet publication is required. Review this VSIX’s embedded Engine, CLI and vendored Skills independently. The isolated publisher lock pins `@vscode/vsce` 4.1.1 and overrides `minimatch` to 11.0.13 for the advisory fix. Review both together when upgrading. The packaging CLI never authenticates.

Set `FLC_RELEASE` to **one** JSON object for the selected target. Replace every placeholder. Use lowercase hexadecimal for SHA values. Record IDs must be 3–100 characters, begin with a letter or digit and use only ASCII letters, digits, dot, underscore, slash or hyphen. Use distinct `rights` and `release` IDs. Keep records private and confirm the underlying approvals independently. The workflow checks the references only.

### Target `vscode`

```json
{
  "owner": "servicewell",
  "file": "vscode-fhir-liquid-converter-1.5.0.vsix",
  "sha": "<approved 40-character commit SHA>",
  "rights": "<rights record ID>",
  "release": "<release record ID>",
  "components": {
    "engineNet10": "<net10.0 Engine DLL SHA-256>",
    "cli": "<CLI payload SHA-256>",
    "skills": "<Skills payload SHA-256>"
  }
}
```

## Release procedure

Use the verification-only summary and [Test-Components.ps1](Test-Components.ps1) to independently reproduce each approved digest. The Engine values hash the raw framework-specific DLLs. The CLI digest covers the 56 installed runtime files, including its Engine, excluding NuGet’s launcher metadata. The Skills digest covers the six Skill documents and two references. For each tree, sort relative archive paths by ordinal value and hash the UTF-8 lines `<lowercase SHA-256>  <relative path>` joined by LF without a final newline. Record reviewed values for this build. Never copy values from another build on version alone. The workflow compares the actual components before staging and again on the checksum-approved download before authentication.

1. Run [verify.yml](../workflows/verify.yml) manually on the approved `public/main` tip. Require full success. Use [publish.yml](../workflows/publish.yml) with the default `target=verify` to inspect packaging and checksums without uploading artifacts or requesting OIDC. Review dependency hashes, file lists and licenses. Confirm Engine `805b67334f88784dababa3b5be99415a9c89eeab` and Skills `cffd35d0c3d61986839f7a16128eb3c6c73f17d2` against a fresh rights review. Prior artifact approvals do not cover this build.
2. Only after authorization, set the record and dispatch `publish.yml` on that same tip with the selected target. A separate [deployment reviewer](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments) must inspect the staged file, compute its SHA-256, check both approvals and submit the exact comment `approve <filename> <lowercase-sha256>`. Reject any mismatch.
3. The publishing job checks the reviewed bytes again and publishes without rebuilding. Start a fresh dispatch if a run fails or the three-day artifact expires. Verify the registry identity and contents, record the run, revision and checksums, and clear `FLC_RELEASE` after the release.

Offline checks use `node --test .github/release/gate.test.mjs` and `actionlint .github/workflows/publish.yml`.
