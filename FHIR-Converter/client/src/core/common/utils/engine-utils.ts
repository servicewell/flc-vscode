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

import * as fs from 'fs';
import * as vscode from 'vscode';
import { globals } from '../../globals';
import localize from '../../../i18n/localize';
import { DefaultEngineFolder } from '../constants/engine';
import { EngineFolderPathKey } from '../constants/workspace-configuration';
import { ConversionError } from '../errors/conversion-error';
import { Status } from '../enum/status';

// Check trust on each invocation, before looking up or probing any configured executable path.
export function resolveEngineFolder(): string {
	const configured = vscode.workspace.isTrusted
		? globals.settingManager.getWorkspaceConfiguration(EngineFolderPathKey)
		: undefined;
	const folder = configured && fs.existsSync(configured) ? configured : DefaultEngineFolder;
	if (!fs.existsSync(folder)) {
		throw new ConversionError(localize('message.invalidBackendPath', folder));
	}
	return folder;
}

export function checkConversionSuccess(msg: any) {
	return msg.Status === Status.OK;
}


export function checkConversionHasValidationError(msg: any) {
	return msg.Status === Status.OutputValidationError;
}