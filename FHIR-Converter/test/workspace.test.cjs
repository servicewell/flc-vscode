const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { parse } = require('../client/node_modules/jsonc-parser');
const { recommendFsh, fshCompanion } = require('../client/out/core/workspace-recommendations');
const official = 'FHIR-Shorthand.vscode-fsh';

test('folder recommendation preserves comments, previous choices and trailing commas', () => {
  const source = '{\r\n  // keep this\r\n  "recommendations": ["example.liquid",],\r\n  "unwantedRecommendations": ["other.tool"],\r\n}';
  const updated = recommendFsh(source);
  assert.equal(fshCompanion, official);
  assert.match(updated, /\/\/ keep this/);
  assert.deepEqual(parse(updated), { recommendations: ['example.liquid', official], unwantedRecommendations: ['other.tool'] });
  assert.equal(recommendFsh(updated), updated);
  for (const key of ['recommendations', 'unwantedRecommendations']) {
    const choice = JSON.stringify({ [key]: [official.toUpperCase()] });
    assert.equal(recommendFsh(choice), choice);
  }
});

test('workspace edits preserve other folders, settings, tasks and opt-outs', () => {
  const file = path.resolve('shared.code-workspace');
  const workspace = { file, root: path.resolve('my ig') };
  const existing = { folders: [{ path: 'my ig', name: 'IG' }, { path: '../second' }],
    settings: { 'editor.tabSize': 2 }, tasks: { version: '2.0.0' },
    extensions: { recommendations: ['foo.bar'], unwantedRecommendations: ['baz.other'] } };
  const source = JSON.stringify(existing, null, 2).replace('"settings"', '// settings\n  "settings"');
  const updated = recommendFsh(source, workspace);
  assert.match(updated, /\/\/ settings/);
  existing.extensions.recommendations.push(official);
  assert.deepEqual(parse(updated), existing);
  assert.equal(recommendFsh(updated, workspace), updated);
  existing.extensions = { unwantedRecommendations: [official.toLowerCase()] };
  assert.equal(recommendFsh(JSON.stringify(existing), workspace), JSON.stringify(existing));
  assert.deepEqual(parse(recommendFsh('{}', workspace)), { folders: [{ path: 'my ig' }], extensions: { recommendations: [official] } });
  for (const invalid of ['{', '[]', '{"extensions":true}', '{"extensions":{"recommendations":null}}',
    '{"folders":[{"path":"other"}]}', '{"folders":false}']) assert.throws(() => recommendFsh(invalid, workspace));
});

function fixture(t, mode) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flc IG & test '));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const uri = fsPath => ({ fsPath, scheme: 'file' });
  const saved = path.join(root, 'project.code-workspace');
  const target = mode === 'folder' ? path.join(root, '.vscode/extensions.json') : saved;
  const calls = [];
  const doc = { isDirty: false, getText: () => fs.readFileSync(target, 'utf8'), positionAt: n => n, save: async () => true };
  const workspace = {
    isTrusted: true, openTextDocument: async () => doc,
    applyEdit: async edit => { fs.writeFileSync(target, edit.text); return true; }
  };
  const vscode = { workspace,
    window: { showQuickPick: async choices => choices.find(c => c.mode === mode), showWarningMessage() {} },
    commands: { executeCommand: (...args) => calls.push(args) },
    Range: class {}, WorkspaceEdit: class { replace(_, __, text) { this.text = text; } },
    Uri: { joinPath: (u, ...parts) => uri(path.join(u.fsPath, ...parts)) }
  };
  const deps = {
    vscode,
    '../../i18n/localize': { default: key => key },
    '../../core/common/utils/string-utils': { generatePrettyFolderName: () => 'Templates' },
    '../../core/platform/platform-handler': { PlatformHandler: { getInstance: () => ({ getDefaultWorkspaceUri: () => root }) } },
    '../common/file-dialog/file-dialog-interaction': {
      openDialogSelectFolder: async () => uri(root), showDialogSaveWorkspace: async () => uri(saved)
    }
  };
  const filename = path.resolve(__dirname, '../client/out/view/user-commands/create-converter-workspace.js');
  const local = createRequire(filename);
  const api = {};
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { exports: api, require: id => deps[id] ?? local(id) });
  return { root, target, doc, workspace, calls, run: api.createConverterWorkspaceCommand };
}

test('explicit IG setup creates the right native file, preserves existing JSONC and skips dirty documents', async t => {
  for (const mode of ['folder', 'saved']) {
    const h = fixture(t, mode);
    h.workspace.isTrusted = false;
    await h.run();
    assert.equal(fs.existsSync(h.target), false);
    h.workspace.isTrusted = true;
    await h.run();
    const config = parse(fs.readFileSync(h.target, 'utf8'));
    assert.deepEqual((mode === 'saved' ? config.extensions : config).recommendations, [official]);
    assert.equal(h.calls[0][0], 'vscode.openFolder');
    assert.equal(h.calls[0][1].fsPath, mode === 'saved' ? h.target : h.root);
    const previous = '{ // keep\n"other": "value"}';
    fs.writeFileSync(h.target, previous);
    h.doc.isDirty = true;
    await assert.rejects(h.run(), /Save your workspace/);
    assert.equal(fs.readFileSync(h.target, 'utf8'), previous);
    h.doc.isDirty = false;
    await h.run();
    const updated = fs.readFileSync(h.target, 'utf8');
    assert.match(updated, /\/\/ keep/);
    assert.equal(parse(updated).other, 'value');
    assert.match(updated, /FHIR-Shorthand\.vscode-fsh/);
    await h.run();
    assert.equal(fs.readFileSync(h.target, 'utf8'), updated);
  }
});

test('generic setup and cancellation never recommend FHIR tooling or overwrite existing workspaces', async t => {
  const generic = fixture(t, 'generic');
  await generic.run();
  const original = fs.readFileSync(generic.target, 'utf8');
  assert.equal(JSON.parse(original).extensions, undefined);
  assert.equal(fs.existsSync(path.join(generic.root, '.vscode')), false);
  await assert.rejects(generic.run(), /new file/);
  assert.equal(fs.readFileSync(generic.target, 'utf8'), original);
  const cancel = fixture(t, 'cancel');
  await cancel.run();
  assert.equal(fs.existsSync(cancel.target), false);
  assert.deepEqual(cancel.calls, []);
});
