/*!
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License. See License in the project root for license information.
 * Workspace setup modifications copyright Service Well AB, licensed under Apache-2.0.
 */

import localize from '../../i18n/localize';
import * as vscode from 'vscode';
import * as interaction from '../common/file-dialog/file-dialog-interaction';
import * as fs from 'node:fs';
import { recommendFsh } from '../../core/workspace-recommendations';
import * as stringUtils from '../../core/common/utils/string-utils';
import * as configurationConstants from '../../core/common/constants/workspace-configuration';
import * as path from 'path';
import { PlatformHandler } from '../../core/platform/platform-handler';

export async function createConverterWorkspaceCommand() {
	const choice = await vscode.window.showQuickPick([
		{ label: 'Transformation workspace', description: 'Choose templates and data', mode: 'generic' },
		{ label: 'FHIR IG folder', description: 'Recommend HL7 FSH Language Support in .vscode/extensions.json', mode: 'folder' },
		{ label: 'FHIR IG workspace file', description: 'Recommend HL7 FSH Language Support in a .code-workspace file', mode: 'saved' }
	], { placeHolder: 'How do you want to open your project?' });
	if (!choice) return;
	if (choice.mode === 'generic') return createTransformationWorkspace();
	if (!vscode.workspace.isTrusted) {
		vscode.window.showWarningMessage('Trust this workspace before configuring IG recommendations.');
		return;
	}

	const root = await interaction.openDialogSelectFolder('Select FHIR IG root');
	if (!root || root.scheme !== 'file') return;
	const saved = choice.mode === 'saved';
	const target = saved
		? await interaction.showDialogSaveWorkspace('Configure IG workspace', 'code-workspace', path.join(root.fsPath, 'ig.code-workspace'))
		: vscode.Uri.joinPath(root, '.vscode', 'extensions.json');
	if (!target || target.scheme !== 'file') return;
	if (saved && !target.fsPath.toLowerCase().endsWith('.code-workspace')) throw new Error('Choose a .code-workspace file.');
	if (!saved) {
		const dir = path.dirname(target.fsPath);
		if (!fs.existsSync(dir)) fs.mkdirSync(dir);
		if (!fs.lstatSync(dir).isDirectory()) throw new Error('Use a regular .vscode directory for recommendations.');
	}
	const workspace = saved ? { file: target.fsPath, root: root.fsPath } : undefined;
	const existing = fs.lstatSync(target.fsPath, { throwIfNoEntry: false });
	if (existing && !existing.isFile()) throw new Error('Choose a regular workspace configuration file.');

	// Use VS Code's versioned edit and save for existing JSONC, including open documents.
	const document = existing ? await vscode.workspace.openTextDocument(target) : undefined;
	if (document?.isDirty) throw new Error('Save your workspace configuration before adding recommendations.');
	const source = document?.getText() ?? '{}';
	const updated = recommendFsh(source, workspace);
	if (!document) {
		fs.writeFileSync(target.fsPath, updated + '\n', { flag: 'wx' });
	} else if (updated !== source) {
		const edit = new vscode.WorkspaceEdit();
		edit.replace(target, new vscode.Range(document.positionAt(0), document.positionAt(source.length)), updated);
		if (!await vscode.workspace.applyEdit(edit) || document.getText() !== updated || !await document.save()) {
			throw new Error('The workspace configuration changed. Review it before retrying.');
		}
	}
	await vscode.commands.executeCommand('vscode.openFolder', saved ? target : root, false);
}

async function createTransformationWorkspace() {
	let templateFolder: vscode.Uri;
	let dataFolder: vscode.Uri;
	let workspacePath: vscode.Uri;

	// Select root template folder
	templateFolder = await interaction.openDialogSelectFolder(localize('message.selectRootTemplateFolder'));
	if (!templateFolder) {
		return undefined;
	}

	// Get the parent folder of templateFolder to set the default folder in dialog
	const parentFolder = path.dirname(templateFolder.fsPath);

	// Select data folder
	dataFolder = await interaction.openDialogSelectFolder(localize('message.selectDataFolder'), parentFolder);
	if (!dataFolder) {
		return undefined;
	}

	const defaultWorkspaceUri = PlatformHandler.getInstance().getDefaultWorkspaceUri(parentFolder);
	
	// Select workspace path
	workspacePath = await interaction.showDialogSaveWorkspace(
		localize('message.saveWorkspaceFileAs'), 
		configurationConstants.WorkspaceFileExtension,
		defaultWorkspaceUri);
	if (!workspacePath) {
		return undefined;
	}

	// Init workspace configuration
	const workspaceConfig = getDefaultConverterWorkspaceConfig(templateFolder.fsPath, dataFolder.fsPath);

	if (fs.existsSync(workspacePath.fsPath)) throw new Error('Choose a new file to keep the existing workspace configuration.');
	fs.writeFileSync(workspacePath.fsPath, JSON.stringify(workspaceConfig, null, '\t') + '\n', { flag: 'wx' });

	// Open the workspace
	await vscode.commands.executeCommand('vscode.openFolder', workspacePath, false);
}

function getDefaultConverterWorkspaceConfig(templateFolder?: string, dataFolder?: string) {
	const folderName = stringUtils.generatePrettyFolderName(templateFolder, localize('common.templateFolder.suffix'));
	const folders: any[] = [];
	const settings = {
		'workbench.editor.enablePreview': false,
		'diffEditor.renderSideBySide': false,
	};
	if (!templateFolder) {
		folders.push({
		});
	} else if (templateFolder) {
		folders.push({
			'name': folderName,
			'path': templateFolder
		});
		settings[`${configurationConstants.ConfigurationSection}.${configurationConstants.TemplateFolderKey}`] = templateFolder;

		if (dataFolder) {
			folders.push({
				'path': dataFolder
			});
		}
	}
	return {
		'folders': folders,
		'settings': settings
	};
}
