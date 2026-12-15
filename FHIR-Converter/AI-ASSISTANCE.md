# FLC for VS Code AI Assistance

[The six Skills at version 1.0.1](https://github.com/servicewell/flc-mcp/tree/6adccce94b45487f9dd5998342f472e299f0da3b/skills) are maintained in flc-mcp. The extension includes a verified snapshot for offline use. To update the snapshot, run `node scripts/skills.js PATH_TO_CLEAN_FLC_MCP FULL_REVIEWED_COMMIT` from FHIR-Converter. Review the content and skills.lock.json together. Packaging checks every digest. Users can also install [Skills independently](https://github.com/servicewell/flc-mcp/tree/6adccce94b45487f9dd5998342f472e299f0da3b/skills).

The extension bundles six portable Agent Skills. They cover project setup, Liquid authoring, StructureMap and Library wiring, terminology, testing, and packaging. The Explorer's **AI Assistance** view shows the bundled versions and the installed versions for each open project folder.

## Install and update

1. Open a trusted project folder in VS Code. In **AI Assistance**, choose **Install Skills** and select a folder if the workspace has several.
2. Review the proposed paths and instruction changes in the preview editor. Select **Apply Changes** in the notification to write them.
3. Start a fresh session in your coding assistant from that project. Ask it to work on an FLC transformation or select the applicable skill using the assistant's skill picker.

| Assistant | Project skills | Project instructions |
|---|---|---|
| GitHub Copilot | `.github/skills/` | `.github/copilot-instructions.md` |
| Claude Code | `.claude/skills/` | `CLAUDE.md` |
| OpenAI Codex | `.agents/skills/` | `AGENTS.md` |

**View Skills** opens the versioned content and references shipped in the VSIX. **Update Skills** previews changes from the currently installed VSIX and can fill missing destinations. Install and update are local operations. The extension adds a small marked block to each native instructions file and preserves its existing text. It keeps existing block text, unrelated skills, and conflicting skill directories. A receipt in each installed skill records its version and file hashes. Changes to managed files, additional files and newer installed versions protect that directory from automated replacement. Review protected directories individually when the version list shows a conflict. The assistant must have native project skills enabled, where its client or organization makes that configurable.

If a document changes during installation, review the conflict before retrying. When another save prevents restoration, the error shows the path to the displaced file under `.flc-stage-*/previous`. Compare both versions and keep the edits you need. Updating existing documents requires a filesystem that supports hard links.

**Refresh Project Context** previews a new `.flc/ai-context.md` snapshot and adds missing links from the instruction files. The snapshot reports conventional paths and points the assistant to the current project configuration. A locally changed snapshot is protected. Commit the reviewed project-local files if your team wants to share the same skills and context.

Discovery paths are documented by [GitHub Copilot for VS Code](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference), [Claude Code](https://code.claude.com/docs/en/skills), and [Codex](https://learn.chatgpt.com/docs/build-skills).

## Maintain the bundled Skills

Edit `agent-skills/<skill>/SKILL.md` and the relative references that support it. Use [the Agent Skills specification](https://agentskills.io/specification). Increment that skill's `metadata.version` when its content changes. Keep engine-specific commands and functions tied to a tested converter build. The extension's NuGet engine pin, the extension version and each skill version are distinct.

Before creating a release, run `npm run test:ai-assistance`, build the VSIX and open the archive. Confirm that all six entrypoints and their reference files are present under `extension/agent-skills/`. Repeat the fresh-project assistant test when changing instructions that affect conversion or packaging.

## Verification for 1.5.0

- The OLUX reference mapping selected the intended current record from its synthetic input. With a quote and a backslash in the selected name, the original direct interpolation produced invalid JSON. A fresh Codex project used `to_json_string` from the installed Skill and preserved both characters through conversion.
- Codex CLI 0.174.0 loaded the project-local Skills and authored a synthetic R4 Patient transformation. Four cases covered a quoted name, an empty name, an explicit null and a missing name. JSON and XML preserved the expected identifier and Boolean values. Direct and versioned CLI package results agreed.
- The FLC Server test used a loopback instance with a fresh SQLite store. It accepted the SUSHI-derived synthetic package, returned HTTP 200 with matching Patient resources for all four inputs, and returned HTTP 400 for an unavailable map version.
- The VSIX includes the public NuGet engine `0.9.0-preview-build20260504.1`. Its CLI supports absolute or project-relative template roots, JSON and XML output, and versioned IG package commands. Where an older engine is configured, check its CLI help to confirm availability.
- Copilot and Claude Code installation paths were checked against their documentation. The live assistant test used Codex.

## Future Contribute Learning workflow

1. A developer selects a completed FLC task and asks the assistant to draft a proposal locally.
2. The proposal identifies the affected Skill and version, the gap or ambiguity, the converter and server versions, the expected behavior, and the synthetic reproduction with commands and results. Include a small suggested diff and references to upstream code or tests. Replace real input, credentials and deployment details before sharing it.
3. The developer reviews the proposal and chooses whether to submit it to the extension repository. A maintainer reproduces it, reviews the change for release-specific assumptions and portability, and decides whether to merge it.
4. An accepted change increments the affected Skill version and ships in a reviewed VSIX release. Assistants can draft proposals. Submission, merge and authoritative Skill publication require a human decision.

## Recover concurrent saves

An update checks the displaced document or entire Skill directory before and after publishing its replacement. A conflict stops the plan. If the original cannot safely be restored, the error shows its recovery path. Earlier changes may already be applied.

An editor can keep writing to the original even after a successful update. Replaced originals therefore stay in sibling `.flc-stage-*/previous` paths listed after the update. Close editors, compare the originals with current files and recover any late changes before removing those backup folders manually. They may contain local instructions. Keep them out of source control. New files do not create backups.
