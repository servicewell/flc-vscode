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
	let directory = base;
	for (const part of relative.split(path.sep).filter(Boolean)) {
		directory = path.join(directory, part);
		try { mkdirSync(directory); } catch (error) {
			if (error.code !== 'EEXIST') throw error;
		}
		if (!lstatSync(directory).isDirectory()) throw new Error('Unsafe output directory');
	}
	const original = lstatSync(directory, { bigint: true });
	const check = () => {
		// The selected workspace can itself be a link. Never accept one below it.
		const current = relative ? lstatSync(parent, { bigint: true }) : statSync(root, { bigint: true });
		if (!current.isDirectory() || current.ino !== original.ino || current.dev !== original.dev ||
			path.relative(directory, realpathSync.native(parent))) throw new Error('Output directory changed');
	};
	check();
	// Linux exposes descriptor-relative paths to Node through procfs.
	if (process.platform !== 'linux') {
		return { directory: lstatSync(root).isSymbolicLink() ? directory : parent, check, close() {} };
	}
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
