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

import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import localize from '../../../i18n/localize';
import * as engineConstants from '../../common/constants/engine';
import { ConversionError } from '../../common/errors/conversion-error';
import * as engineUtils from '../../common/utils/engine-utils';
import * as fileUtils from '../../common/utils/file-utils';
import * as stringUtils from '../../common/utils/string-utils';
import { IConverterEngine } from './converter-engine';
import { logChannel } from '../../../extension';

export class FhirConverterEngine implements IConverterEngine {
	private _templateFolder: string;
	private _rootTemplate: string;
	private _engineFolder: string;
	private _resultFolder: string;
	private _fhirCacheFolder: string;

	constructor(templateFolder: string, rootTemplate: string, resultFolder: string, fhirCacheFolder: string, engineFolder: string) {
		this._templateFolder = templateFolder;
		this._rootTemplate = rootTemplate;
		this._resultFolder = resultFolder;
		this._fhirCacheFolder = fhirCacheFolder;
		this._engineFolder = engineFolder;
	}

	process(dataFile: string, syntaxValidation: boolean, profileValidation: boolean) {
		// Check that data file is available 
		if (!dataFile) {
			throw new ConversionError(localize('message.needSelectData'));
		}

		// Check if data file exists
		if (!fs.existsSync(dataFile)) {
			throw new ConversionError(localize('message.dataFileNotExists', dataFile));
		}
		
		// Call the engine
		const timestamp = new Date().getTime().toString();
		const metadataPath = path.join(this._templateFolder, 'metadata.json');
		if (!fs.existsSync(metadataPath)) {
			throw new ConversionError(engineConstants.MissingMetadataMessage);
		}
		const resultType = fileUtils.readJsonFromFile(metadataPath).serializationType || engineConstants.DefaultResultType;
		const resultFile = path.join(this._resultFolder, stringUtils.getResultFileName(dataFile, this._rootTemplate, timestamp, resultType));
		const defaultResultFile = path.join(this._resultFolder, engineConstants.DefaultResultFile);
		const rootTemplate = stringUtils.getRelativePathWithoutExt(this._templateFolder, this._rootTemplate);
		const paramList = [
			engineConstants.DefaultEngineAssembly,
			'convert',
			'-d', this._templateFolder,
			'-r', rootTemplate,
			'-n', dataFile,
			'-f', defaultResultFile,
			'-s', resultType,
			'-t',
		];
		
		if (profileValidation) {
			paramList.push('-u', 'true');
			if (this._fhirCacheFolder) {
				paramList.push('-k', this._fhirCacheFolder);
			}
		}
		if (!syntaxValidation) {
			paramList.push('-a', 'true'); // Add the AllowOutputValidationErrors flag
		}
		
		try {
			cp.execFileSync(engineConstants.DefaultEngineExecutable, paramList, {
				cwd: this._engineFolder,
			});
		} catch (err) {
			const message = err.stderr?.toString() || err.message;
			if (err.status > 0) {
				// Intended error from engine, such as validation error, return the error message to be shown in the UI
				return { resultFile: resultFile, traceInfo: undefined, validationErrorMessage: message };
			}
			else {
				// Unexpected error (e.g., engine executable not found), rethrow it
				throw new ConversionError(message);
			}
		}
		if (fs.existsSync(defaultResultFile)) {
			const resultMsg = JSON.parse(fs.readFileSync(defaultResultFile).toString());
			if (engineUtils.checkConversionHasValidationError(resultMsg)) {
				// Validation error
				const unescapedRawOutput = resultMsg.RawOutput
												.replace(/\\"/g, '"')   // Unescape quotes (\" → ")
												.replace(/\\r\\n/g, "\n") // Normalize Windows-style newlines
												.replace(/\\n/g, "\n")  // Normalize Unix-style newlines
												.replace(/\\t/g, "\t"); // Unescape tabs if needed
				fileUtils.writeOutputToFile(resultFile, unescapedRawOutput); 
				return { resultFile: resultFile, traceInfo: resultMsg.TraceInfo, validationErrorMessage: resultMsg.ErrorMessage };
			}
			
			if (!engineUtils.checkConversionSuccess(resultMsg)) {
				// Fail:
				throw new ConversionError(localize('message.noResponseFromEngine'));
			}
			
			// Success:
			if (resultMsg.RawOutput) {
				fileUtils.writeOutputToFile(resultFile, resultMsg.RawOutput);
			} else if (resultType.toLowerCase() === 'xml' && resultMsg.FhirResource?.format === 'xml' &&
				typeof resultMsg.FhirResource.resource === 'string') {
				fileUtils.writeOutputToFile(resultFile, resultMsg.FhirResource.resource);
			} else {
				fileUtils.writeJsonToFile(resultFile, resultMsg.FhirResource);
			}
			return { resultFile: resultFile, traceInfo: resultMsg.TraceInfo };
		} else {
			throw new ConversionError(localize('message.noResponseFromEngine'));
		}
	}
}
