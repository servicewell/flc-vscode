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

import * as path from 'path';
import * as vscode from 'vscode';
import {
	LanguageClient,
	LanguageClientOptions,
	ServerOptions,
	TransportKind
} from 'vscode-languageclient';
import { ConfigurationSection, TemplateFolderKey, resolveTemplateFolder } from '../common/constants/workspace-configuration';
import * as engineConstants from '../common/constants/engine';

export function createLanguageClient(context: vscode.ExtensionContext) {
		
	// Options to control the language server
	const serverOptions: ServerOptions = getServerOptions(context);

	// Options to control the language client
	const clientOptions: LanguageClientOptions = getClientOptions(engineConstants.TemplateFileExt);

	// Create the language client.
	return new LanguageClient(
		'vscode-fhir-liquid-converter.languageServer',
		'FHIR Converter Language Server',
		serverOptions,
		clientOptions
	);
}

function getClientOptions(templateFileExt: string): LanguageClientOptions {
	return {
		synchronize: { configurationSection: ConfigurationSection },
		middleware: {
			workspace: {
				async configuration(params, token, next) {
					const settings = await next(params, token);
					if (!Array.isArray(settings)) return settings;
					const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
					const configured = vscode.workspace.getConfiguration(ConfigurationSection).get<string>(TemplateFolderKey);
					return settings.map((section, index) => params.items[index].section === ConfigurationSection
						? { ...section, templateFolder: resolveTemplateFolder(root, configured) || '' }
						: section);
				},
			},
		},
		// Register the server for documents with the target file extension
		documentSelector: [{ scheme: 'file', pattern: `**/*${templateFileExt}` }],
	};
}

function getServerOptions(context: vscode.ExtensionContext) {
	// The server is implemented in node
	const serverModule = context.asAbsolutePath(
		path.join('server', 'out', 'server.bundle.js')
	);
	// The debug options for the server
	// --inspect=6009: runs the server in Node's Inspector mode so VS Code can attach to the server for debugging
	const debugOptions = { execArgv: ['--nolazy', '--inspect=6009'] };

	// If the extension is launched in debug mode then the debug server options are used
	// Otherwise the run options are used

	return {
		run: { module: serverModule, transport: TransportKind.ipc },
		debug: {
			module: serverModule,
			transport: TransportKind.ipc,
			options: debugOptions
		}
	};
}
