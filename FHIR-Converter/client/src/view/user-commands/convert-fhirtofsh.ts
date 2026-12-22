/*!
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License. See License in the project root for license information.
 * 
 * ----------------------------------------------------
 * Copyright 2025 ServiceWell AB
 * 
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 * 
 *     http://www.apache.org/licenses/LICENSE-2.0
 * 
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as fs from 'node:fs/promises';
import { existsSync, readFileSync, statSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { parse } from 'jsonc-parser';
import { ConfigurationSection } from '../../core/common/constants/workspace-configuration';
import { convertResource, examplePath, exampleRevision, generateExample, GoFsh, probeGoFsh, resolveGoFsh, saveExample, saveProjectFile } from '../../core/gofsh';
import { duplicateExample, exampleFiles, readResource, validName, withExample } from '../../core/ig-example';
import { DataFshLink, SettingManager } from '../../core/settings/settings-manager';
import { captureProject, checkProject, Project, touchesDestination } from '../../core/project-directory';

const contextKey = ConfigurationSection + '.gofshAvailable';
const results = new Map<string, string>();
type Generation = { key: string; revision: string | null; jsonRevision?: string | null; mapping: string; project: Project };
const generations = new Map<string, Generation>();
const saves = new Map<string, Promise<boolean>>();
let available: Promise<GoFsh | undefined>;
let unavailable = false;
let workspaceState: vscode.Memento;
let guide: vscode.Uri;
const guidanceKey = ConfigurationSection + '.gofshSetupShown';

async function explainMissingTool(trigger: 'editor' | 'automatic' | 'command') {
	if (trigger !== 'command' && workspaceState.get<boolean>(guidanceKey)) return;
	await workspaceState.update(guidanceKey, true);
	const action = 'Open GoFSH setting';
	const prefix = trigger === 'automatic' ? 'IG example skipped. ' : '';
	void vscode.window.showInformationMessage(
		prefix + 'FLC could not verify the optional GoFSH CLI. Configure it to enable Convert to FSH and Add as an example. ' +
		'Review the setup guide for known security findings.',
		action, 'View setup guide'
	).then(choice => {
		if (choice === action) void vscode.commands.executeCommand('workbench.action.openSettings', ConfigurationSection + '.gofshPath');
		if (choice === 'View setup guide') void vscode.commands.executeCommand('markdown.showPreview', guide);
	});
}

function configuration() {
	const folder = vscode.workspace.workspaceFolders?.[0];
	if (!vscode.workspace.isTrusted || folder?.uri.scheme !== 'file') return;
	const root = folder.uri.fsPath;
	const examples = SettingManager.readConfig(root)?.includeInIG?.examples;
	if (examples?.enabled !== true || !Array.isArray(examples.generateExampleFrom)) return;
	const links = examples.generateExampleFrom.filter(link =>
		typeof link?.input === 'string' && link.input && (link.exampleName == null
			? typeof link.output === 'string' && link.output : validName(link.exampleName) && link.output == null));
	if (!links.length) return;
	return { root, examples, links };
}

function sameInvocation(tool: GoFsh, current: GoFsh | undefined) {
	return !!current && current.command === tool.command && current.args.length === tool.args.length &&
		current.args.every((arg, index) => arg === tool.args[index]);
}

// Re-resolve the executable and any script against every open workspace root.
// A path, its permissions or the selected workspace can change between probes.
async function lookup() {
	if (!vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.[0]?.uri.scheme !== 'file') return;
	const setting = () => vscode.workspace.getConfiguration(ConfigurationSection).get<string>('gofshPath', '');
	const folders = () => (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
	const configured = setting();
	const roots = folders();
	const tool = await resolveGoFsh(configured, roots);
	if (vscode.workspace.isTrusted && configured === setting() && JSON.stringify(roots) === JSON.stringify(folders())) return tool;
}

async function detect() {
	const tool = await lookup();
	if (tool && await probeGoFsh(tool, async () => sameInvocation(tool, await lookup()))) return tool;
}

function offerSetupForActiveResource() {
	if (!unavailable || !vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.[0]?.uri.scheme !== 'file' ||
		workspaceState.get<boolean>(guidanceKey)) return;
	const doc = vscode.window.activeTextEditor?.document;
	if (!doc || doc.isDirty || doc.uri.scheme !== 'file' || path.extname(doc.uri.fsPath) !== '.json') return;
	// Only inspect a small prefix of the open buffer. A Bundle can be many megabytes.
	const prefix = doc.getText(new vscode.Range(doc.positionAt(0), doc.positionAt(16384)));
	const type = parse(prefix)?.resourceType;
	if (typeof type === 'string' && type) void explainMissingTool('editor');
}

function refresh() {
	unavailable = false;
	void vscode.commands.executeCommand('setContext', contextKey, false);
	const pending = detect().catch(() => undefined);
	available = pending;
	void pending.then(tool => {
		if (pending !== available) return;
		unavailable = !tool;
		if (tool) return vscode.commands.executeCommand('setContext', contextKey, true);
		offerSetupForActiveResource();
	});
}

// Returning to VS Code after installing or removing the CLI should update the menus.
// Avoid spawning another version probe every time the window regains focus.
async function recheck() {
	const tool = await available;
	try {
		if (!tool || !sameInvocation(tool, await lookup())) refresh();
	} catch {
		refresh();
	}
}

export function registerExampleGeneration(context: vscode.ExtensionContext) {
	workspaceState = context.workspaceState;
	guide = vscode.Uri.joinPath(context.extensionUri, existsSync(context.asAbsolutePath('readme.md')) ? 'readme.md' : 'README.md');
	const watcher = vscode.workspace.createFileSystemWatcher('**/flc-config.yaml');
	context.subscriptions.push(watcher, watcher.onDidCreate(refresh), watcher.onDidChange(refresh), watcher.onDidDelete(refresh),
		vscode.workspace.onDidGrantWorkspaceTrust(refresh),
		vscode.workspace.onDidChangeWorkspaceFolders(() => { results.clear(); refresh(); }),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(ConfigurationSection + '.gofshPath')) refresh();
		}),
		vscode.window.onDidChangeActiveTextEditor(offerSetupForActiveResource),
		vscode.window.onDidChangeWindowState(state => { if (state.focused) void recheck(); }));
	refresh();
}

function mappingFor(input: string) {
	const config = configuration();
	const link: DataFshLink = config?.links.find(item =>
		!path.relative(path.resolve(config.root, item.input), input));
	// Snapshot just this mapping. Other examples may change independently.
	const mapping = link && JSON.stringify([
		config.root, config.examples.autoGenerateOnTransform, config.examples.outputExamplesFolder,
		config.examples.removeDuplicates, link.input, link.output, link.title, link.description, link.exampleName
	]);
	return { config, link, mapping };
}

function outputKey(output: string) {
	// Check an existing name on the destination volume without creating a probe file.
	// Use a parent if the example or its directory does not yet exist.
	for (let file = output; file !== path.dirname(file); file = path.dirname(file)) {
		const name = path.basename(file);
		const alternate = name.replace(/[a-z]/i, c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase());
		if (alternate === name) continue;
		const actual = statSync(file, { bigint: true, throwIfNoEntry: false });
		if (!actual) continue;
		const alias = statSync(path.join(path.dirname(file), alternate), { bigint: true, throwIfNoEntry: false });
		return alias && alias.dev === actual.dev && alias.ino === actual.ino ? output.toLowerCase() : output;
	}
	return output;
}

function reserve(root: string, output: string, mapping: string, json?: string): Generation {
	const generation = { project: captureProject(root), key: outputKey(output), revision: exampleRevision(output),
		jsonRevision: json ? exampleRevision(json) : undefined, mapping };
	generations.set(generation.key, generation);
	return generation;
}

// Reserve before the Engine or editor can yield to another transformation.
export function beginFhirTransformation(input: string): Generation | undefined {
	try {
		const { config, link, mapping } = mappingFor(input);
		if (link && config.examples.autoGenerateOnTransform === true) {
			if (link.exampleName) {
				const files = exampleFiles(config.root, link.exampleName);
				return reserve(config.root, files.review, mapping, files.json);
			}
			return reserve(config.root, examplePath(config.root, config.examples.outputExamplesFolder ?? '', link.output), mapping);
		}
	} catch {
		// Optional mapping errors are handled by generate and must not interrupt conversion.
	}
}

export function finishFhirTransformation(generation: Generation | undefined) {
	if (generation && generations.get(generation.key) === generation) generations.delete(generation.key);
}

// Associate the Engine's output with the actual input, independently of selection and editor layout.
export async function onFhirResult(input: string, result: string, generation: Generation | undefined) {
	if (path.extname(result).toLowerCase() !== '.json') return;
	results.set(path.resolve(result), input);
	await generate(result, input, true, generation);
}

function selectedJson(uri?: vscode.Uri) {
	const file = uri ?? vscode.window.activeTextEditor?.document.uri;
	if (!vscode.workspace.isTrusted || file?.scheme !== 'file' || path.extname(file.fsPath).toLowerCase() !== '.json' ||
		!existsSync(file.fsPath) || dirty(file.fsPath)) {
		vscode.window.showWarningMessage('Select a saved FHIR JSON file in a trusted workspace.');
		return;
	}
	return file.fsPath;
}

export async function convertToFshCommand(uri?: vscode.Uri) {
	const file = selectedJson(uri);
	if (!file) return;
	try {
		const tool = await available;
		if (!tool) return explainMissingTool('command');
		const json = await fs.readFile(file, 'utf8');
		const current = () => vscode.workspace.isTrusted && !dirty(file) && readFileSync(file, 'utf8') === json;
		const content = await convertResource(tool, json, async () => sameInvocation(tool, await lookup()) && current());
		if (!current()) return;
		const language = (await vscode.languages.getLanguages()).includes('fsh') ? 'fsh' : 'plaintext';
		const document = await vscode.workspace.openTextDocument({ language, content });
		await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.Beside });
	} catch {
		vscode.window.showWarningMessage('FLC could not convert the saved FHIR JSON to FSH. Check the resource and GoFSH installation.');
	}
}

export async function convertFhirToFshCommand(uri?: vscode.Uri) {
	const file = selectedJson(uri);
	if (file) await generate(file, results.get(path.resolve(file)) ?? file, false);
}

function dirty(file: string) {
	const key = outputKey(path.resolve(file));
	const pending = vscode.workspace.textDocuments.filter(doc => doc.isDirty && doc.uri.scheme === 'file');
	if (pending.some(doc => outputKey(path.resolve(doc.uri.fsPath)) === key)) return true;
	return pending.some(doc => touchesDestination(file, doc.uri.fsPath));
}

// New mappings keep the exact saved result as the only IG input. SUSHI must
// never compile the review rendering back into a second copy of this resource.
async function addExample(file: string, input: string, generation?: Generation) {
	const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
	if (!vscode.workspace.isTrusted || folder?.scheme !== 'file') return;
	const root = folder.fsPath;
	const automatic = !!generation;
	const project = generation?.project ?? captureProject(root);
	const config = path.join(root, 'flc-config.yaml');
	const configRevision = exampleRevision(config);
	const raw = configRevision === null ? '' : readFileSync(config, 'utf8');
	const bytes = readFileSync(file);
	const json = bytes.toString('utf8');
	const resource = readResource(json);
	const { link, mapping } = mappingFor(input);
	const relative = path.relative(root, input);
	if (!relative || path.isAbsolute(relative) || relative.split(path.sep)[0] === '..') {
		vscode.window.showWarningMessage('Select an input inside the first IG workspace folder.');
		return;
	}
	if (dirty(config) || dirty(file)) {
		vscode.window.showWarningMessage('Save flc-config.yaml and the FHIR result before adding the example.');
		return;
	}
	let name = link?.exampleName;
	let updated: string;
	if (!name) {
		if (automatic || link) return;
		const suggested = [resource.resourceType, resource.id].filter(Boolean).join('-');
		name = await vscode.window.showInputBox({
			title: 'Add as an example',
			prompt: 'Enter saves the original JSON in input/examples, review FSH in review/fsh and the mapping in flc-config.yaml.' +
				(SettingManager.readConfig(root)?.includeInIG?.examples?.autoGenerateOnTransform === true
					? ' This project updates examples automatically.' : ''),
			value: validName(suggested) ? suggested : 'Example',
			validateInput: value => validName(value) ? undefined : 'Enter a file name without a path. Use letters, digits, dots, underscores or hyphens.'
		});
		if (!name) return;
		try {
			updated = withExample(raw, relative, name);
		} catch {
			vscode.window.showWarningMessage('Cannot safely add this mapping. Check flc-config.yaml for disabled examples, duplicate names or unsupported YAML.');
			return;
		}
	}
	const files = exampleFiles(root, name);
	const sameFile = !path.relative(file, files.json);
	if (!generation) generation = reserve(root, files.review, mapping, files.json);
	try {
		if (generation.key !== outputKey(files.review) || generation.mapping !== mapping) return;
		if (updated && ((!sameFile && generation.jsonRevision !== null) || generation.revision !== null)) {
			vscode.window.showWarningMessage('An example file already exists. Choose a different name or review the existing mapping.');
			return;
		}
		const current = () => {
			checkProject(root, project);
			return generations.get(generation.key) === generation && vscode.workspace.isTrusted &&
				vscode.workspace.workspaceFolders?.[0]?.uri.fsPath === root && !dirty(file) && !dirty(config) &&
				!dirty(files.json) && !dirty(files.review) && exampleRevision(config) === configRevision &&
				exampleRevision(files.json) === generation.jsonRevision && exampleRevision(files.review) === generation.revision &&
				readFileSync(file).equals(bytes);
		};
		let fsh: string;
		const tool = await available;
		if (tool && current()) {
			try {
				fsh = await convertResource(tool, json, async () => sameInvocation(tool, await lookup()) && current());
			} catch {
				// A conversion error may be precisely what the user needs the Publisher to diagnose.
			}
		}
		if (current() && await duplicateExample(root, files.json, resource)) {
			vscode.window.showWarningMessage('Another IG JSON file already uses this resourceType and id. Resolve the duplicate before adding this example.');
			return;
		}
		if (!current()) {
			vscode.window.showWarningMessage('The example or its settings changed. Review the saved files and retry.');
			return;
		}
		if (!sameFile) {
			if (!await saveProjectFile(root, files.json, bytes, generation.jsonRevision, current, project)) {
				vscode.window.showWarningMessage('The example changed before JSON could be saved. Review the saved files and retry.');
				return;
			}
			generation.jsonRevision = exampleRevision(files.json);
		}
		if (!fsh) {
			const status = generation.revision === null ? 'The review FSH file is missing.' : 'The existing review FSH file is out of date.';
			vscode.window.showWarningMessage('Original JSON saved for IG validation. GoFSH could not render it. ' + status);
		} else {
			const review = '// Review only. Validate input/examples/' + name + '.json with the IG Publisher.\n' + fsh;
			if (!await saveExample(root, files.review, review, generation.revision, current, project)) {
				vscode.window.showWarningMessage('JSON saved. Review FSH changed and was not updated.');
				return;
			}
			generation.revision = exampleRevision(files.review);
		}
		if (updated && !await saveProjectFile(root, config, updated, configRevision, current, project)) {
			vscode.window.showWarningMessage('Example saved. flc-config.yaml changed, so the mapping was not added.');
			return;
		}
		if (!automatic) await vscode.window.showTextDocument(vscode.Uri.file(fsh ? files.review : files.json), { viewColumn: vscode.ViewColumn.Beside });
	} finally {
		if (!automatic) finishFhirTransformation(generation);
	}
}

async function generate(file: string, input: string, automatic: boolean, generation?: Generation) {
	try {
		const { config, link, mapping } = mappingFor(input);
		if (automatic) {
			if (!link) return;
			if (config.examples.autoGenerateOnTransform !== true) return;
		}
		if (!link || link.exampleName) {
			if (automatic && !generation) return;
			await addExample(file, input, generation);
			return;
		}
		if (!automatic) {
			vscode.window.showInformationMessage('This input has an existing FSH-only mapping. FLC will regenerate that file. To use original JSON for QA, see the IG example guide.');
		}
		const output = examplePath(config.root, config.examples.outputExamplesFolder ?? '', link.output);
		if (!automatic) generation = reserve(config.root, output, mapping);
		const key = outputKey(output);
		if (!generation || generations.get(key) !== generation || generation.mapping !== mapping) return;
		let detection = available;
		const tool = await detection;
		if (generations.get(key) !== generation) return;
		if (!tool) {
			if (detection === available && vscode.workspace.isTrusted) await explainMissingTool(automatic ? 'automatic' : 'command');
			return;
		}
		// Every config save starts a new probe, including edits to unrelated mappings.
		// Wait for the latest probe and keep the result only for the same invocation.
		async function sameTool() {
			while (detection !== available) {
				detection = available;
				const current = await detection;
				if (detection !== available) continue;
				if (!sameInvocation(tool, current)) return false;
			}
			return true;
		}
		if (dirty(file) || dirty(output)) {
			vscode.window.showWarningMessage('Save your FHIR result and FSH example before generating the IG example.');
			return;
		}
		// A replacement already in progress outlives even a cancelled successor.
		const saving = saves.get(key);
		if (saving) await saving.catch(() => undefined);
		checkProject(config.root, generation.project);
		const json = await fs.readFile(file, 'utf8');
		if (detection !== available && !await sameTool()) return;
		if (generations.get(key) !== generation || !vscode.workspace.isTrusted || detection !== available) return;
		const fsh = await generateExample(tool, json, link, async () => {
			const current = await lookup();
			checkProject(config.root, generation.project);
			return sameInvocation(tool, current) && generations.get(key) === generation &&
				vscode.workspace.isTrusted && mappingFor(input).mapping === generation.mapping;
		});
		if (detection !== available && !await sameTool()) return;
		if (generations.get(key) !== generation || !vscode.workspace.isTrusted || detection !== available) return;
		// A save clears isDirty and can precede the config watcher. Re-read both at publication.
		const stillCurrent = () => generations.get(key) === generation && vscode.workspace.isTrusted &&
			detection === available && !dirty(file) && !dirty(output) && readFileSync(file, 'utf8') === json &&
			mappingFor(input).mapping === generation.mapping;
		checkProject(config.root, generation.project);
		if (!stillCurrent()) return;
		const save = saveExample(config.root, output, fsh, generation.revision, stillCurrent, generation.project);
		saves.set(key, save);
		try {
			if (!await save) {
				if (stillCurrent()) vscode.window.showWarningMessage('IG example changed during generation. Review the file before trying again.');
				return;
			}
		} finally {
			saves.delete(key);
		}
		if (!automatic && generations.get(key) === generation) {
			await vscode.window.showTextDocument(vscode.Uri.file(output), { viewColumn: vscode.ViewColumn.Four });
		}
	} catch (error) {
		if (generation && generations.get(generation.key) !== generation) return;
		if (error.code === 'FLC_LINK_UNAVAILABLE') {
			vscode.window.showWarningMessage('Creating a new IG example requires hard links. Select an output folder on a filesystem that supports hard links.');
			return;
		}
		// CLI errors may contain resource content. Do not copy them to telemetry or the output channel.
		vscode.window.showWarningMessage('FLC could not generate the IG example. Check the mapped paths, FHIR JSON and external GoFSH installation.');
		refresh();
	} finally {
		if (!automatic) finishFhirTransformation(generation);
	}
}
