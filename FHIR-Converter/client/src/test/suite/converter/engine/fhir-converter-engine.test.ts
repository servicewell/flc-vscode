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

import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FhirConverterEngine } from '../../../../core/converter/engine/fhir-converter-engine';

const engineFolder = path.resolve(__dirname, '../../../../../engine');

suite('Hl7v2 Converter Engine Test Suite', () => {
	const testPath = path.join(__dirname, '../../../../../../test-data');
	const resultFolder = path.join(testPath, 'result');
	const activeDataPath = path.join(testPath, 'data/Hl7v2/ADT01-23.hl7');
	const invalidActiveDataPath = path.join(testPath, 'data/Hl7v2/ADT01-23-error.hl7');
	const emptyDataPath = path.join(testPath, 'data/Hl7v2/empty.hl7');
	const templateFolder = path.join(testPath, 'templates/Hl7v2');
	const invalidTemplateFolder = path.join(testPath, 'templates');
	const rootTemplate = path.join(templateFolder, 'ADT_A01.liquid');
	const invalidrootTemplate = path.join(templateFolder, 'Invalid_template.liquid');
	const hl7v2Engine = new FhirConverterEngine(templateFolder, rootTemplate, resultFolder, null, engineFolder);

	test('Function constructor - should return a engine', async () => {
		const engine = new FhirConverterEngine(templateFolder, rootTemplate, resultFolder, null, engineFolder);
		assert.strictEqual(engine instanceof FhirConverterEngine, true);
	});

	test('Function process - writes a Bundle given data, template and template folder', async () => {
		const result = hl7v2Engine.process(activeDataPath, false, false);
		assert.strictEqual(result.validationErrorMessage, undefined);
		assert.strictEqual(JSON.parse(fs.readFileSync(result.resultFile, 'utf8')).resourceType, 'Bundle');
	}).timeout(20000);
	
	
	test('Function process - should throw an error given invalid data', async () => {
		try {
			hl7v2Engine.process(invalidActiveDataPath, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});
	
	test('Function process - should throw an error given invalid root template', async () => {
		try {
			const hl7v2EngineInvalidrootTemplate = new FhirConverterEngine(templateFolder, invalidrootTemplate, resultFolder, null, engineFolder);
			hl7v2EngineInvalidrootTemplate.process(activeDataPath, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});

	test('Function process - should throw an error given invalid template folder', async () => {
		try {
			const hl7v2EngineInvalidTemplateFolder = new FhirConverterEngine(invalidTemplateFolder, rootTemplate, resultFolder, null, engineFolder);
			hl7v2EngineInvalidTemplateFolder.process(activeDataPath, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});

	test('Function process - should throw an error given undefined data path', async () => {
		try {
			hl7v2Engine.process(undefined, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});

	test('Function process - should throw an error given empty data', async () => {
		try {
			hl7v2Engine.process(emptyDataPath, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});
});

suite('CCDA Converter Engine Test Suite', () => {
	const testPath = path.join(__dirname, '../../../../../../test-data');
	const resultFolder = path.join(testPath, 'result');
	const activeDataPath = path.join(testPath, 'data/C-CDA/CCD.ccda');
	const activeDataXmlPath = path.join(testPath, 'data/C-CDA/C-CDA_R2-1_CCD.xml');
	const invalidActiveDataPath = path.join(testPath, 'data/C-CDA/CCD-error.ccda');
	const emptyDataPath = path.join(testPath, 'data/C-CDA/empty.ccda');
	const templateFolder = path.join(testPath, 'templates/C-CDA');
	const invalidTemplateFolder = path.join(testPath, 'templates');
	const rootTemplate = path.join(templateFolder, 'CCD.liquid');
	const invalidrootTemplate = path.join(templateFolder, 'Invalid_template.liquid');
	const ccdaEngine = new FhirConverterEngine(templateFolder, rootTemplate, resultFolder, null, engineFolder);

	test('Function constructor - should return a engine', async () => {
		const engine = new FhirConverterEngine(templateFolder, rootTemplate, resultFolder, null, engineFolder);
		assert.strictEqual(engine instanceof FhirConverterEngine, true);
	});

	test('Function process - writes a Bundle given data with .ccda, template and template folder', async () => {
		const result = ccdaEngine.process(activeDataPath, false, false);
		assert.strictEqual(result.validationErrorMessage, undefined);
		assert.strictEqual(JSON.parse(fs.readFileSync(result.resultFile, 'utf8')).resourceType, 'Bundle');
	}).timeout(20000);
	
	test('Function process - writes a Bundle given data with .xml, template and template folder', async () => {
		const result = ccdaEngine.process(activeDataXmlPath, false, false);
		assert.strictEqual(result.validationErrorMessage, undefined);
		assert.strictEqual(JSON.parse(fs.readFileSync(result.resultFile, 'utf8')).resourceType, 'Bundle');
	}).timeout(20000);
	
	test('Function process - should throw an error given invalid data', async () => {
		try {
			ccdaEngine.process(invalidActiveDataPath, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});
	
	test('Function process - should throw an error given invalid root template', async () => {
		try {
			const ccdaEngineInvalidrootTemplate = new FhirConverterEngine(templateFolder, invalidrootTemplate, resultFolder, null, engineFolder);
			ccdaEngineInvalidrootTemplate.process(activeDataPath, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});

	test('Function process - should throw an error given invalid template folder', async () => {
		try {
			const ccdaEngineInvalidTemplateFolder = new FhirConverterEngine(invalidTemplateFolder, rootTemplate, resultFolder, null, engineFolder);
			ccdaEngineInvalidTemplateFolder.process(activeDataPath, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});

	test('Function process - should throw an error given undefined data path', async () => {
		try {
			ccdaEngine.process(undefined, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});

	test('Function process - should throw an error given empty data', async () => {
		try {
			ccdaEngine.process(emptyDataPath, false, false);
			assert.strictEqual(true, false);
		} catch (error) {
			assert.strictEqual(true, true);
		}
	});
});

suite('FHIR XML Output', () => {
	test('writes the XML resource from the Engine result envelope', () => {
		const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'FLC XML test '));
		try {
			const rootTemplate = path.join(workspace, 'Patient mapping.liquid');
			const dataFile = path.join(workspace, 'sample input.json');
			fs.writeFileSync(rootTemplate, '{"resourceType":"Patient","id":"xml-synthetic"}');
			fs.writeFileSync(dataFile, '{}');
			fs.writeFileSync(path.join(workspace, 'metadata.json'), '{"type":"json","serializationType":" XML "}');
			const engine = new FhirConverterEngine(workspace, rootTemplate, workspace, null, engineFolder);
			const result = engine.process(dataFile, true, false);
			const xml = fs.readFileSync(result.resultFile, 'utf8');
			assert.strictEqual(path.extname(result.resultFile), '.xml');
			assert.match(xml, /^<Patient\b/);
			assert.match(xml, /<id value="xml-synthetic"/);
		} finally {
			fs.rmSync(workspace, { recursive: true, force: true });
		}
	});
});
