const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { resolveGoFsh, probeGoFsh, generateExample, saveExample, saveProjectFile, examplePath, exampleRevision } = require('../client/out/core/gofsh');
const { withExample, exampleFiles } = require('../client/out/core/ig-example');
const { load } = require('../client/node_modules/js-yaml');
const pkg = require('../package.json');
const command = pkg.name + '.convertFhirToFsh';

function temp(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'FLC & $ test ')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('opening JSON activates FLC even when the workspace search times out', () => {
  for (const language of ['json', 'jsonc']) assert.ok(pkg.activationEvents.includes('onLanguage:' + language));
});

test('both FSH actions are visible for trusted local JSON and disabled until GoFSH is verified', () => {
  assert.ok(!pkg.extensionDependencies && !pkg.extensionPack);
  assert.ok(pkg.contributes.commands.some(c => c.command === pkg.name + '.createConverterWorkspace'));
  assert.equal(pkg.contributes.configuration.properties[pkg.name + '.gofshPath'].scope, 'machine');
  const actions = pkg.contributes.commands.filter(c => /fsh/i.test(c.command));
  assert.deepEqual(actions.map(c => c.command), [pkg.name + '.convertToFsh', command]);
  assert.deepEqual(actions.map(c => c.title), ['FLC: Convert to FSH', 'FLC: Add as an example']);
  for (const action of actions) for (const menu of ['editor/context', 'explorer/context', 'commandPalette']) {
    const { when } = pkg.contributes.menus[menu].find(c => c.command === action.command);
    assert.equal(when, 'isWorkspaceTrusted && resourceScheme == file && resourceExtname == .json');
    assert.equal(action.enablement, pkg.name + '.gofshAvailable && isWorkspaceTrusted');
  }
  for (const folder of ['..', '../client', '../server']) {
    const lock = require(folder + '/package-lock.json');
    assert.ok(!Object.keys(lock.packages).some(p => /\/(gofsh|sql\.js|fsh-sushi|fhir-package-loader)$/.test(p)));
  }
});

test('reject relative paths, shell fragments, workspace tools and workspace links', async t => {
  const dir = temp(t);
  const workspace = path.join(dir, 'project');
  fs.mkdirSync(workspace);
  const file = path.join(workspace, 'gofsh.cjs');
  fs.writeFileSync(file, 'throw Error("must not run")');
  fs.symlinkSync(workspace, path.join(dir, 'link'), 'junction');
  for (const name of ['', './gofsh', 'gofsh --flag', file, path.join(dir, 'link/gofsh.cjs')]) {
    assert.equal(await resolveGoFsh(name, [workspace], '.'), undefined);
  }
});

test('discover npm launcher on PATH without executing Windows cmd or PowerShell', async t => {
  const dir = temp(t);
  const stale = temp(t);
  const staleFile = path.join(stale, process.platform === 'win32' ? 'gofsh.cmd' : 'gofsh');
  fs.writeFileSync(staleFile, 'not executable', { mode: 0o600 });
  const script = path.join(dir, 'node_modules/gofsh/bin.cjs');
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(script, "console.log('goFSH v2.6.1')", { mode: 0o700 });
  if (process.platform === 'win32') {
    fs.writeFileSync(path.join(dir, 'gofsh.cmd'), 'exit /b 31');
    fs.writeFileSync(path.join(dir, 'node_modules/gofsh/package.json'), '{"name":"gofsh","bin":{"gofsh":"bin.cjs"}}');
  } else {
    fs.symlinkSync(script, path.join(dir, 'gofsh'));
  }
  const search = [stale, dir, path.dirname(process.execPath)].join(path.delimiter);
  assert.equal(await resolveGoFsh(staleFile, [], search), undefined);
  const tool = await resolveGoFsh('', [], search);
  assert.deepEqual(tool.args, [fs.realpathSync.native(script)]);
  assert.equal(await probeGoFsh(tool), true);
  fs.writeFileSync(script, "console.log('another tool')");
  assert.equal(await probeGoFsh(tool), false);
});

const resource = '{"resourceType":"Patient","id":"synthetic"}';
const mapping = { input: 'sample.hl7', output: 'Example.fsh', title: 'A "quote" $&', description: 'two\nlines' };
test('stage only one input, escape metadata and clean up on success and CLI errors', async t => {
  const dir = temp(t);
  const file = path.join(dir, 'fake tool.cjs');
  const record = path.join(dir, 'cwd.txt');
  const tool = { command: process.execPath, args: [file] };
  const script = `
    const fs = require('node:fs'), assert = require('node:assert/strict');
    fs.writeFileSync(${JSON.stringify(record)}, process.cwd());
    assert.deepEqual(process.argv.slice(2), ['in', '--out', 'out', '--style', 'single-file', '--log-level', 'error']);
    assert.deepEqual(fs.readdirSync('in'), ['resource.json']);
    assert.equal(fs.readFileSync('in/resource.json','utf8'), ${JSON.stringify(resource)});
    fs.mkdirSync('out/input/fsh', {recursive:true});
    fs.writeFileSync('out/input/fsh/resources.fsh', 'Instance: test\\r\\nInstanceOf: Patient\\r\\nUsage: #example\\r\\n');
  `;
  fs.writeFileSync(file, script);
  assert.equal(await probeGoFsh(tool, async () => false), false);
  await assert.rejects(generateExample(tool, resource, mapping, async () => false), /invocation changed/);
  assert.equal(fs.existsSync(record), false);
  const output = await generateExample(tool, '\uFEFF' + resource, mapping);
  assert.equal(output.replace(/\r/g, ''), 'Instance: test\nInstanceOf: Patient\nTitle: "A \\"quote\\" $&"\nDescription: "two\\nlines"\nUsage: #example\n');
  assert.equal(fs.existsSync(fs.readFileSync(record, 'utf8')), false);
  for (const failure of ['process.exit(2)', "console.log('1 Error')",
    "fs.writeFileSync('out/input/fsh/resources.fsh','')", "fs.writeFileSync('out/input/fsh/extra.fsh','x')"]) {
    fs.writeFileSync(file, script + failure);
    await assert.rejects(generateExample(tool, resource, mapping));
    assert.equal(fs.existsSync(fs.readFileSync(record, 'utf8')), false);
  }
  await assert.rejects(generateExample(tool, '{}', mapping), /FHIR resource/);
});

test('confine .fsh writes, reject linked parents and safely replace a mapped file', async t => {
  const root = temp(t);
  const outside = temp(t);
  for (const name of ['../../bad.fsh', 'file.json', path.join(outside, 'bad.fsh')]) {
    assert.throws(() => examplePath(root, 'examples', name));
  }
  fs.symlinkSync(outside, path.join(root, 'escape'), 'junction');
  await assert.rejects(saveExample(root, path.join(root, 'escape', 'nested', 'bad.fsh'), 'test'));
  assert.deepEqual(fs.readdirSync(outside), []);
  const file = examplePath(root, 'examples & samples', 'ok.fsh');
  await saveExample(root, file, 'first');
  await saveExample(root, file, 'second');
  assert.equal(fs.readFileSync(file, 'utf8'), 'second');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['ok.fsh']);
});

function host(t, platform = process.platform) {
  const root = temp(t);
  const localFile = name => ({ scheme: 'file', fsPath: path.join(root, name) });
  const result = localFile('result.json');
  fs.writeFileSync(result.fsPath, resource);
  const calls = [], notices = [], states = [];
  const examples = { enabled: true, autoGenerateOnTransform: true, outputExamplesFolder: 'input/fsh', generateExampleFrom: [mapping] };
  const host = { root, result, input: localFile(mapping.input).fsPath, examples, calls, notices, states, installed: true };
  const noop = () => ({});
  const workspace = host.workspace = {
    isTrusted: false, workspaceFolders: [{ uri: localFile('') }], textDocuments: [],
    getConfiguration: () => ({ get: () => '' }),
    createFileSystemWatcher: () => ({ onDidChange: noop, onDidCreate: noop, onDidDelete: noop }),
    onDidGrantWorkspaceTrust: cb => { host.refresh = cb; }, onDidChangeWorkspaceFolders: noop, onDidChangeConfiguration: noop,
  };
  const vscode = host.vscode = {
    languages: { getLanguages: async () => [] },
    workspace, commands: { executeCommand: (id, key, state) => {
      if (id === 'setContext') states.push([key, state]);
      else host.action = [id, key];
    } },
    Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    window: {
      onDidChangeActiveTextEditor: cb => { host.changeEditor = cb; },
      showInformationMessage: async (msg, ...options) => { notices.push(msg); host.options = options; return host.choice; },
      onDidChangeWindowState: cb => { host.focus = () => cb({ focused: true }); }, showTextDocument: noop, showWarningMessage: msg => notices.push(msg),
      activeTextEditor: { document: { uri: { scheme: 'untitled' }, getText: () => assert.fail('Read virtual editor') } } },
    Uri: { file: f => f, joinPath: (_, f) => f }, ViewColumn: { Four: 4 }
  };
  const deps = {
    vscode, 'node:process': { platform },
    '../../core/settings/settings-manager': { SettingManager: { readConfig: () => host.config ? host.config() : ({ includeInIG: { examples } }) } },
    '../../core/gofsh': {
      resolveGoFsh: async () => { calls.push('resolve'); return host.installed ? { command: 'node', args: ['gofsh.js'] } : undefined; },
      probeGoFsh: async () => true, examplePath, exampleRevision, saveProjectFile,
      generateExample: async (_, json) => { calls.push(json); if (host.fail) throw new Error('confidential'); return 'new'; },
      saveExample: async (_, file) => { calls.push(file); return true; }
    }
  };
  host.gofsh = deps['../../core/gofsh'];
  const filename = path.resolve(__dirname, '../client/out/view/user-commands/convert-fhirtofsh.js');
  const local = createRequire(filename);
  host.api = {};
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { exports: host.api, require: id => deps[id] ?? local(id) });
  const store = new Map();
  host.api.registerExampleGeneration({ subscriptions: [], asAbsolutePath: f => f, workspaceState: {
    get: key => store.get(key), update: (key, value) => store.set(key, value)
  }});
  host.transform = async () => {
    const generation = host.api.beginFhirTransformation(host.input);
    try {
      await host.api.onFhirResult(host.input, host.result.fsPath, generation);
    } finally {
      host.api.finishFhirTransformation(generation);
    }
  };
  return host;
}

function reviewHost(t) {
  const h = host(t);
  const files = exampleFiles(h.root, 'Patient-synthetic');
  h.config = () => fs.existsSync(files.config) ? load(fs.readFileSync(files.config, 'utf8')) : undefined;
  h.workspace.isTrusted = true;
  h.gofsh.saveExample = saveExample;
  h.gofsh.convertResource = async (_, json, launch) => {
    assert.equal(await launch(), true);
    h.calls.push(json);
    if (h.fail) throw new Error('confidential');
    return 'Instance: synthetic\nInstanceOf: Patient\nUsage: #example\n';
  };
  h.vscode.window.showInputBox = async options => {
    h.prompts = (h.prompts || 0) + 1;
    return options.value;
  };
  h.refresh();
  h.add = () => h.api.convertFhirToFshCommand(h.result);
  return Object.assign(h, {json: files.json, review: files.review, configFile: files.config});
}

test('standalone conversion opens an untitled buffer even without an IG config or FSH extension', async t => {
  const h = reviewHost(t);
  let preview;
  h.workspace.openTextDocument = async options => { preview = options; return options; };
  await h.api.convertToFshCommand(h.result);
  assert.match(preview.content, /InstanceOf: Patient/);
  assert.equal(preview.language, 'plaintext');
  assert.deepEqual(fs.readdirSync(h.root), ['result.json']);
  h.workspace.isTrusted = false;
  preview = undefined;
  await h.api.convertToFshCommand(h.result);
  assert.equal(preview, undefined);
});

test('first use preserves the original resource bytes and reuses the input mapping after another transformation', async t => {
  const h = reviewHost(t);
  const raw = '\uFEFF{\r\n "resourceType":"Patient", "id":"synthetic", "invalidField":1.2300\r\n}\r\n';
  fs.writeFileSync(h.result.fsPath, raw);
  await h.transform();
  await h.add();
  assert.equal(fs.readFileSync(h.json, 'utf8'), raw);
  assert.match(fs.readFileSync(h.review, 'utf8'), /Review only[\s\S]+InstanceOf: Patient/);
  assert.equal(fs.existsSync(path.join(h.root, 'input/fsh')), false);
  const config = h.config().includeInIG.examples;
  assert.equal(config.autoGenerateOnTransform, false);
  assert.deepEqual(config.generateExampleFrom, [{input:'sample.hl7', exampleName:'Patient-synthetic'}]);
  h.result.fsPath = path.join(h.root, 'another-result.json');
  fs.writeFileSync(h.result.fsPath, resource);
  await h.transform();
  assert.equal(fs.readFileSync(h.json, 'utf8'), raw);
  await h.add();
  assert.equal(fs.readFileSync(h.json, 'utf8'), resource);
  assert.equal(h.prompts, 1);
  assert.deepEqual(h.config().includeInIG.examples, config);
});

test('JSON stays authoritative even if GoFSH cannot render it, with an explicit stale review warning', async t => {
  const h = reviewHost(t);
  h.fail = true;
  await h.add();
  assert.equal(fs.readFileSync(h.json, 'utf8'), resource);
  assert.equal(fs.existsSync(h.review), false);
  assert.equal(h.config().includeInIG.examples.generateExampleFrom[0].input, 'result.json');
  assert.match(h.notices.join(' '), /missing/);
  assert.doesNotMatch(h.notices.join(' '), /confidential|synthetic/);
  h.fail = false;
  await h.add();
  const previous = fs.readFileSync(h.review, 'utf8');
  h.fail = true;
  fs.writeFileSync(h.result.fsPath, resource + '\n');
  await h.add();
  assert.equal(fs.readFileSync(h.json, 'utf8'), resource + '\n');
  assert.equal(fs.readFileSync(h.review, 'utf8'), previous);
  assert.match(h.notices.at(-1), /out of date/);
});

test('setting up review mappings retains comments, line endings, legacy links and automatic settings', async t => {
  const h = reviewHost(t);
  const raw = '# retain me\r\nflc:\r\n  enabled: true\r\nincludeInIG:\r\n  examples:\r\n    enabled: true\r\n    autoGenerateOnTransform: true\r\n    generateExampleFrom:\r\n      - input: other.json # keep\r\n        output: Other.fsh\r\n';
  fs.writeFileSync(h.configFile, raw);
  await h.transform();
  await h.add();
  assert.ok(fs.readFileSync(h.configFile, 'utf8').endsWith('      - input: other.json # keep\r\n        output: Other.fsh\r\n'));
  assert.ok(fs.readFileSync(h.configFile, 'utf8').startsWith('# retain me\r\n'));
  assert.equal(h.config().includeInIG.examples.generateExampleFrom.length, 2);
  fs.writeFileSync(h.result.fsPath, resource + '\n');
  await h.transform();
  assert.equal(fs.readFileSync(h.json, 'utf8'), resource + '\n');
});

test('first use also handles missing blocks, empty lists and strict JSON configs and refuses unsafe edits', () => {
  for (const raw of ['# comment\n', 'flc:\n  enabled: true\n', 'includeInIG:\n  other: 1\n',
    'includeInIG:\n  examples:\n    enabled: true\n', 'includeInIG:\n  examples:\n    enabled: true\n    generateExampleFrom: []\n',
    '{"includeInIG":{"examples":{"enabled":true,"generateExampleFrom":[]}}}']) {
    const result = load(withExample(raw, 'a # b.json', 'Example-1'));
    assert.equal(result.includeInIG.examples.generateExampleFrom[0].input, 'a # b.json');
  }
  for (const raw of ['[bad', 'includeInIG:\n  examples:\n    enabled: false\n', 'unrelated: [', 'flc: 1\nflc: 2']) {
    assert.throws(() => withExample(raw, 'data.json', 'Example-1'));
  }
  assert.throws(() => withExample('', '../data.json', 'Example-1'));
  assert.throws(() => withExample('', 'data.json', '../escape'));
});

for (const state of ['cancel', 'dirty config', 'concurrent config', 'same identity', 'existing review', 'linked examples', 'lost trust', 'edited resource']) {
  test('Add as an example refuses unsafe setup: ' + state, async t => {
    const h = reviewHost(t);
    const outside = temp(t);
    if (state === 'cancel') h.vscode.window.showInputBox = async () => undefined;
    if (state === 'dirty config') h.workspace.textDocuments.push({ uri: {scheme:'file', fsPath:h.configFile}, isDirty:true });
    if (state === 'same identity') {
      fs.mkdirSync(path.dirname(h.json), {recursive:true});
      fs.writeFileSync(path.join(path.dirname(h.json), 'other.json'), resource);
    }
    if (state === 'linked examples') {
      fs.mkdirSync(path.join(h.root, 'input'));
      fs.symlinkSync(outside, path.dirname(h.json), 'junction');
    }
    if (state === 'existing review') {
      fs.mkdirSync(path.dirname(h.review), {recursive:true});
      fs.writeFileSync(h.review, 'mine');
    }
    h.gofsh.convertResource = async () => {
      if (state === 'concurrent config') fs.writeFileSync(h.configFile, '# mine');
      if (state === 'lost trust') h.workspace.isTrusted = false;
      if (state === 'edited resource') fs.writeFileSync(h.result.fsPath, resource + '\n');
      return 'new';
    };
    await h.add();
    assert.equal(fs.existsSync(h.json), false);
    assert.deepEqual(fs.readdirSync(outside), []);
    if (state === 'existing review') assert.equal(fs.readFileSync(h.review, 'utf8'), 'mine');
    else assert.equal(fs.existsSync(h.review), false);
    if (state === 'concurrent config') assert.equal(fs.readFileSync(h.configFile, 'utf8'), '# mine');
    else assert.equal(fs.existsSync(h.configFile), false);
  });
}

function openJson(h, content, options = {}) {
  const document = {
    uri: h.result, positionAt: offset => offset,
    getText: range => content.slice(range.start, range.end),
    ...options
  };
  h.vscode.window.activeTextEditor = { document };
  h.changeEditor(h.vscode.window.activeTextEditor);
}

test('show setup once for an active saved FHIR resource after a failed check, never while checking', async t => {
  const h = host(t);
  const tick = () => new Promise(resolve => setImmediate(resolve));
  openJson(h, resource);
  await tick();
  assert.deepEqual(h.notices, [], 'untrusted');
  h.workspace.isTrusted = true;
  let finish;
  h.gofsh.probeGoFsh = () => new Promise(resolve => { finish = resolve; });
  h.refresh();
  openJson(h, resource);
  await tick();
  assert.equal(h.states.at(-1)[1], false);
  assert.deepEqual(h.notices, []);
  h.choice = 'Open GoFSH setting';
  finish(false);
  await tick();
  assert.equal(h.notices.length, 1);
  assert.match(h.notices[0], /optional GoFSH CLI/);
  assert.doesNotMatch(h.notices[0], /skipped|synthetic/);
  assert.deepEqual(h.options, ['Open GoFSH setting', 'View setup guide']);
  assert.deepEqual(h.action, ['workbench.action.openSettings', pkg.name + '.gofshPath']);
  openJson(h, resource);
  h.focus();
  await tick();
  assert.equal(h.notices.length, 1);
});

test('missing CLI hints follow editor changes and ignore unrelated, virtual and unsaved content', async t => {
  const h = host(t);
  h.workspace.isTrusted = true;
  h.installed = false;
  h.refresh();
  await new Promise(resolve => setImmediate(resolve));
  openJson(h, '{"nested":' + resource + '}');
  openJson(h, resource, { isDirty: true });
  openJson(h, resource, { uri: { scheme: 'git', fsPath: 'result.json' } });
  openJson(h, resource, { uri: { scheme: 'file', fsPath: 'result.txt' } });
  openJson(h, '{"name":"example"}');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.notices, []);
  h.choice = 'View setup guide';
  openJson(h, '{"resourceType":"Bundle","entry":[' + Array(1000).fill(resource).join(',') + ']}');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.notices.length, 1);
  assert.equal(h.action[0], 'markdown.showPreview');
  assert.match(h.action[1], /^readme\.md$/i);
});

test('rechecking temporarily disables commands and ignores an earlier failed probe', async t => {
  const h = host(t);
  const tick = () => new Promise(resolve => setImmediate(resolve));
  h.workspace.isTrusted = true;
  openJson(h, resource);
  h.refresh();
  await tick();
  assert.equal(h.states.at(-1)[1], true);
  let finish;
  h.gofsh.probeGoFsh = () => new Promise(resolve => { finish = resolve; });
  h.refresh();
  assert.equal(h.states.at(-1)[1], false);
  await tick();
  h.gofsh.probeGoFsh = async () => true;
  h.refresh();
  await tick();
  finish(false);
  await tick();
  assert.equal(h.states.at(-1)[1], true);
  assert.deepEqual(h.notices, []);
});

test('trust, enabled mappings and a working CLI control context and execution independently', async t => {
  const h = host(t);
  const run = () => h.transform();
  const tick = () => new Promise(resolve => setImmediate(resolve));
  await run();
  await tick();
  assert.deepEqual(h.states.at(-1), [pkg.name + '.gofshAvailable', false]);
  assert.deepEqual(h.calls, []);
  h.workspace.isTrusted = true;
  h.examples.enabled = false;
  h.refresh();
  await run();
  await tick();
  assert.deepEqual(h.calls, ['resolve'], 'probe the CLI for manual actions without triggering an automatic conversion');
  assert.equal(h.states.at(-1)[1], true);
  h.calls.length = 0;
  h.examples.enabled = true;
  assert.deepEqual(h.notices, []);
  h.installed = false;
  h.refresh();
  await run();
  await tick();
  assert.deepEqual(h.calls, ['resolve']);
  await run();
  assert.equal(h.notices.length, 1);
  assert.match(h.notices[0], /security findings/);
  assert.equal(h.states.at(-1)[1], false);
  h.installed = true;
  h.refresh();
  await tick();
  assert.equal(h.states.at(-1)[1], true);
  await run();
  assert.deepEqual(h.calls.slice(-2), [resource, path.join(h.root, 'input/fsh/Example.fsh')]);
  h.workspace.isTrusted = false;
  await run();
  assert.equal(h.calls.length, 4);
});

test('explicit mapped action uses selected saved result, skips unrelated or dirty files and isolates errors', async t => {
  const h = host(t);
  h.workspace.isTrusted = true;
  h.examples.autoGenerateOnTransform = false;
  h.refresh();
  await h.transform();
  await h.api.convertFhirToFshCommand();
  await h.api.convertFhirToFshCommand({ scheme: 'file', fsPath: path.join(h.root, 'unrelated.json') });
  h.workspace.textDocuments.push({ uri: h.result, isDirty: true });
  await h.api.convertFhirToFshCommand(h.result);
  assert.deepEqual(h.calls, ['resolve']);
  h.workspace.textDocuments.length = 0;
  await h.api.convertFhirToFshCommand(h.result);
  assert.deepEqual(h.calls.slice(-2), [resource, path.join(h.root, 'input/fsh/Example.fsh')]);
  h.examples.autoGenerateOnTransform = true;
  h.fail = true;
  await h.transform();
  assert.doesNotMatch(h.notices.join('\n'), /confidential|synthetic/);
  assert.equal(h.calls.filter(item => item.endsWith('.fsh')).length, 1);
});

for (const edit of ['lost permission', 'changed script', 'added workspace', 'lost trust']) {
  test('GoFSH revalidates the invocation after staging (' + edit + ')', async t => {
    const h = host(t);
    h.workspace.isTrusted = true;
    h.refresh();
    let checked = false;
    h.gofsh.generateExample = async (_, json, link, canLaunch) => {
      h.gofsh.resolveGoFsh = async () => {
        if (edit === 'lost permission') return undefined;
        if (edit === 'added workspace') h.workspace.workspaceFolders.push({ uri: { fsPath: 'another' } });
        if (edit === 'lost trust') h.workspace.isTrusted = false;
        return { command: 'node', args: [edit === 'changed script' ? 'other.js' : 'gofsh.js'] };
      };
      assert.equal(await canLaunch(), false);
      checked = true;
      throw new Error('blocked');
    };
    await h.transform();
    assert.ok(checked);
    assert.ok(!h.calls.some(item => item.endsWith('.fsh')));
  });
}

test('returning focus disables an inaccessible executable', async t => {
  const h = host(t);
  h.workspace.isTrusted = true;
  h.refresh();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.states.at(-1)[1], true);
  h.installed = false;
  h.focus();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.states.at(-1)[1], false);
});

test('case aliases on the destination volume share a reservation even on Linux', async t => {
  const h = host(t, 'linux');
  h.workspace.isTrusted = true;
  h.examples.generateExampleFrom.push({ ...mapping, input: 'second.hl7', output: 'example.fsh' });
  h.refresh();
  const output = path.join(h.root, 'input/fsh/Example.fsh');
  const alias = path.join(h.root, 'input/fsh/example.fsh');
  await saveExample(h.root, output, 'original');
  // Give both spellings the same identity on a case-sensitive CI filesystem.
  if (!fs.existsSync(alias)) fs.linkSync(output, alias);
  const old = h.api.beginFhirTransformation(h.input);
  const next = h.api.beginFhirTransformation(path.join(h.root, 'second.hl7'));
  try {
    assert.ok(old && next);
    await h.api.onFhirResult(h.input, h.result.fsPath, old);
    assert.deepEqual(h.calls, ['resolve']);
  } finally {
    h.api.finishFhirTransformation(old);
    h.api.finishFhirTransformation(next);
  }
});

for (const change of ['unrelated', 'command', 'arguments', 'missing']) {
  test('a detection refresh during generation compares the resolved tool (' + change + ')', async t => {
    const h = host(t);
    h.workspace.isTrusted = true;
    const tool = { command: 'node', args: ['gofsh.js'] };
    h.gofsh.resolveGoFsh = async () => ({ ...tool, args: [...tool.args] });
    h.refresh();
    const output = path.join(h.root, 'input/fsh/Example.fsh');
    await saveExample(h.root, output, 'original');
    h.gofsh.generateExample = async () => {
      if (change === 'command') tool.command = 'other';
      if (change === 'arguments') tool.args = ['different.js'];
      if (change === 'missing') h.gofsh.resolveGoFsh = async () => undefined;
      h.examples.generateExampleFrom.push({ ...mapping, input: 'other.hl7', output: 'Other.fsh' });
      h.refresh();
      return 'new';
    };
    h.gofsh.saveExample = saveExample;
    await h.transform();
    assert.equal(fs.readFileSync(output, 'utf8'), change === 'unrelated' ? 'new' : 'original');
  });
}

test('a late GoFSH conversion cannot overwrite a newer generation for the same output', async t => {
  const h = host(t);
  h.workspace.isTrusted = true;
  h.refresh();
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  h.gofsh.generateExample = async (_, json) => {
    if (json === resource) {
      started.resolve();
      await release.promise;
      return 'Instance: Older';
    }
    return 'Instance: Newer';
  };
  h.gofsh.saveExample = saveExample;

  const older = h.transform();
  await started.promise;
  fs.writeFileSync(h.result.fsPath, '{"resourceType":"Patient","id":"newer"}');
  const output = path.join(h.root, 'input/fsh/Example.fsh');
  try {
    await h.api.convertFhirToFshCommand(h.result);
    assert.equal(fs.readFileSync(output, 'utf8'), 'Instance: Newer');
  } finally {
    release.resolve();
    await older;
  }
  assert.equal(fs.readFileSync(output, 'utf8'), 'Instance: Newer');
  assert.equal(h.notices.length, 1);
  assert.match(h.notices[0], /FSH-only mapping/);
});

for (const edit of ['unsaved', 'saved']) {
  test(`automatic GoFSH preserves the mapped example after a source edit (${edit}) during conversion`, async t => {
    const h = host(t);
    h.workspace.isTrusted = true;
    h.refresh();
    const output = path.join(h.root, 'input/fsh/Example.fsh');
    await saveExample(h.root, output, 'Instance: Existing');
    const started = Promise.withResolvers();
    const finish = Promise.withResolvers();
    h.gofsh.generateExample = async () => {
      started.resolve();
      return finish.promise;
    };
    h.gofsh.saveExample = saveExample;

    const pending = h.transform();
    await started.promise;
    if (edit === 'unsaved') h.workspace.textDocuments.push({ uri: h.result, isDirty: true });
    else fs.writeFileSync(h.result.fsPath, '{"resourceType":"Patient","id":"edited"}');
    finish.resolve('Instance: Stale');
    await pending;

    assert.equal(fs.readFileSync(output, 'utf8'), 'Instance: Existing');
    assert.deepEqual(h.notices, []);
  });
}

for (const [edit, change] of Object.entries({
  disabled: examples => { examples.enabled = false; },
  manual: examples => { examples.autoGenerateOnTransform = false; },
  folder: examples => { examples.outputExamplesFolder = 'elsewhere'; },
  input: examples => { examples.generateExampleFrom[0].input = 'different.hl7'; },
  output: examples => { examples.generateExampleFrom[0].output = 'Other.fsh'; },
  title: examples => { examples.generateExampleFrom[0].title = 'New title'; }
})) {
  test('GoFSH rechecks the saved mapping before the watcher fires (' + edit + ')', async t => {
    const h = host(t);
    h.examples.generateExampleFrom = [{ ...mapping }];
    h.workspace.isTrusted = true;
    h.refresh();
    const output = path.join(h.root, 'input/fsh/Example.fsh');
    await saveExample(h.root, output, 'Instance: Existing');
    let attempted = false;
    h.gofsh.saveExample = (...args) => {
      attempted = true;
      change(h.examples);
      return saveExample(...args);
    };
    await h.transform();
    assert.ok(attempted);
    assert.equal(fs.readFileSync(output, 'utf8'), 'Instance: Existing');
    assert.deepEqual(fs.readdirSync(path.dirname(output)), ['Example.fsh']);
    assert.deepEqual(h.notices, []);
  });
}

for (const edit of ['saved', 'created', 'deleted', 'dirty alias']) {
  test('GoFSH preserves a target changed during generation (' + edit + ')', async t => {
    const h = host(t, edit === 'dirty alias' ? 'darwin' : process.platform);
    h.workspace.isTrusted = true;
    h.refresh();
    const output = path.join(h.root, 'input/fsh/Example.fsh');
    fs.mkdirSync(path.dirname(output), { recursive: true });
    if (edit !== 'created') fs.writeFileSync(output, 'Instance: Original');
    h.gofsh.saveExample = saveExample;
    h.gofsh.generateExample = async () => {
      if (edit === 'deleted') fs.unlinkSync(output);
      else if (edit === 'dirty alias') {
        h.workspace.textDocuments.push({ uri: { scheme: 'file', fsPath: path.join(path.dirname(output), 'example.fsh') }, isDirty: true });
      } else fs.writeFileSync(output, 'Instance: User edit');
      return 'Instance: Stale';
    };
    await h.transform();
    if (edit === 'deleted') assert.equal(fs.existsSync(output), false);
    else if (edit === 'dirty alias') {
      const alias = path.join(path.dirname(output), 'example.fsh');
      const shared = fs.existsSync(alias) && fs.statSync(alias).ino === fs.statSync(output).ino;
      assert.equal(fs.readFileSync(output, 'utf8'), shared ? 'Instance: Original' : 'Instance: Stale');
    } else assert.equal(fs.readFileSync(output, 'utf8'), 'Instance: User edit');
  });
}

for (const phase of ['during GoFSH', 'before staging']) {
  test('GoFSH never creates output in an identical replacement project ' + phase, async t => {
    const h = host(t);
    h.workspace.isTrusted = true;
    h.refresh();
    const old = path.join(temp(t), 'original');
    const swap = () => {
      fs.renameSync(h.root, old);
      fs.mkdirSync(h.root);
      fs.writeFileSync(h.result.fsPath, resource);
    };
    h.gofsh.generateExample = async () => {
      if (phase === 'during GoFSH') swap();
      return 'private example';
    };
    h.gofsh.saveExample = (...args) => {
      if (phase === 'before staging') swap();
      return saveExample(...args);
    };
    await h.transform();
    assert.deepEqual(fs.readdirSync(old), ['result.json']);
    assert.deepEqual(fs.readdirSync(h.root), ['result.json']);
    assert.doesNotMatch(h.notices.join(' '), /private example|synthetic/);
  });
}

test('a dirty missing FSH example through a linked project prevents creation', async t => {
  const h = host(t);
  h.workspace.isTrusted = true;
  h.refresh();
  const alias = path.join(temp(t), 'project');
  fs.symlinkSync(h.root, alias, 'junction');
  h.gofsh.saveExample = saveExample;
  h.gofsh.generateExample = async () => {
    h.workspace.textDocuments.push({ uri: { scheme: 'file', fsPath: path.join(alias, 'input/fsh/Example.fsh') }, isDirty: true });
    return 'private example';
  };
  await h.transform();
  assert.deepEqual(fs.readdirSync(h.root), ['result.json']);
});

test('unsaved FSH edits through a linked folder prevent replacement', async t => {
  const h = host(t);
  h.workspace.isTrusted = true;
  h.refresh();
  const output = path.join(h.root, 'input/fsh/Example.fsh');
  await saveExample(h.root, output, 'original');
  const alias = path.join(h.root, 'linked');
  fs.symlinkSync(path.dirname(output), alias, 'junction');
  h.workspace.textDocuments.push({ uri: { scheme: 'file', fsPath: path.join(alias, 'Example.fsh') }, isDirty: true });
  h.gofsh.saveExample = saveExample;
  await h.transform();
  assert.equal(fs.readFileSync(output, 'utf8'), 'original');
});

test('saving the source as staging starts discards the obsolete output', async t => {
  const h = host(t);
  h.workspace.isTrusted = true;
  h.refresh();
  const output = path.join(h.root, 'input/fsh/Example.fsh');
  await saveExample(h.root, output, 'original');
  let staged = false;
  h.gofsh.saveExample = (...args) => {
    staged = true;
    fs.writeFileSync(h.result.fsPath, '{"resourceType":"Patient","id":"updated"}');
    return saveExample(...args);
  };
  await h.transform();
  assert.ok(staged);
  assert.equal(fs.readFileSync(output, 'utf8'), 'original');
  assert.deepEqual(fs.readdirSync(path.dirname(output)), ['Example.fsh']);
});

test('a replaced parent cannot redirect the staged example into another folder', async t => {
  const root = temp(t);
  const outside = temp(t);
  const parent = path.join(root, 'examples');
  fs.mkdirSync(parent);
  const file = path.join(parent, 'Example.fsh');
  let changed = false;
  const swap = () => {
    if (!changed) {
      fs.renameSync(parent, path.join(root, 'moved'));
      fs.symlinkSync(outside, parent, 'junction');
      changed = true;
    }
    return true;
  };
  await assert.rejects(saveExample(root, file, 'private example', null, swap), /Output directory changed/);
  assert.ok(changed);
  assert.deepEqual(fs.readdirSync(outside), []);
  assert.equal(fs.existsSync(path.join(root, 'moved/Example.fsh')), false);
});

test('explains unavailable hard links separately from GoFSH failures', async t => {
  const h = host(t);
  h.workspace.isTrusted = true;
  h.refresh();
  h.gofsh.saveExample = async () => { throw Object.assign(new Error(), { code: 'FLC_LINK_UNAVAILABLE' }); };
  await h.transform();
  assert.match(h.notices[0], /hard links/);
});

for (const shared of [true, false]) {
  test('delayed transformation display respects ' + (shared ? 'newer generation for the same output' : 'independent outputs'), async t => {
    const h = host(t);
    const second = path.join(h.root, 'second.json');
    const target = shared ? mapping.output : 'Second.fsh';
    h.examples.generateExampleFrom.push({ ...mapping, input: 'second.hl7', output: target });
    fs.writeFileSync(second, '{"resourceType":"Patient","id":"newer"}');
    h.workspace.isTrusted = true;
    h.refresh();
    h.gofsh.generateExample = async (_, json) => 'Instance: ' + JSON.parse(json).id;
    h.gofsh.saveExample = saveExample;

    const displaying = Promise.withResolvers();
    const resume = Promise.withResolvers();
    const files = [h.result.fsPath, second];
    let input = h.input;
    const converter = { convert: () => ({ resultFile: files.shift() }) };
    const settings = { getWorkspaceState: key => key === 'flc.activeDataPath' ? input : 'template.liquid',
      getWorkspaceConfiguration: () => false };
    const deps = {
      vscode: { StatusBarAlignment: {}, Uri: { file: f => f }, ViewColumn: {},
        window: { createStatusBarItem: () => ({ show() {}, hide() {} }), showTextDocument() {}, tabGroups: { all: [] } } },
      './convert-fhirtofsh': h.api,
      '../../core/globals': { globals: { settingManager: settings } },
      '../../core/converter/converter-factory': { ConverterEngineFactory: { getInstance: () => ({ createConverter: () => converter }) } },
      '../../extension': {}, '../../i18n/localize': {},
      '../common/diagnostic/used-segments-diagnostic': { clearDiagnostics() {} },
      '../common/file-dialog/file-dialog-interaction': { getUnsavedFiles: () => [], isDirtyFile: () => false },
      '../common/editor/show-differential-view': {},
      '../common/editor/show-result-editor': { async showResultEditor(file) {
        if (file === h.result.fsPath) {
          displaying.resolve();
          await resume.promise;
        }
      } }
    };
    const filename = path.resolve(__dirname, '../client/out/view/user-commands/convert.js');
    const local = createRequire(filename);
    const api = {};
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { exports: api, require: id => deps[id] ?? local(id) });
    const read = name => fs.readFileSync(path.join(h.root, 'input/fsh', name), 'utf8');
    const first = api.convertCommand(false, false);
    await displaying.promise;
    try {
      input = path.join(h.root, 'second.hl7');
      await api.convertCommand(true, true);
      assert.equal(read(target), 'Instance: newer');
    } finally {
      resume.resolve();
      await first;
    }
    assert.equal(read(target), 'Instance: newer');
    if (!shared) assert.equal(read(mapping.output), 'Instance: synthetic');
    assert.deepEqual(h.notices, []);
  });
}
