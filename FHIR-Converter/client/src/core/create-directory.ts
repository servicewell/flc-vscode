// Copyright Service Well AB. Licensed under Apache-2.0.
import { execFile } from 'node:child_process';
import { BigIntStats, closeSync, constants, fstatSync, mkdirSync, openSync } from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';

type Identity = Pick<BigIntStats, 'dev' | 'ino'>;

// Each operation creates exactly one name, relative to a verified open directory.
// Never fall back to a path-based mkdir after an unsupported or failed operation.
export async function createDirectory(file: string, parent: Identity, mode = 0o777) {
	const directory = path.dirname(file);
	const leaf = path.basename(file);
	if (!parent.ino || !leaf || leaf === '.' || leaf === '..') throw new Error('Invalid project directory');
	if (process.platform === 'linux') {
		const bound = /^\/proc\/self\/fd\/(\d+)$/.exec(directory);
		const fd = bound ? Number(bound[1]) : openSync(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
		try {
			const info = fstatSync(fd, { bigint: true });
			if (!info.isDirectory() || info.dev !== parent.dev || info.ino !== parent.ino) throw new Error('Output directory changed');
			mkdirSync(path.join('/proc/self/fd', String(fd), leaf), { mode });
		} finally {
			if (!bound) closeSync(fd);
		}
		return;
	}
	if (process.platform !== 'win32' && process.platform !== 'darwin') throw new Error('Directory handles unavailable');
	// TypeScript modules live in out/core. The packaged bundle lives in out.
	const out = path.basename(__dirname) === 'core' ? path.dirname(__dirname) : __dirname;
	try {
		await promisify(execFile)('dotnet', [
			path.join(out, 'FLC.Directory.dll'), directory, String(parent.dev), String(parent.ino), leaf, String(mode & 0o777)
		], { cwd: out, windowsHide: true, timeout: 15000 });
	} catch {
		throw new Error('Cannot safely create the project directory. Check for changes, permissions and the .NET 10 runtime.');
	}
}
