/*!
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License. See License in the project root for license information.
 */

import * as path from 'path';

export const MissingMetadataMessage = 'Could not find metadata.json in template directory';
export const DefaultResultType = 'json';
export const DefaultResultFile = 'temp.txt';
export const DefaultEngineExecutable = 'dotnet';
export const DefaultEngineAssembly = 'Microsoft.Health.Fhir.Liquid.Converter.Tool.dll';
export const DefaultEngineExecCmd = DefaultEngineExecutable + ' ' + DefaultEngineAssembly;
export const DefaultEngineOrasPackageName = 'oras_osx_amd64.tar.gz';
export const DefaultEngineOrasName = 'oras';
export const DefaultEngineFolder = path.resolve(__dirname, '../engine');
export const TemplateFileExt = '.liquid';
export const MaxHistoryFilesNum = 20;
export const RemainHistoryFilesNum = 2;
