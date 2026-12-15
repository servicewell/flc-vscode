import { createHash } from 'crypto';
import { promises as fs, Stats } from 'fs';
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
async function projectPath(root: string, relative: string, createParents = false): Promise<Stats | undefined> {
	const parts = relative.split('/');
	let current = root;
	for (const [index, part] of parts.entries()) {
		current = path.join(current, part);
		let info = await stat(current);
		if (!info && createParents && index < parts.length - 1) {
			await fs.mkdir(current).catch(error => {
				if (error.code !== 'EEXIST') {
					throw error;
				}
			});
			info = await stat(current);
		}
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
	const plan: Plan = { changelog: [], changes: [] };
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
	return plan;
}

export class RecoveryError extends Error {
	constructor(message: string, readonly backups: string[]) {
		super(message);
	}
}

export async function applyPlan(root: string, plan: Plan): Promise<string[]> {
	const backups: string[] = [];
	try {
		await applyChanges(root, plan, backups);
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
async function publishSkillTree(source: string, destination: string) {
	const info = await fs.lstat(source);
	if (!info.isDirectory()) {
		throw new PathConflict('Invalid Skill directory');
	}
	const entries = await fs.readdir(source, { withFileTypes: true });
	await fs.mkdir(destination, { mode: info.mode });
	for (const entry of entries.sort((a, b) => Number(a.name === 'SKILL.md') - Number(b.name === 'SKILL.md'))) {
		const from = path.join(source, entry.name);
		const to = path.join(destination, entry.name);
		if (entry.isDirectory()) {
			await publishSkillTree(from, to);
		} else if (entry.isFile()) {
			await fs.link(from, to);
		} else {
			throw new PathConflict(`Linked or invalid file: ${entry.name}`);
		}
	}
}

// Track every retained original, including partial updates.
async function applyChanges(root: string, plan: Plan, backups: string[]) {
	for (const change of plan.changes) {
		const target = path.join(root, change.target);
		const info = await projectPath(root, change.target, true);
		const stage = await fs.mkdtemp(path.join(path.dirname(target), '.flc-stage-'));
		const next = path.join(stage, 'next');
		const backup = path.join(stage, 'previous');
		let hasBackup = false;
		let published = false;
		try {
			if (change.kind === 'skill') {
				await fs.mkdir(next);
				for (const [file, bytes] of change.after) {
					const output = path.join(next, file);
					await fs.mkdir(path.dirname(output), { recursive: true });
					await fs.writeFile(output, bytes, { flag: 'wx' });
				}
				// Check hard-link support before displacing any project files.
				const probe = path.join(stage, 'probe');
				await fs.link(path.join(next, 'SKILL.md'), probe);
				await fs.unlink(probe);
				if (change.before && info?.isDirectory()) {
					await fs.rename(target, backup);
					hasBackup = true;
					if (!sameTree(change.before, await readTree(backup))) {
						throw new PathConflict(`Changed since preview: ${change.target}`);
					}
				} else if (info || change.before || await projectPath(root, change.target)) {
					throw new PathConflict(`Changed since preview: ${change.target}`);
				}
				await publishSkillTree(next, target);
			} else if (!change.before) {
				// Publish complete bytes in one no-overwrite operation, even for new files.
				await fs.writeFile(next, change.after, { flag: 'wx' });
				await fs.link(next, target);
			} else {
				await fs.writeFile(next, change.after, { flag: 'wx', mode: info?.mode });
				if (!info?.isFile()) {
					throw new PathConflict(`Changed since preview: ${change.target}`);
				}
				// Fail before moving the original on filesystems without hard-link support.
				await fs.link(next, path.join(stage, 'probe'));
				// Compare the actual displaced file. A check at the original path races with rename.
				await fs.rename(target, backup);
				hasBackup = true;
				if (!(await projectDocument(stage, 'previous'))?.equals(change.before)) {
					throw new PathConflict(`Changed since preview: ${change.target}`);
				}
				// A hard link publishes the complete staged file only if the name is still free.
				await fs.link(next, target);
			}
			if (hasBackup) {
				// A writer can still save through an open descriptor after our last read.
				// Retain the original inode or tree. Only discard our staging links.
				published = true;
				try {
					if (change.kind === 'document') {
						await fs.unlink(next);
						await fs.unlink(path.join(stage, 'probe'));
					} else {
						await fs.rm(next, { recursive: true });
					}
					const unchanged = change.kind === 'skill'
						? sameTree(change.before!, await readTree(backup))
						: (await projectDocument(stage, 'previous'))?.equals(change.before!);
					if (!unchanged) {
						throw new PathConflict();
					}
				} catch {
					backups.push(path.relative(root, backup));
					throw new PathConflict(`Changed during update: ${change.target}. Previous files are at ${backup}`);
				}
				backups.push(path.relative(root, backup));
			}
		} finally {
			// Keep the backup on disk if another writer prevents restoring it.
			if (hasBackup && !published) {
				try {
					if (change.kind === 'document') {
						await fs.link(backup, target);
					} else {
						await publishSkillTree(backup, target);
						// Another writer may still have the original directory open.
						// Preserve it even if we could restore all known files.
						await fs.rm(next, { recursive: true });
						backups.push(path.relative(root, backup));
					}
				} catch {
					backups.push(path.relative(root, backup));
					throw new PathConflict(`Changed during update: ${change.target}. Previous files are at ${backup}`);
				}
			}
			if (!published && !(hasBackup && change.kind === 'skill')) {
				await fs.rm(stage, { recursive: true, force: true });
			}
		}
	}
}
