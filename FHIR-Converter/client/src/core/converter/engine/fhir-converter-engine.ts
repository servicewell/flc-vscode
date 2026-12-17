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
import { tmpdir } from 'node:os';
import localize from '../../../i18n/localize';
import * as engineConstants from '../../common/constants/engine';
import { ConversionError } from '../../common/errors/conversion-error';
import * as engineUtils from '../../common/utils/engine-utils';
import * as fileUtils from '../../common/utils/file-utils';
import * as stringUtils from '../../common/utils/string-utils';
import { IConverterEngine } from './converter-engine';

// Match the pinned CLI's ParseSerializationFormat before constructing a filename.
function serializationFormat(value: unknown): 'json' | 'xml' {
	if (value == null) return engineConstants.DefaultResultType;
	if (typeof value === 'string') {
		switch (value.trim().toLowerCase()) {
			case '': case 'js': case 'default': case 'json': return 'json';
			case 'xml': return 'xml';
		}
	}
	throw new ConversionError('Unsupported serializationType in metadata.json. Use json or xml.');
}

function postprocessFailure(status: number, message: string) {
	// The CLI returns the Engine error code. Unix processes expose only the low byte.
	return /^PostProcess failed:/.test(message) && [1401, 1402, 1403, 1404, 1405]
		.some(code => status === code || status === (code & 255));
}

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
		const resultType = serializationFormat(fileUtils.readJsonFromFile(metadataPath).serializationType);
		const resultFile = path.join(this._resultFolder, stringUtils.getResultFileName(dataFile, this._rootTemplate, timestamp, resultType));
		const rootTemplate = stringUtils.getRelativePathWithoutExt(this._templateFolder, this._rootTemplate);
		const paramList = [
			engineConstants.DefaultEngineAssembly,
			'convert',
			'-d', this._templateFolder,
			'-r', rootTemplate,
			'-n', dataFile,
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
		
		// The CLI deletes its response path before processing, even on failure.
		const dir = fs.mkdtempSync(path.join(tmpdir(), 'flc-response-'));
		const response = path.join(dir, 'response.json');
		let resultMsg;
		try {
			try {
				cp.execFileSync(engineConstants.DefaultEngineExecutable, [...paramList, '-f', response], {
					cwd: this._engineFolder,
					// Capture CLI diagnostics without mirroring resource values to the host log.
					stdio: 'pipe',
				});
			} catch (err) {
				const message = err.stderr?.toString() || err.message;
				if (postprocessFailure(err.status, message)) {
					return { resultFile, traceInfo: undefined, validationErrorMessage: message };
				}
				throw new ConversionError(message);
			}
			if (!fs.existsSync(response)) throw new ConversionError(localize('message.noResponseFromEngine'));
			resultMsg = JSON.parse(fs.readFileSync(response, 'utf8'));
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}

		if (engineUtils.checkConversionHasValidationError(resultMsg)) {
			// Parsing the envelope already decoded the raw rendering.
			if (typeof resultMsg.RawOutput === 'string') fileUtils.writeOutputToFile(resultFile, resultMsg.RawOutput);
			return { resultFile, traceInfo: resultMsg.TraceInfo, validationErrorMessage: resultMsg.ErrorMessage };
		}
		if (!engineUtils.checkConversionSuccess(resultMsg)) {
			throw new ConversionError(localize('message.noResponseFromEngine'));
		}
		if (resultMsg.RawOutput) {
			fileUtils.writeOutputToFile(resultFile, resultMsg.RawOutput);
		} else if (resultType === 'xml' && resultMsg.FhirResource?.format === 'xml' &&
			typeof resultMsg.FhirResource.resource === 'string') {
			fileUtils.writeOutputToFile(resultFile, resultMsg.FhirResource.resource);
		} else {
			fileUtils.writeJsonToFile(resultFile, resultMsg.FhirResource);
		}
		return { resultFile, traceInfo: resultMsg.TraceInfo };
	}
}
