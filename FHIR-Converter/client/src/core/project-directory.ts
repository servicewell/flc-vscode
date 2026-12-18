// Copyright Service Well AB. Licensed under Apache-2.0.
import { closeSync, constants, fstatSync, lstatSync, openSync, realpathSync, statSync } from 'node:fs';
import { createDirectory } from './create-directory';
import * as path from 'node:path';

type Identity = Pick<import('node:fs').BigIntStats, 'dev' | 'ino'>;
export type Project = Identity & { base: string };

function sameDirectory(actual: import('node:fs').BigIntStats, expected: Identity) {
	if (!actual.isDirectory() || !actual.ino || actual.dev !== expected.dev || actual.ino !== expected.ino) {
		throw new Error('Output directory changed');
	}
}

export function checkProject(root: string, project: Project) {
	sameDirectory(statSync(root, { bigint: true }), project);
	if (realpathSync.native(root) !== project.base) throw new Error('Output directory changed');
}

export function captureProject(root: string): Project {
	const base = realpathSync.native(root);
	const { dev, ino } = lstatSync(base, { bigint: true });
	const project = { base, dev, ino };
	checkProject(root, project);
	return project;
}

// A moved destination may have neither a file ID nor a realpath. Compare the
// remaining components below the nearest shared directory, including aliases.
export function touchesDestination(target: string, file: string) {
	let ancestor = target;
	let destination = statSync(ancestor, { bigint: true, throwIfNoEntry: false });
	while (!destination && ancestor !== path.dirname(ancestor)) {
		ancestor = path.dirname(ancestor);
		destination = statSync(ancestor, { bigint: true, throwIfNoEntry: false });
	}
	if (!destination) throw new Error('Cannot identify the destination');
	const suffix = path.relative(ancestor, target);
	const contains = (base: string, candidate: string) => {
		const relative = path.relative(base, candidate);
		return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
	};
	if (contains(target, file)) return true;
	for (let current = file; ; current = path.dirname(current)) {
		const item = statSync(current, { bigint: true, throwIfNoEntry: false });
		if (item && destination.dev === item.dev && destination.ino === item.ino) {
			const mapped = path.join(current, suffix);
			// A missing name cannot itself be probed for case or Unicode aliases.
			if (contains(mapped, file) || (suffix && contains(mapped.normalize().toLowerCase(), file.normalize().toLowerCase()))) return true;
		}
		if (!destination.isDirectory() || current === path.dirname(current)) break;
	}
	return false;
}

export async function outputDirectory(root: string, parent: string, project: Project, beforeCreate: () => void) {
	const relative = path.relative(root, parent);
	if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
		throw new Error('Invalid project directory');
	}
	const { base } = project;
	const ancestors = new Map<string, import('node:fs').BigIntStats>();
	const check = () => {
		// Follow only the selected workspace root. Reject changes to any descendant.
		checkProject(root, project);
		for (const [file, info] of ancestors) sameDirectory(lstatSync(file, { bigint: true }), info);
	};

	let directory = base;
	let identity: Identity = project;
	let fd: number | undefined;
	const close = () => {
		if (fd !== undefined) closeSync(fd);
		fd = undefined;
	};
	const boundPath = () => fd === undefined ? directory : '/proc/self/fd/' + fd;
	function bind(file: string, expected: Identity) {
		if (process.platform !== 'linux') return;
		// Open the child relative to the still-open parent. Never fall back to a
		// pathname if procfs or O_NOFOLLOW is unavailable on the Linux host.
		const next = openSync(file, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
		try {
			sameDirectory(fstatSync(next, { bigint: true }), expected);
			close();
			fd = next;
		} catch (error) {
			closeSync(next);
			throw error;
		}
	}
	try {
		check();
		bind(base, project);
		for (const part of relative.split(path.sep).filter(Boolean)) {
			const child = path.join(boundPath(), part);
			check();
			let info = lstatSync(child, { bigint: true, throwIfNoEntry: false });
			if (!info) {
				beforeCreate();
				check();
				await createDirectory(child, identity);
				check();
				info = lstatSync(child, { bigint: true });
			}
			if (!info.isDirectory()) throw new Error('Unsafe output directory');
			bind(child, info);
			identity = info;
			directory = path.join(directory, part);
			ancestors.set(directory, info);
			check();
		}
		if (path.relative(directory, realpathSync.native(parent))) throw new Error('Output directory changed');
		return { directory: boundPath(), identity, check, close };
	} catch (error) {
		close();
		throw error;
	}
}
