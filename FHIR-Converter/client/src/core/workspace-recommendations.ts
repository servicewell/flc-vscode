// Copyright Service Well AB. Licensed under Apache-2.0.
import { applyEdits, modify, parse, ParseError } from 'jsonc-parser';
import * as path from 'node:path';

export const fshCompanion = 'FHIR-Shorthand.vscode-fsh';

function object(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

// A folder uses a top-level recommendation list. A saved workspace nests it
// under extensions. Only modify the relevant path in existing JSONC files.
export function recommendFsh(source: string, workspace?: { file: string; root: string }): string {
	const errors: ParseError[] = [];
	const config = parse(source, errors, { allowTrailingComma: true });
	if (errors.length || !object(config)) throw new Error('Fix the workspace JSON before adding recommendations.');

	const section = workspace ? config.extensions : config;
	if (section !== undefined && !object(section)) throw new Error('Expected an extensions object.');
	const suggestions = object(section) ? section : {};
	const names = (key: string) => {
		const value = suggestions[key];
		if (value === undefined) return [];
		if (!Array.isArray(value) || value.some(id => typeof id !== 'string')) {
			throw new Error('Expected a list of extension identifiers in ' + key + '.');
		}
		return value.map(id => id.toLowerCase());
	};

	const recommendations = names('recommendations');
	const unwanted = names('unwantedRecommendations');
	let text = source;
	const add = (keys: (string | number)[], value: unknown) => {
		text = applyEdits(text, modify(text, keys, value, {
			formattingOptions: { insertSpaces: false, tabSize: 4, eol: source.includes('\r\n') ? '\r\n' : '\n' }
		}));
	};
	if (workspace) {
		const folders = config.folders;
		if (folders !== undefined && !Array.isArray(folders)) throw new Error('Expected a workspace folders list.');
		if (Array.isArray(folders) && folders.length) {
			const first = folders[0]?.path;
			if (typeof first !== 'string' || path.relative(path.resolve(path.dirname(workspace.file), first), workspace.root)) {
				throw new Error('Select a workspace with this IG as its first folder, or choose a new workspace file.');
			}
		} else {
			add(['folders'], [{ path: path.relative(path.dirname(workspace.file), workspace.root) || '.' }]);
		}
	}
	if (![...recommendations, ...unwanted].includes(fshCompanion.toLowerCase())) {
		const keys = workspace ? ['extensions', 'recommendations'] : ['recommendations'];
		if (suggestions.recommendations === undefined) add(keys, [fshCompanion]);
		else add([...keys, -1], fshCompanion);
	}
	return text;
}
