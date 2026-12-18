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

import {
	createConnection,
	TextDocuments,
	Diagnostic,
	DiagnosticSeverity,
	ProposedFeatures,
	InitializeParams,
	CompletionItem,
	CompletionItemKind,
	TextDocumentPositionParams,
	TextDocumentSyncKind,
	InitializeResult,
	DefinitionParams,
	DefinitionLink
} from 'vscode-languageserver';

import {
	TextDocument
} from 'vscode-languageserver-textdocument';
import * as path from 'path';
import { SettingsManager } from './common/settings-manager';
import * as utils from './common/utils';
import localize from './i18n/localize';

// Create a connection for the server. The connection uses Node's IPC as a transport.
// Also include all preview / proposed LSP features.
const connection = createConnection(ProposedFeatures.all);

// Create a simple text document manager. The text document manager
// supports full document sync only
const documents: TextDocuments<TextDocument> = new TextDocuments(TextDocument);

let settingsManager: SettingsManager;

connection.onInitialize((params: InitializeParams) => {
	const capabilities = params.capabilities;

	settingsManager = new SettingsManager(connection, capabilities, validateTextDocument, documents);

	const hasWorkspaceFolderCapability = !!(
		capabilities.workspace && !!capabilities.workspace.workspaceFolders
	);

	const result: InitializeResult = {
		capabilities: {
			textDocumentSync: TextDocumentSyncKind.Full,
			// Tell the client that the server supports code completion
			completionProvider: {
				resolveProvider: true
			},
			definitionProvider: true
		}
	};
	if (hasWorkspaceFolderCapability) {
		result.capabilities.workspace = {
			workspaceFolders: {
				supported: true
			}
		};
	}
	return result;
});

// The content of a text document has changed. This event is emitted
// when the text document first opened or when its content has changed.
documents.onDidChangeContent(async change => {
	await validateTextDocument(change.document);
});

async function validateTextDocument(textDocument: TextDocument): Promise<void> {
	// The validator creates diagnostics for all uppercase words length 2 and more
	const text = textDocument.getText();
	const pattern = /(\{\%\s*include\s*\')([^\']*)/g;
	let m: RegExpExecArray | null;

	const templateFolder = await getTemplateFolder(textDocument.uri); 
	const templates = utils.getAllTemplatePaths(templateFolder);

	const diagnostics: Diagnostic[] = [];
	while ((m = pattern.exec(text))) {
		const partialTemplate = utils.addUnderlineExt((m)[2]);
		if (!templates.some(uri => uri === partialTemplate)) {
			const diagnostic: Diagnostic = {
				severity: DiagnosticSeverity.Error,
				range: {
					start: textDocument.positionAt(m.index + m[1].length),
					end: textDocument.positionAt(m.index + m[0].length)
				},
				message: localize('message.invalidTemplate', partialTemplate, templateFolder.replace(/\\/g, '/')),
				source: localize('vscode-fhir-liquid-converter.configuration.title')
			};

			diagnostics.push(diagnostic);
		}
	}

	// Send the computed diagnostics to VSCode.
	connection.sendDiagnostics({ uri: textDocument.uri, diagnostics });
}

// This handler provides the initial list of the completion items.
connection.onCompletion( async (_textDocumentPosition: TextDocumentPositionParams): Promise<CompletionItem[]> => {
	const templates = utils.getAllTemplatePaths(await getTemplateFolder(_textDocumentPosition.textDocument.uri));
	const allPartialTemplates = [];
	let index = 0;
	for (let templatePath of templates) {
		const dirname = path.dirname(templatePath);
		const basename = path.basename(templatePath);
		if (basename === undefined || dirname !== '.' && basename[0] !== '_') {
			continue;
		}
		templatePath = utils.getSnippetTemplateName(dirname, basename);
		allPartialTemplates.push(
			{
				label: templatePath,
				kind: CompletionItemKind.Text,
				data: index
			}
		);
		index++;
	}
	return allPartialTemplates;
});

// This handler resolves additional information for the item selected in the completion list.
connection.onCompletionResolve(
	(item: CompletionItem): CompletionItem => {
		return item;
	}
);

connection.onDefinition(async (params: DefinitionParams): Promise<DefinitionLink[]> => {
	const contextString = getSuroundingText(params);
	if (contextString === '') {
		return [];
	}

	const pattern = /\'(.*)\'/g;
	let match: RegExpExecArray | null;
	if ((match = pattern.exec(contextString)) !== null) {
		const relativeFilePath = utils.addUnderlineExt(match[1]);
		const templateFolder = await getTemplateFolder(params.textDocument.uri);
		if (utils.getAllTemplatePaths(templateFolder).some(uri => uri === relativeFilePath)) {
			const fileUri =  utils.getFileUri(templateFolder, relativeFilePath);
			const firstChar = {
				start: {
					line: 0,
					character: 0
				},
				end: {
					line: 11,
					character: 0
				}
			};
			return [
				{
					targetUri: fileUri,
					targetRange: firstChar,
					targetSelectionRange: firstChar
				}
			];
		}
	}
	return [];
});


function getSuroundingText(location: TextDocumentPositionParams): string {
	const start = {
		line: location.position.line,
		character: 0
	};
	const end = {
		line: location.position.line + 1,
		character: 0
	}; 

	const targetLine = documents.get(location.textDocument.uri)?.getText({start, end}).trimRight();
	if (!targetLine) {
		return '';
	}

	let endIndex = targetLine.indexOf(' ', location.position.character);
	if (endIndex === -1) {
		endIndex = targetLine.length;
	}

	let startIndex = targetLine.lastIndexOf(' ', location.position.character);
	if (startIndex === -1) {
		startIndex = 0;
	}

	return targetLine.substring(startIndex, endIndex);
}

export async function getTemplateFolder(uri: string): Promise<string> {
	const folder = (await settingsManager.getDocumentSettings(uri))?.templateFolder;
	return folder && path.isAbsolute(folder) ? path.normalize(folder) : '';
}

// Make the text document manager listen on the connection
// for open, change and close text document events
documents.listen(connection);

// Listen on the connection
connection.listen();
