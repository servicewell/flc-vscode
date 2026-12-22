const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

// Give one compiled module a scoped host, without changing global Node or VS Code state.
function load(file, dependencies) {
  const filename = path.resolve(__dirname, '..', file);
  const local = createRequire(filename);
  const exports = {};
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    exports, __dirname: path.dirname(filename), console,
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

// The retired entry points must never download a preview or replace the source build.
for (const ext of ['js', 'sh']) {
  test('legacy .' + ext + ' setup fails with migration instructions and preserves the Engine', t => {
    const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
    if (ext === 'sh' && !fs.existsSync(bash)) return t.skip('Bash unavailable');
    const client = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'FLC legacy '));
    t.after(() => fs.rmSync(client, { recursive: true, force: true }));
    fs.mkdirSync(path.join(client, 'scripts'));
    const script = 'scripts/install-engine.' + ext;
    fs.copyFileSync(path.resolve(__dirname, '../client', script), path.join(client, script));
    const engine = path.join(client, 'engine');
    for (const installed of [false, true]) {
      if (installed) {
        fs.mkdirSync(engine);
        fs.writeFileSync(path.join(engine, 'existing.dll'), 'keep');
      }
      const result = require('node:child_process').spawnSync(ext === 'js' ? process.execPath : bash,
        ext === 'js' ? [script] : ['--noprofile', '--norc', script], {
          cwd: client, encoding: 'utf8', windowsHide: true, timeout: 10000,
          env: { ...process.env, PATH: '', BASH_ENV: '' }
        });
      assert.ifError(result.error);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /FHIR-Converter\/BUILDING\.md/);
      assert.deepEqual(fs.readdirSync(client).sort(), installed ? ['engine', 'scripts'] : ['scripts']);
      if (installed) assert.equal(fs.readFileSync(path.join(engine, 'existing.dll'), 'utf8'), 'keep');
    }
  });
}

test('test launches use the two shipping bundles alongside separate TypeScript modules', () => {
  const pkg = require('../package.json');
  assert.equal(pkg.main, './client/out/extension.bundle.js');
  assert.match(pkg.scripts.test, /^npm run compile-bundle &&/);
  for (const [project, name] of [['client', 'extension'], ['server', 'server']]) {
    const base = path.resolve(__dirname, '..', project, 'out', name);
    assert.notDeepEqual(fs.readFileSync(base + '.js'), fs.readFileSync(base + '.bundle.js'));
  }
  for (const project of ['client', 'server']) {
    assert.ok(fs.existsSync(path.resolve(__dirname, '..', project, 'out/test/suite/index.js')));
  }
});

for (const diff of [false, true]) {
  test('failed conversion only clears the previous ' + (diff ? 'diff' : 'result') + ' tab', async () => {
    class TabInputText { constructor(uri) { this.uri = uri; } }
    class TabInputTextDiff { constructor(original, modified) { Object.assign(this, { original, modified }); } }
    const tabs = [{ input: new TabInputText('notes') }, { input: new TabInputTextDiff('other', 'output') }];
    const closed = [], logs = [], warnings = [];
    const window = {
      tabGroups: { all: [{ viewColumn: 3, tabs }], close: tab => closed.push(tab) },
      createStatusBarItem: () => ({ show() {}, hide() {} }),
      showTextDocument() {}, showWarningMessage(message) { warnings.push(message); }
    };
    let exists = true;
    const converter = {
      convert: () => ({ resultFile: 'output', validationErrorMessage: exists ? undefined : 'invalid sensitive-field-value' }),
      getHistory: () => ['output', 'original']
    };
    const settings = { getWorkspaceState: key => key, getWorkspaceConfiguration: key => key === 'enableDiffView' && diff };
    const started = [], finished = [];
    const { convertCommand } = load('client/out/view/user-commands/convert.js', {
      vscode: { window, TabInputText, TabInputTextDiff, Uri: { file: f => f }, ViewColumn: { Three: 3 }, StatusBarAlignment: {} },
      fs: { existsSync: () => exists },
      './convert-fhirtofsh': {
        beginFhirTransformation() { const token = Symbol(); started.push(token); return token; },
        onFhirResult(input, result, token) { assert.equal(token, started.at(-1)); },
        finishFhirTransformation(token) { finished.push(token); }
      },
      '../../core/globals': { globals: { settingManager: settings } },
      '../../core/converter/converter-factory': { ConverterEngineFactory: { getInstance: () => ({ createConverter: () => converter }) } },
      '../../extension': { logChannel: { appendLine(line) { logs.push(line); } } },
      '../../i18n/localize': { default: key => key },
      '../common/diagnostic/used-segments-diagnostic': { clearDiagnostics() {} },
      '../common/file-dialog/file-dialog-interaction': { getUnsavedFiles: () => [], isDirtyFile: () => false },
      '../common/editor/show-differential-view': { showDifferentialView: (a, b) => tabs.push({ input: new TabInputTextDiff(a, b) }) },
      '../common/editor/show-result-editor': { showResultEditor: uri => tabs.push({ input: new TabInputText(uri) }) }
    });
    const request = { dataFile: 'selected.json', startConverter: async () => {
      assert.equal(started.length, 1, 'reserve before startup');
      throw new Error('startup interrupted');
    }};
    await assert.rejects(convertCommand(true, true, request), /startup interrupted/);
    assert.deepEqual(finished, started);
    finished.length = started.length = 0;
    await convertCommand(true, true);
    assert.equal(tabs.length, 3);
    const output = tabs[2];
    assert.ok(output.input instanceof (diff ? TabInputTextDiff : TabInputText));
    tabs.unshift({ ...output, isDirty: true }, { ...output, isPinned: true });
    exists = false;
    await convertCommand(true, true);
    assert.match(warnings.at(-1), /invalid sensitive-field-value/);
    assert.deepEqual(logs, ['message.outputValidationErrorFromEngine']);
    assert.equal(closed.length, 1);
    assert.equal(closed[0], output);
    assert.equal(started.length, 2);
    assert.deepEqual(finished, started);
    converter.convert = () => { throw new Error('Engine failed'); };
    await assert.rejects(convertCommand(true, true), /Engine failed/);
    assert.equal(started.length, 3);
    assert.deepEqual(finished, started);
  });
}

test('missing metadata reaches the creation prompt, malformed metadata stays a parse error', async () => {
  const localize = { default: key => key };
  const globals = { settingManager: { getWorkspaceState: () => 'templates' } };
  const prompts = [];
  const messages = [];
  const { handle } = load('client/out/view/common/error/error-handler.js', {
    vscode: { window: { showErrorMessage: message => messages.push(message) } },
    '../../../core/globals': { globals },
    '../../../i18n/localize': localize,
    '../../common/file-dialog/file-dialog-interaction': { askCreateMetadata: (...args) => prompts.push(args) }
  });
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'FLC recovery '));
  try {
    const { FhirConverterEngine } = load('client/out/core/converter/engine/fhir-converter-engine.js', {
      '../../../i18n/localize': localize, '../../../extension': {}, '../../common/utils/engine-utils': {},
      child_process: { execFileSync: () => assert.fail('Unexpected Engine invocation') }
    });
    const engine = new FhirConverterEngine(dir, path.join(dir, 'test.liquid'), dir, '', dir);
    const convert = () => engine.process(__filename, true, false);
    await Promise.resolve().then(convert).catch(handle);
    assert.deepEqual(prompts, [['error.conversion', 'message.createMetadata', 'templates']]);
    assert.deepEqual(messages, []);
    fs.writeFileSync(path.join(dir, 'metadata.json'), '{');
    assert.throws(convert, SyntaxError);
    assert.equal(prompts.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('batch CLI diagnostics, paths and malformed resources stay out of host and Output logs', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'FLC-sensitive-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const template = path.join(root, 'sensitive-template.liquid');
  fs.writeFileSync(template, '');
  const logs = [], errors = [], options = [];
  const { batchConvertCommand } = load('client/out/view/user-commands/convert-batch.js', {
    vscode: {
      workspace: { workspaceFolders: [{ uri: { fsPath: root } }] },
      window: { showErrorMessage: msg => errors.push(msg), showInformationMessage() {} }
    },
    '../../extension': { logChannel: { show() {}, appendLine: line => logs.push(line) } },
    '../../core/globals': { globals: { settingManager: { getWorkspaceState: key => key === 'templateFolder' ? root : template } } },
    '../../core/common/utils/engine-utils': { resolveEngineFolder: () => root },
    child_process: { execFileSync: (_, args, opts) => {
      options.push(Array.from(opts.stdio));
      if (options.length === 1) throw Object.assign(new Error('sensitive command'), { stderr: Buffer.from('sensitive diagnostic') });
      const output = args[args.indexOf('-o') + 1];
      fs.writeFileSync(path.join(output, 'sensitive-record.json'), 'sensitive invalid JSON');
      fs.writeFileSync(path.join(output, 'sensitive-wrapped.json'), '{"FhirResource":{"resourceType":"Patient","id":"synthetic"}}');
    } }
  });
  await batchConvertCommand({ fsPath: root });
  assert.deepEqual(errors, ['Batch conversion failed: sensitive diagnostic']);
  assert.equal(logs.at(-1), 'Batch conversion failed.');
  fs.writeFileSync(path.join(root, 'sushi-config.yaml'), 'resources:\n');
  await batchConvertCommand({ fsPath: root });
  assert.deepEqual(options, Array(2).fill(['ignore', 'ignore', 'pipe']));
  assert.match(fs.readFileSync(path.join(root, 'sushi-config.yaml'), 'utf8'), /Patient\/synthetic/);
  assert.match(logs.join(' '), /Failed to normalize/);
  assert.doesNotMatch(logs.join(' '), /sensitive|synthetic/);
});

function cliFixture(t, execute) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'FLC engine '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { FhirConverterEngine } = load('client/out/core/converter/engine/fhir-converter-engine.js', {
    '../../../i18n/localize': { default: key => key },
    '../../common/utils/engine-utils': {
      checkConversionSuccess: msg => msg.Status === 'OK',
      checkConversionHasValidationError: msg => msg.Status === 'OutputValidationError'
    },
    child_process: { execFileSync: (_, args, options) => {
      assert.equal(options.stdio, 'pipe', 'never mirror resource diagnostics to host stderr');
      const file = args[args.indexOf('-f') + 1];
      if (fs.existsSync(file)) fs.unlinkSync(file);
      const envelope = execute(args[args.indexOf('-s') + 1], file);
      fs.writeFileSync(file, JSON.stringify(envelope));
    }}
  });
  const engine = new FhirConverterEngine(dir, path.join(dir, 'template.liquid'), dir, '', dir);
  return { dir, convert(serializationType) {
    fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify({ serializationType }));
    return engine.process(__filename, false, false);
  }};
}

test('isolate the CLI response and preserve raw escaping even on validation failure', t => {
  const raw = JSON.stringify({ value: 'a"b\n\tc\\d' });
  let response;
  const f = cliFixture(t, (_, file) => {
    response = file;
    return { Status: 'OutputValidationError', RawOutput: raw, ErrorMessage: 'invalid' };
  });
  const existing = path.join(f.dir, 'temp.txt');
  fs.writeFileSync(existing, 'mine');
  const result = f.convert('json');
  assert.equal(fs.readFileSync(result.resultFile, 'utf8'), raw);
  assert.equal(fs.readFileSync(existing, 'utf8'), 'mine');
  assert.equal(fs.existsSync(path.dirname(response)), false);
});

test('match the CLI serialization aliases, unwrapping XML and rejecting invalid formats', t => {
  const formats = [];
  const f = cliFixture(t, format => {
    formats.push(format);
    return { Status: 'OK', FhirResource: format === 'xml' ? { format, resource: '<Patient/>' } : {} };
  });
  for (const type of ['JS', 'default', ' json ', ' ', undefined]) {
    assert.equal(path.extname(f.convert(type).resultFile), '.json');
  }
  const xml = f.convert(' XML ').resultFile;
  assert.equal(path.extname(xml), '.xml');
  assert.equal(fs.readFileSync(xml, 'utf8'), '<Patient/>');
  for (const type of ['yaml', 5]) assert.throws(() => f.convert(type), { name: 'error.conversion' });
  assert.deepEqual(formats, ['json', 'json', 'json', 'json', 'json', 'xml']);
});

test('only CLI postprocessing failures become validation warnings, with cleanup on every exit', t => {
  let response, failure;
  const f = cliFixture(t, (_, file) => { response = file; throw failure; });
  const existing = path.join(f.dir, 'temp.txt');
  fs.writeFileSync(existing, 'mine');
  failure = { status: 255, stderr: Buffer.from('PostProcess failed: wrong exit') };
  assert.throws(() => f.convert(), { name: 'error.conversion' });
  for (const status of [-1, 255, 1, null]) {
    failure = { status, stderr: Buffer.from('Process failed: bad template') };
    assert.throws(() => f.convert(), { name: 'error.conversion', message: 'Process failed: bad template' });
    assert.equal(fs.existsSync(path.dirname(response)), false);
    assert.equal(fs.readFileSync(existing, 'utf8'), 'mine');
  }
  for (const status of [1401, 1405 & 255]) {
    failure = { status, stderr: Buffer.from('PostProcess failed: invalid output') };
    assert.equal(f.convert().validationErrorMessage, 'PostProcess failed: invalid output');
    assert.equal(fs.existsSync(path.dirname(response)), false);
  }
});

test('history cleanup only removes literal timestamped names for the same output', async t => {
  const { Converter } = require('../client/out/core/converter/converter');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'FLC history '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const converter = new Converter({}, dir);
  const own = ['data[1]+a.b.11.xml', 'data[1]+a.b.9.xml'];
  const unrelated = ['data1+a.b.12.xml', 'data[1]+a.b.notes.xml', 'data[1]+a.b.3.json', 'data[1]+a.b.1.2.xml'];
  for (const file of [...own, ...unrelated]) fs.writeFileSync(path.join(dir, file), 'test');
  const target = path.join(dir, own[0]);
  assert.deepEqual(converter.getHistory(target).map(f => path.basename(f)), own);
  await converter.clearHistory(target, 1, 1);
  assert.deepEqual(fs.readdirSync(dir).sort(), [own[0], ...unrelated].sort());
});

test('direct mapped JSON generation stays available when converter startup fails', async () => {
  const f = extensionFixture(true);
  f.fail = 'server';
  await f.activate();
  await f.commands.convertFhirToFsh('mapped.json');
  assert.deepEqual(f.calls, ['mapped.json']);
  assert.equal(f.attempts, 1);
});

test('the language client sends the same default and relative roots as conversion', async () => {
  const section = 'vscode-fhir-liquid-converter';
  let configured = '';
  const workspace = {
    workspaceFolders: [{ uri: { fsPath: __dirname } }],
    getConfiguration: () => ({ get: () => configured })
  };
  const { createLanguageClient } = load('client/out/core/language-client/language-client.js', {
    vscode: { workspace },
    'vscode-languageclient': { TransportKind: {}, LanguageClient: class {
      constructor(id, title, server, options) {
        assert.equal(id, 'vscode-fhir-liquid-converter.languageServer');
        assert.equal(title, 'FLC Language Server');
        assert.equal(server.run.module, path.join('server', 'out', 'server.bundle.js'));
        assert.equal(server.debug.module, server.run.module);
        this.options = options;
      }
    }}
  });
  const { options } = createLanguageClient({ asAbsolutePath: p => p });
  const settings = () => options.middleware.workspace.configuration({ items: [{ section }] }, null, () => [{}]);
  assert.equal((await settings())[0].templateFolder, path.join(__dirname, 'input/flc/templates'));
  configured = 'custom/templates';
  assert.equal((await settings())[0].templateFolder, path.join(__dirname, configured));
  configured = __dirname;
  assert.equal((await settings())[0].templateFolder, __dirname);
});

// Load the TypeScript module with a scoped host, leaving the shipping bundle untouched.
function extensionFixture(eager = false, root) {
  const commands = {};
  const calls = [];
  const globals = {};
  const active = new Set();
  const context = { subscriptions: [], workspaceState: { get: () => 'selected.json' }, globalStorageUri: { fsPath: __dirname } };
  const state = { attempts: 0, stops: 0, fail: '', commands, active, globals, calls };
  const resource = name => {
    const entry = { name, dispose: () => active.delete(entry) };
    active.add(entry);
    return entry;
  };
  const ext = load('client/out/extension.js', {
    vscode: {
      window: {
        createOutputChannel(name) {
          state.channel = name;
          state.lines = [];
          return { name, appendLine: line => state.lines.push(line) };
        },
        showWarningMessage() {}
      },
      workspace: {
        workspaceFolders: root ? [{ uri: { fsPath: root } }] : undefined,
        findFiles: async () => eager ? ['example.liquid'] : [],
        onDidOpenTextDocument: () => ({}), onDidChangeConfiguration: listener => {
          if (state.fail === 'listener') throw new Error('listener failed');
          state.changeFolder = value => {
            state.configured = value;
            return listener({ affectsConfiguration: key => key === 'vscode-fhir-liquid-converter.templateFolder' });
          };
          return resource('listener');
        }
      }
    },
    './core/globals': { globals },
    './core/settings/settings-manager': { SettingManager: class {
      constructor() { state.attempts++; }
      getWorkspaceConfiguration(key) { return key === 'templateFolder' ? state.configured : 'results'; }
      async updateWorkspaceState(key, value) { state[key] = value; }
      async updateWorkspaceConfiguration() { if (state.fail === 'config') throw new Error('bad folder'); }
    }},
    './core/common/utils/file-utils': { checkCreateFolders() {} },
    './core/language-client/language-client': { createLanguageClient: () => ({
      start() {}, async onReady() { if (state.fail === 'server') throw new Error('start failed'); },
      async stop() { state.stops++; }
    }) },
    './telemetry/telemetry': { Reporter: class { constructor() { return resource('reporter'); } } },
    './view/ai-assistance': { registerAiAssistance() {} },
    './view/common/commands/register-command': { registerCommand: (_, id, run) => { commands[id.split('.').pop()] = run; } },
    './view/common/status-bar/set-status-bar': { setStatusBar: () => resource('status') },
    './view/user-commands/convert': { convertCommand: async (syntax, profile, request) => {
      assert.equal(request.dataFile, 'selected.json');
      await request.startConverter();
      calls.push([syntax, profile]);
    } },
    './view/user-commands/create-converter-workspace': { createConverterWorkspaceCommand: () => calls.push('create') },
    './view/user-commands/update-template-folder': { updateTemplateFolderCommand: () => calls.push('update') },
    './view/user-commands/convert-fhirtofsh': { registerExampleGeneration() {}, convertFhirToFshCommand: uri => calls.push(uri) },
    ...Object.fromEntries([
      'convert-batch', 'select-data', 'select-template'].map(name => ['./view/user-commands/' + name, {}]))
  });
  return Object.assign(state, { activate: () => ext.activate(context), deactivate: () => ext.deactivate() });
}

test('FLC listing describes language tools and diagnostics without legacy branding', () => {
  const pkg = require('../package.json');
  assert.equal(pkg.publisher + '.' + pkg.name, 'servicewell.vscode-fhir-liquid-converter');
  assert.deepEqual(pkg.categories, ['Programming Languages', 'Linters']);
  assert.doesNotMatch([pkg.description, ...pkg.keywords].join(' '), /azure|liquid/i);
  assert.equal(pkg.contributes.configuration.title, pkg.displayName);
  for (const command of pkg.contributes.commands) assert.doesNotMatch(command.title, /FHIR Liquid Converter/i);
});

test('converter output uses the extension display name throughout startup', async () => {
  const { displayName } = require('../package.json');
  const f = extensionFixture(true, __dirname);
  f.configured = __dirname;
  await f.activate();
  assert.equal(f.channel, displayName);
  assert.deepEqual(f.lines, [`${displayName} starting up...`, `✅ ${displayName} is ready.`]);
  const missing = path.join(__dirname, 'missing-templates');
  await f.changeFolder(missing);
  assert.equal(f.lines.at(-1), `${displayName}: Could not find template folder at ${missing}.`);
  await f.deactivate();
});

test('standalone template roots take precedence and only an empty setting selects the IG folder', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'FLC standalone & test '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const f = extensionFixture(true, root);
  f.configured = root;
  await f.activate();
  assert.equal(f.templateFolder, root);
  const ig = path.join(root, 'input/flc/templates');
  fs.mkdirSync(ig, { recursive: true });
  const custom = path.join(root, 'my templates');
  fs.mkdirSync(custom);
  await f.changeFolder('my templates');
  assert.equal(f.templateFolder, custom);
  await f.changeFolder('missing');
  assert.equal(f.templateFolder, undefined);
  await f.changeFolder('');
  assert.equal(f.templateFolder, ig);
  await f.deactivate();
});

test('workspace creation works before startup and after configuration or language server failures', async () => {
  for (const failure of ['', 'config', 'server']) {
    const f = extensionFixture(Boolean(failure));
    f.fail = failure;
    await f.activate();
    const attempts = failure ? 1 : 0;
    assert.equal(f.attempts, attempts);
    await f.commands.createConverterWorkspace();
    assert.equal(f.attempts, attempts);
    assert.deepEqual(f.calls, ['create']);
    f.fail = '';
    await f.commands.updateTemplateFolder();
    assert.equal(f.attempts, attempts + 1);
    assert.deepEqual(f.calls, ['create', 'update']);
  }
});

test('result and diff editors preserve unrelated preview tabs', async () => {
  const opened = [];
  const vscode = {
    ViewColumn: { Three: 3 },
    window: { showTextDocument: (_, options) => opened.push(options) },
    workspace: { openTextDocument: async uri => uri },
    commands: { executeCommand: (...args) => opened.push(args.at(-1)) },
  };
  const editor = 'client/out/view/common/editor/';
  const uri = { fsPath: 'result.json' };
  await load(editor + 'show-result-editor.js', { vscode }).showResultEditor(uri);
  await load(editor + 'show-differential-view.js', {
    vscode, '../../../core/common/utils/string-utils': { getDiffResultFileName: () => 'diff' }
  }).showDifferentialView(uri, uri);
  assert.deepEqual(opened.map(o => [o.viewColumn, o.preview]), [[3, false], [3, false]]);
});

test('failed early startup leaves activation and retry available', async () => {
  const f = extensionFixture(true);
  f.fail = 'config';
  await f.activate();
  assert.equal(f.attempts, 1);
  assert.equal(f.active.size, 0);
  assert.equal(f.globals.settingManager, undefined);
  f.fail = '';
  await f.commands.convert();
  assert.equal(f.attempts, 2);
  assert.deepEqual(f.calls, [[true, false]]);
});

test('concurrent commands share startup and clean up a failed language client before retry', async () => {
  const f = extensionFixture();
  await f.activate();
  f.fail = 'server';
  const results = await Promise.allSettled([f.commands.convert(), f.commands.convert()]);
  assert.deepEqual(results.map(r => r.reason?.message), ['start failed', 'start failed']);
  assert.equal(f.attempts, 1);
  assert.equal(f.stops, 1);
  assert.equal(f.active.size, 0);
  assert.equal(f.globals.settingManager, undefined);
  assert.deepEqual(f.calls, []);
  f.fail = '';
  await Promise.all([f.commands.convert(), f.commands.convertWithProfileValidation()]);
  assert.equal(f.attempts, 2);
  assert.deepEqual(Array.from(f.active, item => item.name).sort(), ['listener', 'reporter', 'status']);
  await f.deactivate();
  assert.equal(f.stops, 2);
});

test('legacy and current conversion commands keep their validation flags', async () => {
  const f = extensionFixture();
  await f.activate();
  const pkg = require('../package.json');
  for (const command of ['convertWithoutValidation', 'convertWithoutSyntaxValidation', 'convert', 'convertWithProfileValidation']) {
    const id = 'vscode-fhir-liquid-converter.' + command;
    assert.ok(pkg.activationEvents.includes('onCommand:' + id), id);
    const entry = pkg.contributes.commands.find(c => c.command === id);
    assert.ok(entry, id);
    if (command !== 'convertWithoutValidation') assert.equal(entry.category, 'FLC: Convert');
    await f.commands[command]();
  }
  assert.deepEqual(f.calls, [[false, false], [false, false], [true, false], [true, true]]);
  assert.equal(f.attempts, 1);
});

test('a late failure disposes the status bar and reporter before another command retries', async () => {
  const f = extensionFixture();
  await f.activate();
  f.fail = 'listener';
  await assert.rejects(f.commands.convert(), /listener failed/);
  assert.equal(f.stops, 1);
  assert.equal(f.active.size, 0);
  assert.equal(f.globals.settingManager, undefined);
  f.fail = '';
  await f.commands.convert();
  assert.equal(f.attempts, 2);
  assert.equal(f.active.size, 3);
  assert.deepEqual(f.calls, [[true, false]]);
});
