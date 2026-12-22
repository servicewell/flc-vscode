# FLC for VS Code AI Assistance

Compare the lock and source revision before copying any files. Six FLC Agent Skills 1.0.2 and two references are bundled for offline use in `agent-skills/`. Their source is `servicewell/flc-mcp` at `711e1a7fe79974be671ec1ce8839cc07d87cc053`. Maintainers with source access can run `node scripts/skills.js PATH_TO_CLEAN_FLC_MCP FULL_REVIEWED_COMMIT` from FHIR-Converter. Review the content and `skills.lock.json` together. Packaging checks every digest.

[Liquid Language Reference](https://github.com/servicewell/flc-engine/blob/d027467d687b339fbea992429db2a2746a031c1d/docs/Liquid-Language-Reference.md) · [JSON index for assistants](https://raw.githubusercontent.com/servicewell/flc-engine/d027467d687b339fbea992429db2a2746a031c1d/docs/liquid-reference.json)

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

Keep the selected project open and trusted until installation finishes. If you remove the folder or revoke trust, FLC stops further changes and tries to restore any original it has just moved. Earlier changes can remain.

FLC records the resolved project folder and its filesystem identity before planning an install or reserving an example. If the project changes, review the new folder and start again. Save or close dirty editors first, including those opened through linked folders.

FLC creates each output, staging and Skill directory relative to a verified open parent. Linux requires procfs. On Windows and macOS the bundled directory helper uses the same .NET 10 runtime as the CLI. If the parent cannot be verified or the helper cannot run, creation stops. These protections apply to directory creation. File links, replacements and cleanup can still race with other writers, particularly on hosts without descriptor-relative file paths. Use a project whose folders you control and keep them stable while writing.

If a document changes during installation, review the conflict before retrying. When another save prevents restoration, the error shows the path to the displaced file under `.flc-stage-*/previous`. Compare both versions and keep the edits you need. Writing documents and Skills requires a filesystem that supports hard links. FLC creates Skill directories exclusively and installs the entry point last. If another writer claims a name, installation stops. Check the destination and the listed original before retrying. A partial directory can remain.

**Refresh Project Context** previews a new `.flc/ai-context.md` snapshot and adds missing links from the instruction files. The snapshot reports conventional paths and points the assistant to the current project configuration. A locally changed snapshot is protected. Commit the reviewed project-local files if your team wants to share the same skills and context.

Discovery paths are documented by [GitHub Copilot for VS Code](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference), [Claude Code](https://code.claude.com/docs/en/skills), and [Codex](https://learn.chatgpt.com/docs/build-skills).

## Maintain the bundled Skills

Propose edits in `skills/<skill>/SKILL.md` and the relevant references in `servicewell/flc-mcp`. Follow the [Agent Skills specification](https://agentskills.io/specification). Increment the affected `metadata.version` there. After review, use the snapshot command above to update `agent-skills` and the lock file together. Engine and Server documentation remain authoritative for their respective commands and APIs.

Before creating a release, run `npm run test:ai-assistance`, build the VSIX and open the archive. Confirm that all six entrypoints and their reference files are present under `extension/agent-skills/`. Repeat the fresh-project assistant test when changing instructions that affect conversion or packaging.

## FLC for VS Code 1.5.0

This candidate bundles `Servicewell.FLC.Cli` 1.0.0 for .NET 10. Run `flc convert` with local template and input paths. Package administration belongs to the consuming host. See [the CLI migration guide](https://github.com/servicewell/flc-engine/blob/d0928f162766994077c0ab2ba3b01bae846c12f5/docs/CLI-migration.md) for removed commands.

The packaged extension test activates a real VS Code host and verifies the identifier and Boolean value of a synthetic Patient, with no optional tools. A separate test checks mapped IG generation using a CLI fixture. Keep example inputs synthetic. The optional FLC MCP preview includes a separate synthetic stdio example. Reading documentation through GitHub MCP or installing Skills does not run transformations.

## Propose a Skill change

Without access to the source repository, [submit an Agent Skills proposal](https://github.com/servicewell/flc-engine/issues) with the Skill name, version and a synthetic example. Report vulnerabilities privately to **security@servicewell.se**.

1. A developer selects a completed FLC task and asks the assistant to draft a proposal locally.
2. The proposal identifies the affected Skill and version, the gap or ambiguity, the converter and server versions, the expected behavior, and the synthetic reproduction with commands and results. Include a small suggested diff and references to upstream code or tests. Replace real input, credentials and deployment details before sharing it.
3. The developer reviews the proposal and chooses whether to submit it to the flc-mcp repository. A maintainer reproduces it, reviews the change for release-specific assumptions and portability, and decides whether to merge it.
4. An accepted change increments the affected Skill version in flc-mcp. The VSIX can then adopt the reviewed snapshot. Assistants can draft proposals. Submission, merge and authoritative Skill publication require a human decision.

## Recover concurrent saves

An update checks the displaced document or entire Skill directory before and after publishing its replacement. A conflict stops the plan. If the original cannot safely be restored, the error shows its recovery path. Earlier changes may already be applied.

An editor can keep writing to the original even after a successful update. Replaced originals therefore stay in sibling `.flc-stage-*/previous` paths listed after the update. Close editors, compare the originals with current files and recover any late changes before removing those backup folders manually. They may contain local instructions. Keep them out of source control. New files do not create backups.
