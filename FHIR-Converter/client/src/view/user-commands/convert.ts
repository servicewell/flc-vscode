/*!
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License. See License in the project root for license information.
 * 
 * Copyright 2025 Service Well AB
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as vscode from 'vscode';
import * as engineConstants from '../../core/common/constants/engine';
import * as configurationConstants from '../../core/common/constants/workspace-configuration';
import * as stateConstants from '../../core/common/constants/workspace-state';
import { ConverterEngineFactory } from '../../core/converter/converter-factory';
import { globals } from '../../core/globals';
import localize from '../../i18n/localize';
import * as unusedSegmentsDiagnostic from '../common/diagnostic/used-segments-diagnostic';
import { showDifferentialView } from '../common/editor/show-differential-view';
import { showResultEditor } from '../common/editor/show-result-editor';
import * as interaction from '../common/file-dialog/file-dialog-interaction';
import { logChannel } from '../../extension';
import * as path from 'path';
import * as fs from 'fs';
import { beginFhirTransformation, finishFhirTransformation, onFhirResult } from './convert-fhirtofsh';

// Only replace the output we displayed. Other tabs can share the result column.
let lastOutput: { result: string; original?: string } | undefined;

async function closePreviousOutput() {
	const previous = lastOutput;
	lastOutput = undefined;
	if (!previous) {
		return;
	}
	const group = vscode.window.tabGroups.all.find(g => g.viewColumn === vscode.ViewColumn.Three);
	const tab = group?.tabs.find(({ input, isDirty, isPinned }) => {
		if (isDirty || isPinned) {
			return false;
		}
		if (previous.original) {
			return input instanceof vscode.TabInputTextDiff
				&& input.original.toString() === previous.original && input.modified.toString() === previous.result;
		}
		return input instanceof vscode.TabInputText && input.uri.toString() === previous.result;
	});
	if (tab) {
		await vscode.window.tabGroups.close(tab, true);
	}
}

export async function convertCommand(syntaxValidation: boolean, profileValidation: boolean,
	request?: { dataFile: string | undefined; startConverter: () => Promise<void> }) {
	// Add conversion bar
	const conversionBar: vscode.StatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
	conversionBar.text = '$(sync~spin) Converting...';
	conversionBar.show();

	let generation: ReturnType<typeof beginFhirTransformation>;
	try {
		const dataFile = request ? request.dataFile : globals.settingManager.getWorkspaceState(stateConstants.DataKey);
		generation = beginFhirTransformation(dataFile);
		if (request) await request.startConverter();

		// Check whether there is any template not saved and ask if users want to save it
		const unsavedTemplates: vscode.TextDocument[] = interaction.getUnsavedFiles(engineConstants.TemplateFileExt);
		if (unsavedTemplates.length > 0) {
			await interaction.askSaveFiles(unsavedTemplates, localize('message.saveTemplatesBeforeRefresh'), localize('message.save'), localize('message.ignore'));
		}

		// Check whether data file is dirty and not saved and ask if users want to save it
		const doc = interaction.isDirtyFile(dataFile);
		if (doc) {
			await interaction.askSaveFiles([doc], localize('message.saveDataBeforeRefresh'), localize('message.save'), localize('message.ignore'));
		}
		
		// create the converter
		const converter = ConverterEngineFactory.getInstance().createConverter();

		// Execute the conversion process
		const result = await converter.convert(dataFile, syntaxValidation, profileValidation);

		// Add trace info to the template
		const enableUnusedSegmentsDiagnostic = globals.settingManager.getWorkspaceConfiguration(configurationConstants.enableUnusedSegmentsDiagnosticKey);
		if (enableUnusedSegmentsDiagnostic && result.traceInfo) {
			const traceInfo = result.traceInfo;
			unusedSegmentsDiagnostic.updateDiagnostics(vscode.Uri.file(dataFile), traceInfo['UnusedSegments']);
		} else {
			unusedSegmentsDiagnostic.clearDiagnostics();
		}
		
		// Open the data in the editor
		await vscode.window.showTextDocument(vscode.Uri.file(dataFile), {
			viewColumn: vscode.ViewColumn.One
		});
		
		// Open the template in the editor
		const templateFile = globals.settingManager.getWorkspaceState(stateConstants.TemplateKey);
		await vscode.window.showTextDocument(vscode.Uri.file(templateFile), {
			viewColumn: vscode.ViewColumn.Two,
		});
		
		await closePreviousOutput();
		if (fs.existsSync(result.resultFile)) {
			const enableDiff = globals.settingManager.getWorkspaceConfiguration(configurationConstants.enableDiffViewKey);
			const history = enableDiff ? converter.getHistory(result.resultFile) : [];
			const current = vscode.Uri.file(result.resultFile);
			if (history.length > 1 && path.normalize(history[0]) === path.normalize(result.resultFile)) {
				const original = vscode.Uri.file(history[1]);
				await showDifferentialView(original, current);
				lastOutput = { result: current.toString(), original: original.toString() };
			} else {
				await showResultEditor(current);
				lastOutput = { result: current.toString() };
			}
		}

		if (result.validationErrorMessage) {
			// Validation details can contain resource values. Keep them out of the Output log.
			const message = localize('message.outputValidationErrorFromEngine');
			logChannel.appendLine(message);
			vscode.window.showWarningMessage(message + ' ' + result.validationErrorMessage);
		} else if (fs.existsSync(result.resultFile)) {
			await onFhirResult(dataFile, result.resultFile, generation);
		}
	} finally {
		finishFhirTransformation(generation);
		// hide the conversion bar
		conversionBar.hide();
	}
}
