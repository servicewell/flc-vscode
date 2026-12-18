import { createHash, randomUUID } from 'crypto';
import { promises as fs, Stats, lstatSync, writeFileSync } from 'fs';
import { createDirectory } from './create-directory';
import { captureProject, checkProject, outputDirectory, Project } from './project-directory';
export { touchesDestination } from './project-directory';
import * as path from 'path';

export const assistants = [
	{ name: 'GitHub Copilot', skills: '.github/skills', instructions: '.github/copilot-instructions.md' },
	{ name: 'Claude Code', skills: '.claude/skills', instructions: 'CLAUDE.md' },
	{ name: 'OpenAI Codex', skills: '.agents/skills', instructions: 'AGENTS.md' },
];

export const contextPath = '.flc/ai-context.md';
const receiptName = '.flc-skill.json';
const owner = 'servicewell.vscode-fhir-liquid-converter';
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const instructionStart = '<!-- flc-developer-studio:ai-context -->';
const instructionEnd = '<!-- /flc-developer-studio:ai-context -->';

type Files = Map<string, Buffer>;
type Change =
	| { kind: 'skill'; target: string; before?: Files; after: Files }
	| { kind: 'document'; target: string; before?: Buffer; after: Buffer };

export interface Skill {
	name: string;
	version: string;
	files: Files;
}

interface SkillStatus {
	name: string;
	version?: string;
	state: 'missing' | 'managed' | 'conflict';
}

export interface Plan {
	project: Project;
	changelog: string[];
	changes: Change[];
}

function hash(bytes: Buffer): string {
	return createHash('sha256').update(bytes).digest('hex');
}

function withLf(bytes: Buffer): Buffer {
	return Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'));
}

function skillBytes(file: string, bytes: Buffer): Buffer {
	return file.endsWith('.md') || file === receiptName ? withLf(bytes) : bytes;
}

function hashes(files: Files): Record<string, string> {
	return Object.fromEntries([...files].map(([name, bytes]) => [name, hash(skillBytes(name, bytes))]));
}

async function stat(file: string): Promise<Stats | undefined> {
	try {
		return await fs.lstat(file);
	} catch (error) {
		if (error.code === 'ENOENT') {
			return undefined;
		}
		throw error;
	}
}

class PathConflict extends Error {}

// Inspect project-relative paths without traversing links or treating a file as a directory.
async function projectPath(root: string, relative: string): Promise<Stats | undefined> {
	const parts = relative.split('/');
	let current = root;
	for (const [index, part] of parts.entries()) {
		current = path.join(current, part);
		const info = await stat(current);
		if (!info) {
			return undefined;
		}
		if (info.isSymbolicLink() || (index < parts.length - 1 && !info.isDirectory())) {
			throw new PathConflict(`Linked or invalid path: ${parts.slice(0, index + 1).join('/')}`);
		}
		if (index === parts.length - 1) {
			return info;
		}
	}
}

async function readTree(directory: string, prefix = '', files: Files = new Map()): Promise<Files> {
	const entries = await fs.readdir(directory, { withFileTypes: true });
	for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
		const relative = prefix + entry.name;
		const absolute = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			await readTree(absolute, relative + '/', files);
			// A receipt covers files. An added empty directory also counts as a local edit.
			if (![...files.keys()].some(file => file.startsWith(relative + '/'))) {
				throw new PathConflict(`Unexpected empty directory: ${relative}`);
			}
		} else if (entry.isFile()) {
			files.set(relative, await fs.readFile(absolute));
		} else {
			throw new PathConflict(`Linked or invalid file: ${relative}`);
		}
	}
	return files;
}

export async function readBundle(directory: string): Promise<Skill[]> {
	const names = (await fs.readdir(directory, { withFileTypes: true }))
		.filter(entry => entry.isDirectory() && /^flc-[a-z-]+$/.test(entry.name))
		.map(entry => entry.name).sort();
	if (!names.length) {
		throw new Error('The VSIX contains no bundled FLC Skills.');
	}
	return Promise.all(names.map(async name => {
		const files = await readTree(path.join(directory, name));
		const header = files.get('SKILL.md')?.toString('utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
		const version = header?.[1].match(/^  version: "([^"]+)"\r?$/m)?.[1];
		if (!header || !header[1].split(/\r?\n/).includes(`name: ${name}`) || !version ||
			!versionPattern.test(version) || files.has(receiptName)) {
			throw new Error(`Invalid bundled Skill: ${name}`);
		}
		return { name, version, files };
	}));
}

function sameTree(first: Files, second: Files): boolean {
	return first.size === second.size &&
		[...first].every(([name, bytes]) => second.get(name)?.equals(bytes));
}

function sameSkillFile(file: string, first: Buffer | undefined, second: Buffer): boolean {
	return !!first && skillBytes(file, first).equals(skillBytes(file, second));
}

async function installedSkill(root: string, target: string, name: string):
	Promise<SkillStatus & { files?: Files }> {
	try {
		const directory = await projectPath(root, target);
		if (!directory) {
			return { name, state: 'missing' };
		}
		if (directory.isDirectory() && (await projectPath(root, target + '/' + receiptName))?.isFile()) {
			const files = await readTree(path.join(root, target));
			const { owner: publisher, version, files: recorded } = JSON.parse(files.get(receiptName).toString('utf8')) ?? {};
			if (publisher === owner && typeof version === 'string' && versionPattern.test(version)) {
				const actual = hashes(new Map([...files].filter(([file]) => file !== receiptName)));
				if (recorded && typeof recorded === 'object' && Object.keys(recorded).length === Object.keys(actual).length &&
					Object.entries(actual).every(([file, digest]) => recorded[file] === digest)) {
					return { name, version, state: 'managed', files };
				}
				return { name, version, state: 'conflict' };
			}
		}
	} catch (error) {
		if (!(error instanceof PathConflict) && !(error instanceof SyntaxError)) {
			throw error;
		}
	}
	return { name, state: 'conflict' };
}

export function skillStatus(root: string, directory: string, bundle: Skill[]): Promise<SkillStatus[]> {
	return Promise.all(bundle.map(skill => installedSkill(root, `${directory}/${skill.name}`, skill.name)));
}

function isNewer(installed: string, available: string): boolean {
	return installed.localeCompare(available, 'en', { numeric: true }) > 0;
}

async function projectDocument(root: string, target: string): Promise<Buffer | undefined> {
	const info = await projectPath(root, target);
	if (!info) {
		return undefined;
	}
	if (!info.isFile() || info.nlink > 1 || info.size > 1024 * 1024) {
		throw new PathConflict('Expected a regular UTF-8 Markdown file of at most 1 MiB');
	}
	const bytes = await fs.readFile(path.join(root, target));
	if (bytes.includes(0) || !Buffer.from(bytes.toString('utf8')).equals(bytes)) {
		throw new PathConflict('Existing document uses an unsupported text encoding');
	}
	return bytes;
}

function instructions(before: Buffer | undefined, target: string): Buffer | undefined {
	const existing = before?.toString('utf8') ?? '';
	if (existing.includes(instructionStart) || existing.includes(instructionEnd)) {
		if (!existing.includes(instructionStart) || !existing.includes(instructionEnd)) {
			throw new PathConflict('Existing FLC instruction block is incomplete');
		}
		return;
	}
	const eol = existing.includes('\r\n') ? '\r\n' : '\n';
	const reference = target.startsWith('.github/') ? '../' + contextPath : contextPath;
	const block = [
		instructionStart,
		`For FLC transformation work, consult the [FLC project context](${reference}) when present and use the relevant project-local FLC Agent Skills. Verify commands against the installed FLC runtime.`,
		instructionEnd,
		'',
	].join(eol);
	return Buffer.concat([before ?? Buffer.alloc(0), Buffer.from((existing ? eol + eol : '') + block)]);
}

async function context(root: string, before: Buffer | undefined): Promise<Buffer> {
	if (before) {
		const saved = withLf(before).toString('utf8').match(/^<!-- flc-developer-studio:context ([a-f\d]{64}) -->\n([\s\S]*)$/);
		if (!saved || saved[1] !== hash(Buffer.from(saved[2]))) {
			throw new PathConflict('Existing project context has local edits');
		}
	}
	const candidates = [
		'README.md', 'flc-config.yaml', 'sushi-config.yaml', 'ig.ini', 'package.json',
		'input/fsh', 'input/resources', 'input/flc/templates', 'input/flc/templates/metadata.json',
		'input/flc/sampledata', 'fsh-generated/resources', 'output/package.tgz', 'flc-generated',
	];
	const locations = await Promise.all(candidates.map(async candidate => {
		const info = await projectPath(root, candidate).catch(error => {
			if (!(error instanceof PathConflict)) {
				throw error;
			}
		});
		return info ? `- \`${candidate}\`` : undefined;
	}));
	const body = [
		'# FLC project context', '',
		'This snapshot records paths present when FLC Developer Studio refreshed the project.',
		'Check project configuration and the installed CLI help for the active mapping, runtime and build commands.',
		'Use synthetic fixtures for validation.', '',
		'## Project files and folders', '',
		locations.filter(Boolean).join('\n') || 'No conventional FLC project paths found. Use the flc-project-setup skill.',
		'',
	].join('\n');
	return Buffer.from(`<!-- flc-developer-studio:context ${hash(Buffer.from(body))} -->\n${body}`);
}

export async function makePlan(root: string, bundle: Skill[], action: 'install' | 'update' | 'context'): Promise<Plan> {
	const plan: Plan = { project: captureProject(root), changelog: [], changes: [] };
	if (action !== 'context') {
		for (const assistant of assistants) {
			for (const skill of bundle) {
				const target = `${assistant.skills}/${skill.name}`;
				const installed = await installedSkill(root, target, skill.name);
				if (installed.state === 'conflict' || (installed.version && isNewer(installed.version, skill.version))) {
					plan.changelog.push(`Keep ${target} (unmanaged, locally changed or newer)`);
					continue;
				}
				if (installed.state === 'managed' && action === 'install') {
					continue;
				}
				const after = new Map(skill.files);
				const receipt = { owner, version: skill.version, files: hashes(after) };
				after.set(receiptName, Buffer.from(JSON.stringify(receipt, null, 2) + '\n'));
				for (const [file, bytes] of after) {
					const previous = installed.files?.get(file);
					if (sameSkillFile(file, previous, bytes)) {
						after.set(file, previous);
					}
				}
				if (!installed.files || !sameTree(installed.files, after)) {
					plan.changes.push({ kind: 'skill', target, before: installed.files, after });
					for (const [file, bytes] of after) {
						const previous = installed.files?.get(file);
						if (!previous?.equals(bytes)) {
							plan.changelog.push(`${previous ? 'Update' : 'Add'} ${target}/${file}`);
						}
					}
					for (const file of installed.files?.keys() ?? []) {
						if (!after.has(file)) {
							plan.changelog.push(`Remove ${target}/${file}`);
						}
					}
				}
			}
		}
	}
	for (const target of [contextPath, ...assistants.map(assistant => assistant.instructions)]) {
		try {
			const before = await projectDocument(root, target);
			const after = target === contextPath ? await context(root, before) : instructions(before, target);
			if (after && !(before && withLf(before).equals(after))) {
				plan.changes.push({ kind: 'document', target, before, after });
				plan.changelog.push(`${before ? (target === contextPath ? 'Refresh' : 'Append to') : 'Add'} ${target}`);
			}
		} catch (error) {
			if (!(error instanceof PathConflict)) {
				throw error;
			}
			plan.changelog.push(`Keep ${target} (${error.message})`);
		}
	}
	checkProject(root, plan.project);
	return plan;
}

export class RecoveryError extends Error {
	constructor(message: string, readonly backups: string[]) {
		super(message);
	}
}

export async function applyPlan(root: string, plan: Plan, checkEditors = () => {},
	checkAccess = () => {}): Promise<string[]> {
	checkProject(root, plan.project);
	const backups: string[] = [];
	try {
		for (const change of plan.changes) {
			checkAccess();
			checkEditors();
			const target = path.resolve(root, change.target);
			const parent = await outputDirectory(root, path.dirname(target), plan.project, () => { checkAccess(); checkEditors(); });
			try {
				await applyChange(root, change, backups, parent, checkEditors, checkAccess);
			} finally {
				parent.close();
			}
		}
	} catch (error) {
		if (backups.length) {
			throw new RecoveryError(error.message, backups);
		}
		throw error;
	}
	return backups;
}

// A POSIX directory rename can replace a concurrently created empty directory.
// Claim every name exclusively and expose the entry point only after its references.
async function publishSkillTree(source: string, destination: string, check: (file: string) => string,
	checkWorkspace: () => void, parent: OutputDirectory) {
	// An unrelated directory can replace a claimed name while a link is pending.
	// Keep every identity, including completed reference folders, through cleanup.
	const claimed = new Map<string, import('node:fs').BigIntStats>();
	function verify() {
		checkWorkspace();
		for (const [file, original] of claimed) {
			const current = lstatSync(file, { bigint: true, throwIfNoEntry: false });
			if (!current || current.ino !== original.ino || current.dev !== original.dev ||
				current.isDirectory() !== original.isDirectory()) throw new PathConflict('Skill destination changed');
		}
	}
	async function publish(folder: string, target: string) {
		const info = await fs.lstat(check(folder));
		if (!info.isDirectory()) throw new PathConflict('Invalid Skill directory');
		const entries = await fs.readdir(check(folder), { withFileTypes: true });
		verify();
		const container = target === destination ? parent.identity : claimed.get(path.dirname(target));
		if (!container) throw new PathConflict('Unclaimed Skill directory');
		await createDirectory(check(target), container, info.mode);
		verify();
		const directory = lstatSync(target, { bigint: true });
		if (!directory.isDirectory()) throw new PathConflict('Invalid Skill directory');
		claimed.set(target, directory);
		for (const entry of entries.sort((a, b) => Number(a.name === 'SKILL.md') - Number(b.name === 'SKILL.md'))) {
			const from = path.join(folder, entry.name);
			const to = path.join(target, entry.name);
			if (entry.isDirectory()) {
				await publish(from, to);
			} else if (entry.isFile()) {
				verify();
				const original = lstatSync(check(from), { bigint: true });
				if (!original.isFile()) throw new PathConflict('Invalid Skill file');
				await fs.link(check(from), check(to));
				claimed.set(to, original);
			} else {
				throw new PathConflict(`Linked or invalid file: ${entry.name}`);
			}
		}
	}
	await publish(source, destination);
	verify();
	return verify;
}

type OutputDirectory = Awaited<ReturnType<typeof outputDirectory>>;

// Track every retained original, including partial updates.
async function applyChange(root: string, change: Change, backups: string[],
	parent: OutputDirectory, checkEditors: () => void, checkAccess: () => void) {
	const target = path.join(parent.directory, path.basename(change.target));
	const info = await projectPath(root, change.target);
	checkAccess();
	checkEditors();
	parent.check();
	const stage = path.join(parent.directory, '.flc-stage-' + randomUUID());
	await createDirectory(stage, parent.identity, 0o700);
	parent.check();
	const stageInfo = lstatSync(stage, { bigint: true });
	const staged = new Map([[stage, stageInfo]]);
	const previous = path.join(path.dirname(change.target), path.basename(stage), 'previous');
	// Check the selected parent and staging area again after each async operation.
	// Recovery uses the same checks as publication, including nested Skill directories.
	function check(file: string) {
		parent.check();
		const now = lstatSync(stage, { bigint: true });
		if (!now.isDirectory() || now.dev !== stageInfo.dev || now.ino !== stageInfo.ino) {
			throw new PathConflict('Staging directory changed');
		}
		const relative = path.relative(parent.directory, file);
		if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
			throw new PathConflict('Invalid project path');
		}
		let current = parent.directory;
		for (const part of relative.split(path.sep).slice(0, -1)) {
			current = path.join(current, part);
			const info = lstatSync(current, { bigint: true });
			const expected = staged.get(current);
			if (!info.isDirectory() || (expected && (expected.dev !== info.dev || expected.ino !== info.ino))) {
				throw new PathConflict('Linked or invalid directory');
			}
		}
		return file;
	}
	const next = path.join(stage, 'next');
	const backup = path.join(stage, 'previous');
	let hasBackup = false;
	let published = false;
	let verifySkill: (() => void) | undefined;
	// Revocation stops forward work. Recovery must still be able to restore a displaced original.
	const checkRecovery = () => { parent.check(); checkEditors(); };
	const checkWorkspace = () => { checkAccess(); checkRecovery(); };
	async function stageDirectory(file: string) {
		const container = staged.get(path.dirname(file));
		if (!container) throw new PathConflict('Invalid staging directory');
		checkWorkspace();
		await createDirectory(check(file), container);
		const info = lstatSync(check(file), { bigint: true });
		if (!info.isDirectory()) throw new PathConflict('Invalid staging directory');
		staged.set(file, info);
	}
	try {
		checkWorkspace();
		if (change.kind === 'skill') {
			await stageDirectory(next);
			for (const [file, bytes] of change.after) {
				const output = path.join(next, file);
				const relative = path.relative(next, output);
				if (relative.startsWith('..') || path.isAbsolute(relative)) throw new PathConflict('Invalid Skill path');
				let folder = next;
				for (const part of relative.split(path.sep).slice(0, -1)) {
					folder = path.join(folder, part);
					if (!staged.has(folder)) await stageDirectory(folder);
				}
				checkWorkspace();
				writeFileSync(check(output), bytes, { flag: 'wx' });
			}
			// Check hard-link support before displacing any project files.
			const probe = path.join(stage, 'probe');
			await fs.link(check(path.join(next, 'SKILL.md')), check(probe));
			await fs.unlink(check(probe));
			if (change.before && info?.isDirectory()) {
				checkWorkspace();
				await fs.rename(check(target), check(backup));
				hasBackup = true;
				if (!sameTree(change.before, await readTree(backup))) {
					throw new PathConflict(`Changed since preview: ${change.target}`);
				}
			} else if (info || change.before || await projectPath(root, change.target)) {
				throw new PathConflict(`Changed since preview: ${change.target}`);
			}
			verifySkill = await publishSkillTree(next, target, check, checkWorkspace, parent);
		} else if (!change.before) {
			// Publish complete bytes in one no-overwrite operation, even for new files.
			writeFileSync(check(next), change.after, { flag: 'wx' });
			checkWorkspace();
			await fs.link(check(next), check(target));
		} else {
			writeFileSync(check(next), change.after, { flag: 'wx', mode: info?.mode });
			if (!info?.isFile()) {
				throw new PathConflict(`Changed since preview: ${change.target}`);
			}
			// Fail before moving the original on filesystems without hard-link support.
			await fs.link(check(next), check(path.join(stage, 'probe')));
			// Compare the actual displaced file. A check at the original path races with rename.
			checkWorkspace();
			await fs.rename(check(target), check(backup));
			hasBackup = true;
			if (!(await projectDocument(stage, 'previous'))?.equals(change.before)) {
				throw new PathConflict(`Changed since preview: ${change.target}`);
			}
			// A hard link publishes the complete staged file only if the name is still free.
			checkWorkspace();
			await fs.link(check(next), check(target));
		}
		if (hasBackup) {
			// A writer can still save through an open descriptor after our last read.
			// Retain the original inode or tree. Only discard our staging links.
			published = true;
			try {
				if (change.kind === 'document') {
					await fs.unlink(check(next));
					await fs.unlink(check(path.join(stage, 'probe')));
				} else {
					await fs.rm(check(next), { recursive: true });
				}
				const unchanged = change.kind === 'skill'
					? sameTree(change.before!, await readTree(backup))
					: (await projectDocument(stage, 'previous'))?.equals(change.before!);
				if (!unchanged) {
					throw new PathConflict();
				}
			} catch {
				backups.push(previous);
				throw new PathConflict(`Changed during update: ${change.target}. Previous files are at ${path.join(root, previous)}`);
			}
			backups.push(previous);
		}
	} finally {
		// Keep the backup on disk if another writer prevents restoring it.
		if (hasBackup && !published) {
			try {
				if (change.kind === 'document') {
					await fs.link(check(backup), check(target));
				} else {
					const verifyRestored = await publishSkillTree(backup, target, check, checkRecovery, parent);
					// Another writer may still have the original directory open.
					// Preserve it even if we could restore all known files.
					await fs.rm(check(next), { recursive: true });
					verifyRestored();
					backups.push(previous);
				}
			} catch {
				backups.push(previous);
				throw new PathConflict(`Changed during update: ${change.target}. Previous files are at ${path.join(root, previous)}`);
			}
		}
		if (!published && !(hasBackup && change.kind === 'skill')) {
			await fs.rm(check(stage), { recursive: true, force: true });
		}
	}
	verifySkill?.();
}
