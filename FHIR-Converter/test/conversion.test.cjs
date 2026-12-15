const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

// Give one compiled module a scoped host, without changing global Node or VS Code state.
function load(file, dependencies, logger = console) {
  const filename = path.resolve(__dirname, '..', file);
  const local = createRequire(filename);
  const exports = {};
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    exports, __dirname: path.dirname(filename), console: logger,
    require: name => dependencies[name] ?? local(name),
  }, { filename });
  return exports;
}

test('Restricted Mode ignores the override, including after trust changes', () => {
  const workspace = { isTrusted: false };
  let reads = 0;
  let configured = 'selected engine';
  const settingManager = { getWorkspaceConfiguration(key) {
    assert.equal(key, 'engineFolderPath');
    reads++;
    return configured;
  }};
  const { resolveEngineFolder } = load('client/out/core/common/utils/engine-utils.js', {
    vscode: { workspace },
    '../../../i18n/localize': { default: key => key },
    '../../globals': { globals: { settingManager } },
    '../constants/engine': { DefaultEngineFolder: 'bundled' },
    fs: { existsSync: folder => ['bundled', 'selected engine'].includes(folder) }
  });
  assert.equal(resolveEngineFolder(), 'bundled');
  assert.equal(reads, 0);
  workspace.isTrusted = true;
  assert.equal(resolveEngineFolder(), 'selected engine');
  configured = 'missing';
  assert.equal(resolveEngineFolder(), 'bundled');
  workspace.isTrusted = false;
  assert.equal(resolveEngineFolder(), 'bundled');
  assert.equal(reads, 2);
});

test('Windows setup recommends an existing retry command in the extension root', () => {
  const lines = [];
  load('client/scripts/install-engine.js', {
    os: { platform: () => 'win32' },
    fs: { existsSync: p => p.endsWith('install-engine.sh') },
    child_process: { execFileSync() { throw new Error('Bash unavailable'); } }
  }, { warn: line => lines.push(line) });
  assert.match(lines.join('\n'), /FHIR-Converter directory/);
  const command = lines.map(l => l.trim()).find(l => l.startsWith('node '));
  assert.equal(command, 'node client/scripts/install-engine.js');
  assert.ok(fs.existsSync(path.resolve(__dirname, '..', command.slice(5))));
});

test('the launch task emits both suite runners before bundling', () => {
  for (const project of ['client', 'server']) {
    assert.ok(fs.existsSync(path.resolve(__dirname, '..', project, 'out/test/suite/index.js')));
  }
});

for (const diff of [false, true]) {
  test('failed conversion only clears the previous ' + (diff ? 'diff' : 'result') + ' tab', async () => {
    class TabInputText { constructor(uri) { this.uri = uri; } }
    class TabInputTextDiff { constructor(original, modified) { Object.assign(this, { original, modified }); } }
    const tabs = [{ input: new TabInputText('notes') }, { input: new TabInputTextDiff('other', 'output') }];
    const closed = [];
    const window = {
      tabGroups: { all: [{ viewColumn: 3, tabs }], close: tab => closed.push(tab) },
      createStatusBarItem: () => ({ show() {}, hide() {} }),
      showTextDocument() {}, showWarningMessage() {}
    };
    let exists = true;
    const converter = {
      convert: () => ({ resultFile: 'output', validationErrorMessage: exists ? undefined : 'invalid' }),
      getHistory: () => ['output', 'original']
    };
    const settings = { getWorkspaceState: key => key, getWorkspaceConfiguration: key => key === 'enableDiffView' && diff };
    const { convertCommand } = load('client/out/view/user-commands/convert.js', {
      vscode: { window, TabInputText, TabInputTextDiff, Uri: { file: f => f }, ViewColumn: { Three: 3 }, StatusBarAlignment: {} },
      fs: { existsSync: () => exists },
      '../../core/globals': { globals: { settingManager: settings } },
      '../../core/converter/converter-factory': { ConverterEngineFactory: { getInstance: () => ({ createConverter: () => converter }) } },
      '../../extension': { logChannel: { appendLine() {} } },
      '../../i18n/localize': { default: key => key },
      '../common/diagnostic/used-segments-diagnostic': { clearDiagnostics() {} },
      '../common/file-dialog/file-dialog-interaction': { getUnsavedFiles: () => [], isDirtyFile: () => false },
      '../common/editor/show-differential-view': { showDifferentialView: (a, b) => tabs.push({ input: new TabInputTextDiff(a, b) }) },
      '../common/editor/show-result-editor': { showResultEditor: uri => tabs.push({ input: new TabInputText(uri) }) }
    });
    await convertCommand(true, true);
    assert.equal(tabs.length, 3);
    const output = tabs[2];
    assert.ok(output.input instanceof (diff ? TabInputTextDiff : TabInputText));
    tabs.unshift({ ...output, isDirty: true }, { ...output, isPinned: true });
    exists = false;
    await convertCommand(true, true);
    assert.equal(closed.length, 1);
    assert.equal(closed[0], output);
  });
}
