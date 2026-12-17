// Copyright Service Well AB. Licensed under Apache-2.0.
import { execFile } from 'node:child_process';
import {
	closeSync, constants, fstatSync, linkSync, lstatSync, mkdirSync, openSync,
	realpathSync, renameSync, unlinkSync, writeFileSync
} from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import type { DataFshLink } from './settings/settings-manager';

const execute = promisify(execFile);
export interface GoFsh {
	command: string;
	args: string[];
}

function inside(root: string, file: string) {
	const relative = path.relative(root, file);
	return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
}

// Do not run shell commands, npm shims or executables supplied by a workspace.
export async function resolveGoFsh(configured: string, roots: string[], searchPath = process.env.PATH || ''): Promise<GoFsh | undefined> {
	const windows = process.platform === 'win32';
	const dirs = searchPath.split(path.delimiter).map(dir => dir.replace(/^"(.*)"$/, '$1')).filter(dir => path.isAbsolute(dir));
	const excluded = await Promise.all(roots.map(root => fs.realpath(root).catch(() => root)));
	async function find(files: string[], mode: number) {
		for (const file of files) {
			if (!path.isAbsolute(file) || roots.some(root => inside(root, file))) continue;
			try {
				const real = await fs.realpath(file);
				if (excluded.some(root => inside(root, real)) || !(await fs.stat(real)).isFile()) continue;
				await fs.access(real, mode);
				return real;
			} catch { /* Missing or inaccessible PATH entry. */ }
		}
	}
	async function candidate(file: string): Promise<GoFsh | undefined> {
		let script = file;
		if (windows && /\.cmd$/i.test(file)) {
			// npm creates different launcher locations for global and prefix installs.
			if (path.basename(file).toLowerCase() !== 'gofsh.cmd') return;
			const dir = path.dirname(file);
			const pkg = path.basename(dir) === '.bin' ? path.resolve(dir, '../gofsh') : path.join(dir, 'node_modules/gofsh');
			const manifest = await find([path.join(pkg, 'package.json')], fs.constants.R_OK);
			if (!manifest) return;
			const { name, bin } = JSON.parse(await fs.readFile(manifest, 'utf8'));
			const entry = typeof bin === 'string' ? bin : bin?.gofsh;
			if (name !== 'gofsh' || typeof entry !== 'string' || !inside(pkg, path.resolve(pkg, entry))) return;
			script = await find([path.resolve(pkg, entry)], fs.constants.R_OK);
			if (!script || !/\.[cm]?js$/i.test(script)) return;
		}
		if (/\.[cm]?js$/i.test(script)) {
			const node = await find(dirs.map(dir => path.join(dir, windows ? 'node.exe' : 'node')), fs.constants.X_OK);
			return node && { command: node, args: [script] };
		}
		if (windows && !/\.exe$/i.test(file)) return;
		await fs.access(file, fs.constants.X_OK);
		return { command: file, args: [] };
	}
	const names = windows ? ['gofsh.exe', 'gofsh.cmd'] : ['gofsh'];
	const paths = configured ? [configured] : dirs.flatMap(dir => names.map(name => path.join(dir, name)));
	for (const entry of paths) {
		const file = await find([entry], fs.constants.R_OK);
		if (!file) continue;
		// A stale npm shim or non-executable candidate must not hide a later installation.
		const tool = await candidate(file).catch(() => undefined);
		if (tool) return tool;
	}
}

async function isolated<T>(work: (dir: string) => Promise<T>): Promise<T> {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flc-gofsh-'));
	try {
		return await work(dir);
	} finally {
		await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
	}
}

function run(tool: GoFsh, cwd: string, args: string[], timeout: number) {
	return execute(tool.command, [...tool.args, ...args], {
		cwd, timeout, windowsHide: true, shell: false, maxBuffer: 512 * 1024, killSignal: 'SIGKILL'
	});
}

export async function probeGoFsh(tool: GoFsh): Promise<boolean> {
	return isolated(async cwd => {
		const { stdout } = await run(tool, cwd, ['--version'], 20000);
		return /^gofsh v?\d+\./i.test(stdout.trim());
	});
}

export async function generateExample(tool: GoFsh, json: string, link: DataFshLink): Promise<string> {
	const data = json.replace(/^\uFEFF/, '');
	if (typeof JSON.parse(data)?.resourceType !== 'string') throw new Error('Expected a FHIR resource');
	return isolated(async cwd => {
		await fs.mkdir(path.join(cwd, 'in'));
		await fs.writeFile(path.join(cwd, 'in/resource.json'), data, { mode: 0o600 });
		const { stdout, stderr } = await run(tool, cwd, ['in', '--out', 'out', '--style', 'single-file', '--log-level', 'error'], 90000);
		// GoFSH 2.x can exit successfully with conversion errors in the summary.
		if (/\b[1-9]\d* Errors?\b|^error\s/im.test(stdout + '\n' + stderr)) throw new Error('GoFSH reported errors');
		const folder = path.join(cwd, 'out/input/fsh');
		if (!inside(await fs.realpath(cwd), await fs.realpath(folder))) throw new Error('Unsafe GoFSH output');
		const files = (await fs.readdir(folder, { withFileTypes: true })).filter(f => f.name.endsWith('.fsh'));
		if (files.length !== 1 || !files[0].isFile()) throw new Error('Expected one FSH file');
		const fsh = await fs.readFile(path.join(folder, files[0].name), 'utf8');
		const usage = /^Usage:[ \t]*#example[ \t]*$/m;
		if (!usage.test(fsh)) throw new Error('Expected an example');
		const metadata = [
			link.title && 'Title: ' + JSON.stringify(link.title),
			link.description && 'Description: ' + JSON.stringify(link.description)
		].filter(Boolean);
		return fsh.replace(usage, match => [...metadata, match].join('\n'));
	});
}

export function examplePath(root: string, folder: string, output: string) {
	const file = path.resolve(root, folder, output);
	if (!inside(root, file) || path.extname(file).toLowerCase() !== '.fsh') throw new Error('Expected a workspace FSH path');
	return file;
}

// Capture the target before the first await, including a missing target. A save
// may change the existing file in place or replace it with a new one.
export function exampleRevision(file: string): string | null {
	const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
	if (!stat) return null;
	if (!stat.isFile()) throw new Error('Unsafe output file');
	return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join('/');
}

// Check each path component before creating the next. Keep directory identity
// across staging, including on hosts without descriptor-relative path support.
function outputDirectory(root: string, parent: string) {
	const base = realpathSync.native(root);
	let directory = base;
	for (const part of path.relative(root, parent).split(path.sep).filter(Boolean)) {
		directory = path.join(directory, part);
		try { mkdirSync(directory); } catch (error) {
			if (error.code !== 'EEXIST') throw error;
		}
		if (!lstatSync(directory).isDirectory()) throw new Error('Unsafe output directory');
	}
	const original = lstatSync(directory, { bigint: true });
	const check = () => {
		const current = lstatSync(parent, { bigint: true });
		if (!current.isDirectory() || current.ino !== original.ino || current.dev !== original.dev ||
			path.relative(directory, realpathSync.native(parent))) throw new Error('Output directory changed');
	};
	check();
	// Linux exposes descriptor-relative paths to Node through procfs.
	if (process.platform !== 'linux') return { directory, check, close() {} };
	const fd = openSync(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
	try {
		const bound = fstatSync(fd, { bigint: true });
		if (bound.dev !== original.dev || bound.ino !== original.ino) throw new Error('Output directory changed');
		return { directory: '/proc/self/fd/' + fd, check, close: () => closeSync(fd) };
	} catch (error) {
		closeSync(fd);
		throw error;
	}
}

export async function saveExample(root: string, file: string, content: string,
	expected = exampleRevision(file), stillCurrent = () => true) {
	const target = examplePath(root, '', file);
	const parent = outputDirectory(root, path.dirname(target));
	const pending = path.join(parent.directory, '.' + randomUUID() + '.tmp');
	const destination = path.join(parent.directory, path.basename(target));
	try {
		// Open exclusively. Verify both the parent and the opened file before writing any FSH.
		const fd = openSync(pending, 'wx', 0o600);
		let staged: import('node:fs').BigIntStats | undefined;
		const sameFile = () => {
			const current = lstatSync(pending, { bigint: true, throwIfNoEntry: false });
			return staged && current?.isFile() && current.dev === staged.dev && current.ino === staged.ino;
		};
		try {
			try {
				staged = fstatSync(fd, { bigint: true });
				parent.check();
				if (staged.nlink !== BigInt(1) || !sameFile()) throw new Error('Staging file changed');
				writeFileSync(fd, content);
			} finally {
				closeSync(fd);
			}
			// No await between the final source, editor, directory and target checks and publication.
			if (!stillCurrent()) return false;
			parent.check();
			if (!sameFile() || exampleRevision(destination) !== expected) return false;
			if (expected === null) linkSync(pending, destination);
			else renameSync(pending, destination);
			return true;
		} finally {
			if (sameFile()) unlinkSync(pending);
		}
	} finally {
		parent.close();
	}
}
