// Copyright Service Well AB. Licensed under Apache-2.0.
import { dump, load } from 'js-yaml';
import { isDeepStrictEqual } from 'node:util';
import { lstatSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import * as path from 'node:path';
import type { ConfigSettings, DataFshLink } from './settings/settings-manager';

export function validName(name: string) {
	return typeof name === 'string' && /^[a-z0-9][a-z0-9._-]{0,149}$/i.test(name) &&
		!name.endsWith('.') && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name);
}

export function exampleFiles(root: string, name: string) {
	if (!validName(name)) throw new Error('Invalid example name');
	return {
		json: path.join(root, 'input/examples', name + '.json'),
		review: path.join(root, 'review/fsh', name + '.fsh'),
		config: path.join(root, 'flc-config.yaml')
	};
}

export function readResource(content: string) {
	const resource = JSON.parse(content.replace(/^\uFEFF/, ''));
	if (typeof resource?.resourceType !== 'string' || !resource.resourceType) throw new Error('Expected FHIR JSON');
	return resource as { resourceType: string; id?: string };
}

// Check resource identity independently of file names. Do not follow links to other projects.
export async function duplicateExample(root: string, target: string, resource: ReturnType<typeof readResource>) {
	if (!resource.id) return false;
	const input = path.join(root, 'input');
	for (const dir of [input, path.join(input, 'examples'), path.join(input, 'resources')]) {
		const stat = lstatSync(dir, { throwIfNoEntry: false });
		if (stat && !stat.isDirectory()) throw new Error('Unsafe IG directory');
		if (!stat || dir === input) continue;
		for (const entry of await readdir(dir, { withFileTypes: true })) {
			const file = path.join(dir, entry.name);
			if (!entry.isFile() || !/\.json$/i.test(file) || !path.relative(target, file)) continue;
			let other: ReturnType<typeof readResource>;
			const content = await readFile(file, 'utf8');
			try { other = readResource(content); } catch { continue; }
			if (other.resourceType === resource.resourceType && other.id === resource.id) return true;
		}
	}
	return false;
}

// Add one block to ordinary block YAML without re-serializing unrelated settings
// or losing comments. Verify the parsed result, including every existing value.
export function withExample(raw: string, input: string, name: string): string {
	if (!validName(name) || !input || path.isAbsolute(input) || input.split(/[\\/]/).includes('..')) {
		throw new Error('Invalid example mapping');
	}
	const link: DataFshLink = { input: input.split(path.sep).join('/'), exampleName: name };
	const config: ConfigSettings = load(raw) ?? {};
	const ig = config.includeInIG;
	const examples = ig?.examples;
	const links = examples?.generateExampleFrom;
	if (examples?.enabled === false || (links != null && (!Array.isArray(links) || examples.enabled !== true)) ||
		links?.some(item => !item?.input || !path.relative(item.input, input) ||
			item.exampleName?.toLowerCase() === name.toLowerCase())) {
		throw new Error('Disabled or conflicting example mapping');
	}
	const fresh = { enabled: true, autoGenerateOnTransform: false, generateExampleFrom: [link] };
	const expected = { ...config, includeInIG: { ...ig, examples: examples
		? { ...examples, enabled: true, generateExampleFrom: [...(links ?? []), link] } : fresh } };
	const eol = raw.includes('\r\n') ? '\r\n' : '\n';
	const block = (value: object, indent: number) => dump(value, { lineWidth: -1 }).trimEnd()
		.split('\n').map(line => ' '.repeat(indent) + line + eol).join('');
	let result: string;
	if (!ig && !raw.trim().startsWith('{')) {
		result = raw + (raw && !raw.endsWith('\n') ? eol : '') + block({ includeInIG: expected.includeInIG }, 0);
	} else if (raw.trim().startsWith('{')) {
		// JSON is a supported config format. Only reformat a strict JSON document.
		JSON.parse(raw);
		result = JSON.stringify(expected, null, 2).replace(/\n/g, eol) + eol;
	} else {
		// Insert at the start of the target block. An empty flow sequence can be expanded.
		const key = !examples ? 'includeInIG' : links != null ? 'generateExampleFrom' : 'examples';
		const header = new RegExp('^( *)' + key + ':[ \\t]*(\\[\\])?([ \\t]*(?:#.*)?)\\r?$', 'm');
		const match = header.exec(raw);
		if (!match) throw new Error('Unsupported mapping structure');
		const after = raw.slice(match.index + match[0].length).replace(/^\n/, '');
		const indent = after.match(/^( +)(?![ #\r\n])/m)?.[1].length;
		const width = indent > match[1].length && !match[2] ? indent : match[1].length + 2;
		const insert = !examples ? { examples: fresh } : links ? [link] :
			{ ...(examples.enabled == null ? { enabled: true } : {}), generateExampleFrom: [link] };
		result = raw.slice(0, match.index) + match[1] + key + ':' + (match[3] ? ' ' + match[3].trim() : '') +
			eol + block(insert, width) + after;
		if (links) expected.includeInIG.examples.generateExampleFrom = [link, ...links];
	}
	if (!isDeepStrictEqual(load(result), expected)) throw new Error('Unsafe configuration edit');
	return result;
}
