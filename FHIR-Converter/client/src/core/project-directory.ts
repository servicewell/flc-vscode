// Copyright Service Well AB. Licensed under Apache-2.0.
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, realpathSync, statSync } from 'node:fs';
import * as path from 'node:path';

// Check each path component before creating the next. Keep directory identity
// across staging, including on hosts without descriptor-relative path support.
export function outputDirectory(root: string, parent: string) {
	const relative = path.relative(root, parent);
	if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
		throw new Error('Invalid project directory');
	}
	const base = realpathSync.native(root);
	const ancestors = new Map<string, import('node:fs').BigIntStats>();
	const original = lstatSync(base, { bigint: true });
	const same = (actual: import('node:fs').BigIntStats, expected: import('node:fs').BigIntStats) => {
		if (!actual.isDirectory() || actual.dev !== expected.dev || actual.ino !== expected.ino) {
			throw new Error('Output directory changed');
		}
	};
	const check = () => {
		// Follow only the selected workspace root. Reject changes to any descendant.
		same(statSync(root, { bigint: true }), original);
		if (path.relative(base, realpathSync.native(root))) throw new Error('Output directory changed');
		for (const [file, info] of ancestors) same(lstatSync(file, { bigint: true }), info);
	};

	let directory = base;
	let fd: number | undefined;
	const close = () => {
		if (fd !== undefined) closeSync(fd);
		fd = undefined;
	};
	const boundPath = () => fd === undefined ? directory : '/proc/self/fd/' + fd;
	function bind(file: string, expected: import('node:fs').BigIntStats) {
		if (process.platform !== 'linux') return;
		// Open the child relative to the still-open parent. Never fall back to a
		// pathname if procfs or O_NOFOLLOW is unavailable on the Linux host.
		const next = openSync(file, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
		try {
			same(fstatSync(next, { bigint: true }), expected);
			close();
			fd = next;
		} catch (error) {
			closeSync(next);
			throw error;
		}
	}
	try {
		check();
		bind(base, original);
		for (const part of relative.split(path.sep).filter(Boolean)) {
			const child = path.join(boundPath(), part);
			// Node has no portable mkdirat. On other hosts recheck the complete
			// chain synchronously on both sides of each individual operation.
			check();
			let info = lstatSync(child, { bigint: true, throwIfNoEntry: false });
			if (!info) {
				check();
				mkdirSync(child);
				info = lstatSync(child, { bigint: true });
			}
			if (!info.isDirectory()) throw new Error('Unsafe output directory');
			bind(child, info);
			directory = path.join(directory, part);
			ancestors.set(directory, info);
			check();
		}
		if (path.relative(directory, realpathSync.native(parent))) throw new Error('Output directory changed');
		return { directory: fd !== undefined || lstatSync(root).isSymbolicLink() ? boundPath() : parent, check, close };
	} catch (error) {
		close();
		throw error;
	}
}
