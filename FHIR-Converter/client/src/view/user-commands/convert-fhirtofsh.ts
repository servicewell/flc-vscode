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
import { ConfigurationSection } from '../../core/common/constants/workspace-configuration';
import { examplePath, exampleRevision, generateExample, GoFsh, probeGoFsh, resolveGoFsh, saveExample } from '../../core/gofsh';
import { DataFshLink, SettingManager } from '../../core/settings/settings-manager';
import { captureProject, checkProject, Project, touchesDestination } from '../../core/project-directory';

const contextKey = ConfigurationSection + '.gofshAvailable';
const results = new Map<string, string>();
type Generation = { key: string; revision: string | null; mapping: string; project: Project };
const generations = new Map<string, Generation>();
const saves = new Map<string, Promise<boolean>>();
let available: Promise<GoFsh | undefined>;
let workspaceState: vscode.Memento;
let guide: vscode.Uri;
const guidanceKey = ConfigurationSection + '.gofshSetupShown';

async function explainMissingTool(automatic: boolean) {
	if (automatic && workspaceState.get<boolean>(guidanceKey)) return;
	await workspaceState.update(guidanceKey, true);
	const action = 'Open GoFSH setting';
	void vscode.window.showInformationMessage(
		'IG example skipped. GoFSH is optional and its dependencies have known security findings. ' +
		'Review the setup guide before installing a CLI separately. Choose a trusted executable outside the workspace.',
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
		typeof link?.input === 'string' && link.input && typeof link.output === 'string' && link.output);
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
	if (!configuration()) return;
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

function refresh() {
	const pending = detect().catch(() => undefined);
	available = pending;
	void pending.then(tool => {
		if (pending === available) return vscode.commands.executeCommand('setContext', contextKey, !!tool);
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
		config.examples.removeDuplicates, link.input, link.output, link.title, link.description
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

function reserve(root: string, output: string, mapping: string) {
	const generation = { project: captureProject(root), key: outputKey(output), revision: exampleRevision(output), mapping };
	generations.set(generation.key, generation);
	return generation;
}

// Reserve before the Engine or editor can yield to another transformation.
export function beginFhirTransformation(input: string): Generation | undefined {
	try {
		const { config, link, mapping } = mappingFor(input);
		if (link && config.examples.autoGenerateOnTransform === true) {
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
	await generate(result, input, true, generation);
}

export async function convertFhirToFshCommand(uri?: vscode.Uri) {
	const file = uri ?? vscode.window.activeTextEditor?.document.uri;
	if (file?.scheme !== 'file' || path.extname(file.fsPath).toLowerCase() !== '.json') {
		vscode.window.showWarningMessage('Select a saved FHIR JSON result for a configured IG example.');
		return;
	}
	await generate(file.fsPath, results.get(path.resolve(file.fsPath)) ?? file.fsPath, false);
}

function dirty(file: string) {
	const key = outputKey(path.resolve(file));
	const pending = vscode.workspace.textDocuments.filter(doc => doc.isDirty && doc.uri.scheme === 'file');
	if (pending.some(doc => outputKey(path.resolve(doc.uri.fsPath)) === key)) return true;
	return pending.some(doc => touchesDestination(file, doc.uri.fsPath));
}

async function generate(file: string, input: string, automatic: boolean, generation?: Generation) {
	try {
		const { config, link, mapping } = mappingFor(input);
		if (automatic) {
			if (!link) return;
			results.set(path.resolve(file), input);
			if (config.examples.autoGenerateOnTransform !== true) return;
		}
		if (!link) {
			vscode.window.showWarningMessage('Enable IG examples in a trusted workspace and select a result matching generateExampleFrom.');
			return;
		}
		const output = examplePath(config.root, config.examples.outputExamplesFolder ?? '', link.output);
		if (!automatic) generation = reserve(config.root, output, mapping);
		const key = outputKey(output);
		if (!generation || generations.get(key) !== generation || generation.mapping !== mapping) return;
		let detection = available;
		const tool = await detection;
		if (generations.get(key) !== generation) return;
		if (!tool) {
			if (detection === available && vscode.workspace.isTrusted) await explainMissingTool(automatic);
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
