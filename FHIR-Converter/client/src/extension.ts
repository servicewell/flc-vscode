/*!
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License. See License in the project root for license information.
 * 
 * -------------------------------------------------------
 * Copyright 2025 Service Well AB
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

import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { LanguageClient } from 'vscode-languageclient';
import * as configurationConstants from './core/common/constants/workspace-configuration';
import { checkCreateFolders } from './core/common/utils/file-utils';
import { globals } from './core/globals';
import { createLanguageClient } from './core/language-client/language-client';
import { SettingManager } from './core/settings/settings-manager';
import { Reporter } from './telemetry/telemetry';
import { registerAiAssistance } from './view/ai-assistance';
import { registerCommand } from './view/common/commands/register-command';
import { setStatusBar } from './view/common/status-bar/set-status-bar';
import { DataKey } from './core/common/constants/workspace-state';
import { convertCommand } from './view/user-commands/convert';
import { convertFhirToFshCommand, convertToFshCommand, registerExampleGeneration } from './view/user-commands/convert-fhirtofsh';
import { createConverterWorkspaceCommand } from './view/user-commands/create-converter-workspace';
import { updateTemplateFolderCommand } from './view/user-commands/update-template-folder';
import { batchConvertCommand } from './view/user-commands/convert-batch';
import { selectDataCommand } from './view/user-commands/select-data';
import { selectTemplateCommand } from './view/user-commands/select-template';

export const logChannel = vscode.window.createOutputChannel('FLC for VS Code');
let client: LanguageClient;

export async function activate(context: vscode.ExtensionContext) {
	context.subscriptions.push(logChannel);
	registerAiAssistance(context);
	registerExampleGeneration(context);

	let converterStartup: Promise<void> | undefined;
	const startConverter = () => converterStartup ??= activateConverter(context).catch(error => {
		converterStartup = undefined;
		throw error;
	});
	// Background startup must leave the registered commands available for retry.
	const startInBackground = () => startConverter().catch(error => logChannel.appendLine(String(error)));
	// Capture the selected input now. Startup may yield while a different file is selected.
	const convert = (syntax: boolean, profile: boolean) => () => convertCommand(syntax, profile, {
		dataFile: context.workspaceState.get<string>(DataKey), startConverter,
	});
	const convertWithoutValidation = convert(false, false);
	for (const [command, run] of Object.entries({
		convert: convert(true, false),
		convertWithProfileValidation: convert(true, true),
		convertWithoutSyntaxValidation: convertWithoutValidation,
		convertWithoutValidation,
	})) {
		registerCommand(context, `vscode-fhir-liquid-converter.${command}`, run);
	}
	// Workspace creation must still be available when the current project cannot start.
	registerCommand(context, 'vscode-fhir-liquid-converter.createConverterWorkspace', createConverterWorkspaceCommand);
	registerCommand(context, 'vscode-fhir-liquid-converter.convertFhirToFsh', convertFhirToFshCommand);
	registerCommand(context, 'vscode-fhir-liquid-converter.convertToFsh', convertToFshCommand);
	const converterCommands = {
		updateTemplateFolder: updateTemplateFolderCommand,
		batchConvert: batchConvertCommand,
		selectData: selectDataCommand,
		selectTemplate: selectTemplateCommand,
	};
	for (const [command, run] of Object.entries(converterCommands)) {
		registerCommand(context, `vscode-fhir-liquid-converter.${command}`, async (uri: vscode.Uri) => {
			await startConverter();
			return run(uri);
		});
	}

	context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(document => {
		if (document.fileName.endsWith('.liquid') && vscode.workspace.getWorkspaceFolder(document.uri)) {
			void startInBackground();
		}
	}));
	if ((await vscode.workspace.findFiles('**/*.liquid', '**/{.agents,.claude,.github,node_modules}/**', 1)).length) {
		await startInBackground();
	}
}

async function activateConverter(context: vscode.ExtensionContext) {
	logChannel.appendLine(`${logChannel.name} starting up...`);
	const settings = new SettingManager(context, configurationConstants.ConfigurationSection);

	// Resolve base path for result folder: prefer workspace, fallback to storage or temp
	const workspacePath =
		vscode.workspace.workspaceFolders?.[0].uri.fsPath ??
		context.storageUri?.fsPath ??
		context.globalStorageUri.fsPath ??
		require('os').tmpdir();

	// Get result folder from config, or use default 'flc-generated' if none is set
	let resultFolder: string | undefined = settings.getWorkspaceConfiguration(configurationConstants.ResultFolderKey);

	if (!resultFolder) {
		resultFolder = 'flc-generated'; // default, also matches package.json configuration default
	}

	// Ensure it's absolute path relative to workspace root
	const resultFolderPath = path.resolve(workspacePath, resultFolder);
	checkCreateFolders(resultFolderPath);

	await settings.updateWorkspaceConfiguration(configurationConstants.ResultFolderKey, resultFolderPath);

	// Publish only a fully initialized client. Keep attempt-local resources out of
	// context.subscriptions until startup succeeds so a retry cannot duplicate them.
	const previousSettings = globals.settingManager;
	const pending = createLanguageClient(context);
	const resources: vscode.Disposable[] = [];
	try {
		pending.start();
		await pending.onReady();
		globals.settingManager = settings;
		resources.push(new Reporter(context));
		resources.push(setStatusBar());
		await updateTemplateFolderToWorkspaceFolder();
		resources.push(vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(`${configurationConstants.ConfigurationSection}.${configurationConstants.TemplateFolderKey}`)) {
				return updateTemplateFolderToWorkspaceFolder();
			}
		}));
		context.subscriptions.push(...resources);
		client = pending;
	} catch (error) {
		globals.settingManager = previousSettings;
		for (const resource of resources.reverse()) {
			resource.dispose();
		}
		await pending.stop().catch(stopError => logChannel.appendLine(String(stopError)));
		throw error;
	}
	logChannel.appendLine(`✅ ${logChannel.name} is ready.`);
}


export function deactivate(context: vscode.ExtensionContext): Thenable<void> | undefined {
	// Stops the language client if it was created
	if (!client) {
		return undefined;
	}
	return client.stop();
}

function updateTemplateFolderToWorkspaceFolder() {
	const workspacePath = vscode.workspace.workspaceFolders?.[0].uri.fsPath;
	const key = configurationConstants.TemplateFolderKey;
	const configured: string = globals.settingManager.getWorkspaceConfiguration(key);
	const folder = configured || 'input/flc/templates';
	const templateFolder = configurationConstants.resolveTemplateFolder(workspacePath, configured);
	if (!templateFolder || !fs.statSync(templateFolder, { throwIfNoEntry: false })?.isDirectory()) {
		const message = `${logChannel.name}: Could not find template folder at ${templateFolder || folder}.`;
		logChannel.appendLine(message);
		vscode.window.showWarningMessage(message);
		return globals.settingManager.updateWorkspaceState(key, undefined);
	}
	return globals.settingManager.updateWorkspaceState(key, templateFolder);
}
