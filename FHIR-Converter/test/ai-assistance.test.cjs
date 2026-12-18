const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const directories = require('../client/out/core/project-directory');
const { captureProject } = directories;
const creation = require('../client/out/core/create-directory');
const {
  applyPlan, touchesDestination, assistants, contextPath, makePlan, readBundle, RecoveryError, skillStatus,
} = require('../client/out/core/ai-assistance');

// Fault injection matches the selected path even when writes are bound to an open directory on Linux.
function projectName(file) {
  return file.replace(/^\/proc\/self\/fd\/\d+(?=\/)/, fd => require('node:fs').readlinkSync(fd));
}

const bundled = path.join(__dirname, '../agent-skills');
async function workspace(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'flc-ai-test-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('dirty destinations include files and Skill descendants through a workspace alias', async t => {
  const root = await workspace(t);
  const links = await workspace(t);
  const alias = path.join(links, 'alias');
  await fs.symlink(root, alias, 'junction');
  const skill = path.join(root, 'skill');
  await fs.mkdir(skill);
  const file = path.join(skill, 'SKILL.md');
  await fs.writeFile(file, 'original');
  const editor = path.join(alias, 'skill/SKILL.md');
  assert.ok(touchesDestination(file, editor));
  assert.ok(touchesDestination(skill, editor));
  assert.ok(touchesDestination(skill, path.join(alias, 'skill/new.md')));
  assert.equal(touchesDestination(skill, path.join(alias, 'other.md')), false);
});

test('a linked workspace root accepts documents but rejects linked subdirectories', async t => {
  const root = await workspace(t);
  const links = await workspace(t);
  const alias = path.join(links, 'project');
  await fs.symlink(root, alias, 'junction');
  const write = target => applyPlan(alias, {
    project: captureProject(alias),
    changes: [{ kind: 'document', target, after: Buffer.from('new') }], changelog: []
  });
  await write('AGENTS.md');
  assert.equal(await fs.readFile(path.join(root, 'AGENTS.md'), 'utf8'), 'new');
  const outside = await workspace(t);
  await fs.symlink(outside, path.join(root, 'docs'), 'junction');
  await assert.rejects(write('docs/CLAUDE.md'), /Unsafe output directory/);
  assert.deepEqual(await fs.readdir(outside), []);
});

test('a replaced ancestor stops creation of the next directory', async t => {
  const sync = require('node:fs');
  const root = await workspace(t);
  const outside = await workspace(t);
  const ancestor = path.join(root, 'existing');
  await fs.mkdir(ancestor);
  const target = 'existing/next/AGENTS.md';
  const original = sync.lstatSync;
  let swapped = false;
  t.mock.method(sync, 'lstatSync', (file, options) => {
    const current = original(file, options);
    if (!swapped && !current && path.basename(file) === 'next') {
      swapped = true;
      sync.renameSync(ancestor, path.join(root, 'moved'));
      sync.symlinkSync(outside, ancestor, 'junction');
    }
    return current;
  });
  const changes = [{ kind: 'document', target, after: Buffer.from('new') }];
  await assert.rejects(applyPlan(root, { project: captureProject(root), changes }), /Output directory changed/);
  assert.ok(swapped);
  assert.deepEqual(await fs.readdir(outside), []);
});

test('Linux binds each child creation to its open parent even at the mkdir boundary',
  { skip: process.platform !== 'linux' }, async t => {
    const sync = require('node:fs');
    const root = await workspace(t);
    const outside = await workspace(t);
    const ancestor = path.join(root, 'existing');
    await fs.mkdir(ancestor);
    const mkdir = sync.mkdirSync;
    let swapped = false;
    t.mock.method(sync, 'mkdirSync', (file, ...args) => {
      if (!swapped && path.basename(file) === 'next') {
        swapped = true;
        sync.renameSync(ancestor, path.join(root, 'moved'));
        sync.symlinkSync(outside, ancestor, 'junction');
      }
      return mkdir(file, ...args);
    });
    const changes = [{ kind: 'document', target: 'existing/next/info.md', after: Buffer.from('new') }];
    await assert.rejects(applyPlan(root, { project: captureProject(root), changes }), /Output directory changed/);
    assert.ok(swapped);
    assert.deepEqual(await fs.readdir(outside), []);
    assert.deepEqual(await fs.readdir(path.join(root, 'moved/next')), []);
  });

test('a replaced parent cannot redirect the native create operation', async t => {
  const root = await workspace(t);
  const outside = await workspace(t);
  const parent = path.join(root, 'parent');
  await fs.mkdir(parent);
  const expected = captureProject(parent);
  await fs.rename(parent, path.join(root, 'old'));
  await fs.symlink(outside, parent, 'junction');
  await assert.rejects(creation.createDirectory(path.join(parent, 'child'), expected));
  assert.deepEqual(await fs.readdir(outside), []);
  await fs.unlink(parent);
  await fs.mkdir(parent);
  await assert.rejects(creation.createDirectory(path.join(parent, 'child'), expected));
  assert.deepEqual(await fs.readdir(parent), []);
  await creation.createDirectory(path.join(parent, 'child'), captureProject(parent));
  assert.deepEqual(await fs.readdir(parent), ['child']);
});

test('a missing handle operation never falls back to path-based creation', async t => {
  const root = await workspace(t);
  if (process.platform === 'linux') {
    t.mock.method(require('node:fs'), 'openSync', () => { throw new Error('no descriptor'); });
  } else {
    const search = process.env.PATH;
    t.after(() => { process.env.PATH = search; });
    process.env.PATH = root; // No dotnet executable, including for promisified execFile.
  }
  await assert.rejects(creation.createDirectory(path.join(root, 'missing'), captureProject(root)));
  assert.deepEqual(await fs.readdir(root), []);
});

test('a changed destination parent stops publication and cleanup through a link', async t => {
  const root = await workspace(t);
  const outside = await workspace(t);
  const folder = path.join(root, 'docs');
  await fs.mkdir(folder);
  const changes = [{ kind: 'document', target: 'docs/info.md', after: Buffer.from('new') }];
  let checks = 0;
  await assert.rejects(applyPlan(root, { project: captureProject(root), changes }, () => {
    if (++checks === 2) {
      const sync = require('node:fs');
      sync.renameSync(folder, path.join(root, 'moved'));
      sync.symlinkSync(outside, folder, 'junction');
    }
  }), /Output directory changed/);
  assert.deepEqual(await fs.readdir(outside), []);
  assert.equal(require('node:fs').existsSync(path.join(root, 'moved/info.md')), false);
});

test('snapshot updates reject local edits, roll back on failure and remove retired references', async t => {
  const root = await workspace(t);
  const target = path.join(root, 'agent-skills');
  const lock = path.join(root, 'skills.lock.json');
  const source = path.join(root, 'checkout');
  await fs.cp(bundled, target, { recursive: true });
  await fs.copyFile(path.join(__dirname, '../skills.lock.json'), lock);
  const original = await fs.readFile(lock, 'utf8');
  await fs.cp(bundled, path.join(source, 'skills'), { recursive: true });
  const old = 'flc-liquid/references/engine.md';
  const renamed = 'flc-liquid/references/updated.md';
  await fs.rename(path.join(source, 'skills', old), path.join(source, 'skills', renamed));
  const script = await fs.readFile(path.join(__dirname, '../scripts/skills.js'), 'utf8');
  const commit = 'a'.repeat(40);
  const sync = require('node:fs');
  const blobs = new Map();
  const tree = [];
  for (const name of Object.keys(JSON.parse(original).files)) {
    const file = name === old ? renamed : name;
    const bytes = await fs.readFile(path.join(source, 'skills', file));
    const oid = require('node:crypto').createHash('sha1').update(bytes).digest('hex');
    blobs.set(oid, bytes);
    tree.push('100644 blob ' + oid + '\tskills/' + file + '\0');
  }
  await fs.writeFile(path.join(source, 'skills', renamed), 'filtered by checkout');
  await fs.writeFile(path.join(source, 'skills', 'ignored.md'), 'ignored');
  function run(fail = false) {
    const deps = {
      fs: { ...sync, renameSync(from, to) {
        if (fail && to === lock && path.basename(from) === 'next.json') throw new Error('injected failure');
        sync.renameSync(from, to);
      }},
      child_process: { execFileSync(_, args, options) {
        assert.equal(options.env.GIT_NO_REPLACE_OBJECTS, '1');
        if (args[2] === 'cat-file') return blobs.get(args[4]);
        if (args[2] === 'ls-tree') assert.equal(args[4], commit);
        return Buffer.from({
          'rev-parse': commit, status: '', remote: 'https://github.com/servicewell/flc-mcp.git', 'ls-tree': tree.join('')
        }[args[2]]);
      } }
    };
    require('node:vm').runInNewContext(script, {
      __dirname: path.join(root, 'scripts'), process: { argv: ['node', 'skills.js', source, commit] },
      require: id => deps[id.replace(/^node:/, '')] ?? require(id)
    });
  }
  const file = path.join(target, old);
  const contents = await fs.readFile(file);
  await fs.writeFile(file, 'local');
  assert.throws(() => run(), /Skill drift/);
  assert.equal(await fs.readFile(file, 'utf8'), 'local');
  await fs.writeFile(file, contents);
  assert.throws(() => run(true), /injected failure/);
  assert.deepEqual(await fs.readFile(file), contents);
  assert.equal(await fs.readFile(lock, 'utf8'), original);
  run();
  assert.equal(sync.existsSync(file), false);
  assert.equal(sync.existsSync(path.join(target, 'ignored.md')), false);
  assert.deepEqual(await fs.readFile(path.join(target, renamed)), contents);
  assert.equal(JSON.parse(await fs.readFile(lock, 'utf8')).commit, commit);
});

for (const loss of ['folder', 'trust']) {
  test('installation stops on loss of ' + loss + ' and restores the displaced Skill', async t => {
    const root = await workspace(t);
    const skill = (await readBundle(bundled))[0];
    await applyPlan(root, await makePlan(root, [skill], 'install'));
    const plan = await makePlan(root, [{ ...skill, version: '2.0.0' }], 'update');
    const target = path.join(root, plan.changes[0].target);
    const original = await fs.readFile(path.join(target, 'SKILL.md'));
    const folder = { name: 'selected', uri: { fsPath: root, toString: () => root } };
    const ws = {
      isTrusted: true, workspaceFolders: [{ name: 'first', uri: { fsPath: 'first' } }, folder],
      textDocuments: [], onDidChangeWorkspaceFolders() {}, openTextDocument() {}
    };
    const messages = [];
    const commands = {};
    const vscode = {
      workspace: ws, EventEmitter: class { fire() {} },
      commands: { registerCommand(name, run) { commands[name] = run; } },
      window: {
        createTreeView: () => ({ onDidChangeVisibility() {} }), showQuickPick: items => items[1],
        showTextDocument() {}, showInformationMessage: () => 'Apply Changes',
        showErrorMessage: msg => messages.push(msg)
      }
    };
    const core = { applyPlan, touchesDestination, readBundle: () => [skill], makePlan: () => plan, RecoveryError };
    const source = await fs.readFile(path.join(__dirname, '../client/out/view/ai-assistance.js'), 'utf8');
    const api = {};
    require('node:vm').runInNewContext(source, {
      exports: api, require: id => ({ vscode, '../core/ai-assistance': core })[id] ?? require(id)
    });
    api.registerAiAssistance({ asAbsolutePath: v => v, subscriptions: [] });
    const rename = fs.rename;
    t.mock.method(fs, 'rename', async (from, to) => {
      await rename(from, to);
      if (projectName(from) === target) {
        if (loss === 'trust') ws.isTrusted = false;
        else ws.workspaceFolders.pop();
      }
    });
    await commands['vscode-fhir-liquid-converter.aiAssistance.updateSkills']();
    assert.match(messages.join(' '), /no longer open and trusted/);
    assert.deepEqual(await fs.readFile(path.join(target, 'SKILL.md')), original);
    assert.equal(JSON.parse(await fs.readFile(path.join(target, '.flc-skill.json'))).version, skill.version);
  });
}

test('a later conflict reports originals retained earlier in the plan', async t => {
  const root = await workspace(t);
  const changes = ['CLAUDE.md', 'AGENTS.md'].map(target => ({
    kind: 'document', target, before: Buffer.from('original'), after: Buffer.from('updated')
  }));
  await fs.writeFile(path.join(root, 'CLAUDE.md'), 'original');
  await fs.writeFile(path.join(root, 'AGENTS.md'), 'late edit');
  const error = await applyPlan(root, { project: captureProject(root), changes, changelog: [] }).catch(e => e);
  assert.ok(error instanceof RecoveryError);
  assert.match(error.message, /Changed since preview: AGENTS.md/);
  assert.equal(error.backups.length, 1);
  assert.equal(await fs.readFile(path.join(root, error.backups[0]), 'utf8'), 'original');
  assert.equal(await fs.readFile(path.join(root, 'AGENTS.md'), 'utf8'), 'late edit');
});

test('previews and installs the six complete Skills in all three native locations', async t => {
  const root = await workspace(t);
  const bundle = await readBundle(bundled);
  assert.deepEqual(bundle.map(skill => skill.name), [
    'flc-liquid', 'flc-packaging', 'flc-project-setup', 'flc-structuremap', 'flc-terminology', 'flc-testing',
  ]);
  const existing = Buffer.from('\uFEFF# Custom project rules\r\n\r\nKeep this text.\r\n');
  await fs.writeFile(path.join(root, 'AGENTS.md'), existing);
  const plan = await makePlan(root, bundle, 'install');
  assert.equal(plan.changes.length, 22);
  assert.deepEqual(await fs.readdir(root), ['AGENTS.md']);
  await applyPlan(root, plan);
  for (const assistant of assistants) {
    const installed = await skillStatus(root, assistant.skills, bundle);
    assert.deepEqual(installed.map(skill => [skill.state, skill.version]), bundle.map(skill => ['managed', skill.version]));
    assert.equal(await fs.readFile(path.join(root, assistant.skills, 'flc-liquid/references/engine.md'), 'utf8'),
      await fs.readFile(path.join(bundled, 'flc-liquid/references/engine.md'), 'utf8'));
  }
  const agents = await fs.readFile(path.join(root, 'AGENTS.md'));
  assert.ok(agents.subarray(0, existing.length).equals(existing));
  assert.equal((await makePlan(root, bundle, 'install')).changes.length, 0);
  assert.equal((await makePlan(root, bundle, 'update')).changes.length, 0);
  for (const relative of ['.agents/skills/flc-liquid/SKILL.md', '.agents/skills/flc-liquid/.flc-skill.json', contextPath]) {
    const file = path.join(root, relative);
    await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace(/\r?\n/g, '\r\n'));
  }
  const afterCheckout = await makePlan(root, bundle, 'update');
  assert.deepEqual(afterCheckout, { project: plan.project, changes: [], changelog: [] });
});

test('updates owned files and preserves locally edited, unowned and newer Skills', async t => {
  const root = await workspace(t);
  const skill = (await readBundle(bundled)).find(skill => skill.name === 'flc-liquid');
  const version2 = { ...skill, version: '2.0.0', files: new Map(skill.files) };
  version2.files.set('SKILL.md', Buffer.from(skill.files.get('SKILL.md').toString().replace(skill.version, '2.0.0')));
  version2.files.delete('references/engine.md');
  const [github, claude, codex] = assistants.map(assistant => path.join(root, assistant.skills, skill.name));
  await fs.mkdir(claude, { recursive: true });
  await fs.writeFile(path.join(claude, 'SKILL.md'), 'Custom Claude skill');
  await applyPlan(root, await makePlan(root, [skill], 'install'));
  await fs.writeFile(path.join(codex, 'notes.md'), 'Local guidance');
  const plan = await makePlan(root, [version2], 'update');
  assert.ok(plan.changelog.includes('Remove .github/skills/flc-liquid/references/engine.md'));
  assert.equal(plan.changes.length, 1);
  await applyPlan(root, plan);
  assert.match(await fs.readFile(path.join(github, 'SKILL.md'), 'utf8'), /version: "2\.0\.0"/);
  assert.equal(await fs.readFile(path.join(claude, 'SKILL.md'), 'utf8'), 'Custom Claude skill');
  assert.equal(await fs.readFile(path.join(codex, 'notes.md'), 'utf8'), 'Local guidance');
  assert.equal((await makePlan(root, [skill], 'update')).changes.length, 0);
});

test('refreshes project paths and protects edited project context and linked destinations', async t => {
  const root = await workspace(t);
  const outside = await workspace(t);
  await fs.symlink(outside, path.join(root, '.github'), 'junction');
  await applyPlan(root, await makePlan(root, [], 'context'));
  const file = path.join(root, contextPath);
  assert.match(await fs.readFile(file, 'utf8'), /No conventional FLC project paths/);
  assert.deepEqual(await fs.readdir(outside), []);
  await fs.mkdir(path.join(root, 'input/flc/templates'), { recursive: true });
  await applyPlan(root, await makePlan(root, [], 'context'));
  assert.match(await fs.readFile(file, 'utf8'), /input\/flc\/templates/);
  await fs.appendFile(file, 'Local contribution\n');
  assert.equal((await makePlan(root, [], 'context')).changes.length, 0);
});

test('rejects a Skill edited during approval and keeps the editor’s change', async t => {
  const root = await workspace(t);
  const skill = (await readBundle(bundled))[0];
  await applyPlan(root, await makePlan(root, [skill], 'install'));
  const plan = await makePlan(root, [{ ...skill, version: '2.0.0' }], 'update');
  const file = path.join(root, assistants[0].skills, skill.name, 'SKILL.md');
  await fs.appendFile(file, '\nLocal changes\n');
  await assert.rejects(applyPlan(root, plan), /Changed since preview/);
  assert.match(await fs.readFile(file, 'utf8'), /Local changes/);
});

test('restores an edit saved at the document rename boundary', async t => {
  const root = await workspace(t);
  const target = path.join(root, 'AGENTS.md');
  await fs.writeFile(target, 'Previewed text');
  const plan = await makePlan(root, [], 'install');
  const edit = Buffer.from('Saved during install\r\n');
  const rename = fs.rename;
  let injected = false;
  t.mock.method(fs, 'rename', async (from, to) => {
    // Intercept the first rename touching the document, before the OS performs it.
    if (!injected && (projectName(from) === target || projectName(to) === target)) {
      injected = true;
      await fs.writeFile(target, edit);
    }
    return rename(from, to);
  });
  await assert.rejects(applyPlan(root, plan), /Changed since preview: AGENTS.md/);
  assert.ok(injected);
  assert.deepEqual(await fs.readFile(target), edit);
  assert.ok(!(await fs.readdir(root)).some(name => name.startsWith('.flc-stage-')));
});

test('keeps both documents when an editor recreates the destination during publication', async t => {
  const root = await workspace(t);
  const target = path.join(root, 'AGENTS.md');
  await fs.writeFile(target, 'Original');
  const plan = await makePlan(root, [], 'context');
  const link = fs.link;
  t.mock.method(fs, 'link', async (from, to) => {
    if (projectName(to) === target && path.basename(from) === 'next') {
      await fs.writeFile(target, 'Recreated', { flag: 'wx' });
    }
    return link(from, to);
  });
  await assert.rejects(applyPlan(root, plan), /Changed during update: AGENTS.md.*previous/);
  assert.equal(await fs.readFile(target, 'utf8'), 'Recreated');
  const stage = (await fs.readdir(root)).find(name => name.startsWith('.flc-stage-'));
  assert.equal(await fs.readFile(path.join(root, stage, 'previous'), 'utf8'), 'Original');
});

test('detects an edit made through an open handle while publishing the new document', async t => {
  const root = await workspace(t);
  const target = path.join(root, 'AGENTS.md');
  await fs.writeFile(target, 'Original');
  const plan = await makePlan(root, [], 'install');
  const handle = await fs.open(target, 'a');
  const link = fs.link;
  t.mock.method(fs, 'link', async (from, to) => {
    if (projectName(to) === target && path.basename(from) === 'next') {
      await handle.write(' plus edit');
    }
    return link(from, to);
  });
  try {
    await assert.rejects(applyPlan(root, plan), /Changed during update: AGENTS.md.*previous/);
    const stage = (await fs.readdir(root)).find(name => name.startsWith('.flc-stage-'));
    assert.equal(await fs.readFile(path.join(root, stage, 'previous'), 'utf8'), 'Original plus edit');
  } finally {
    await handle.close();
  }
});

for (const swap of ['root', 'references', 'last link', 'recovery', 'dirty editor']) {
  test('a Skill update detects changes during publication (' + swap + ')', async t => {
    const root = await workspace(t);
    const skill = (await readBundle(bundled)).find(s => s.name === 'flc-liquid');
    await applyPlan(root, await makePlan(root, [skill], 'install'));
    const plan = await makePlan(root, [{ ...skill, version: '2.0.0' }], 'update');
    const target = path.join(root, plan.changes[0].target);
    const original = await fs.readFile(path.join(target, 'SKILL.md'));
    const link = fs.link;
    let changed = false;
    let displaced = false;
    const rename = fs.rename;
    t.mock.method(fs, 'rename', async (from, to) => {
      await rename(from, to);
      if (projectName(from) === target) displaced = true;
    });
    let recovering = false;
    t.mock.method(fs, 'link', async (from, to) => {
      await link(from, to);
      const file = projectName(to);
      const trigger = swap === 'last link' ? 'SKILL.md' : 'references/engine.md';
      if (changed || file !== path.join(target, trigger)) return;
      changed = true;
      if (swap === 'dirty editor') return;
      const folder = swap === 'references' ? path.join(target, 'references') : target;
      await fs.rename(folder, path.join(root, 'moved'));
      await fs.mkdir(folder);
    });
    const error = await applyPlan(root, plan, () => {
      if (swap === 'recovery' && displaced && !recovering) {
        recovering = true;
        throw new Error('injected recovery');
      }
      if (swap === 'dirty editor' && changed) throw new Error('unsaved changes');
    }).catch(e => e);
    assert.ok(changed);
    assert.ok(error instanceof RecoveryError);
    assert.deepEqual(await fs.readFile(path.join(root, error.backups[0], 'SKILL.md')), original);
    if (swap !== 'last link') await assert.rejects(fs.access(path.join(target, 'SKILL.md')), { code: 'ENOENT' });
  });
}

for (const phase of ['publication', 'restoration']) {
  test('preserves a concurrently recreated empty Skill directory during ' + phase, async t => {
    const root = await workspace(t);
    const skill = (await readBundle(bundled))[0];
    await applyPlan(root, await makePlan(root, [skill], 'install'));
    const plan = await makePlan(root, [{ ...skill, version: '2.0.0' }], 'update');
    const target = path.join(root, plan.changes[0].target);
    const original = await fs.readFile(path.join(target, 'SKILL.md'));
    const sync = require('node:fs');
    const mkdir = creation.createDirectory;
    let competing;
    let attempts = 0;
    t.mock.method(creation, 'createDirectory', (folder, ...args) => {
      if (projectName(folder) === target) {
        attempts++;
        if (phase === 'restoration' && attempts === 1) throw new Error('injected publish failure');
        if (!competing) {
          sync.mkdirSync(target);
          competing = sync.lstatSync(target, { bigint: true });
        }
      }
      return mkdir(folder, ...args);
    });
    const error = await applyPlan(root, plan).catch(e => e);
    assert.ok(error instanceof RecoveryError);
    assert.match(error.message, /Changed during update/);
    assert.equal(attempts, 2);
    assert.equal((await fs.lstat(target, { bigint: true })).ino, competing.ino);
    assert.deepEqual(await fs.readdir(target), []);
    assert.deepEqual(await fs.readFile(path.join(root, error.backups[0], 'SKILL.md')), original);
  });
}

test('retains the displaced Skill when an open file changes during directory publication', async t => {
  const root = await workspace(t);
  const skill = (await readBundle(bundled)).find(s => s.name === 'flc-liquid');
  await applyPlan(root, await makePlan(root, [skill], 'install'));
  const plan = await makePlan(root, [{ ...skill, version: '2.0.0' }], 'update');
  const target = path.join(root, plan.changes[0].target);
  const relative = 'references/engine.md';
  const file = path.join(target, relative);
  const original = await fs.readFile(file, 'utf8');
  let handle;
  const rename = fs.rename;
  const sync = require('node:fs');
  const mkdir = creation.createDirectory;
  let previous;
  t.mock.method(fs, 'rename', async (from, to) => {
    await rename(from, to);
    if (projectName(from) === target) previous = projectName(to);
  });
  t.mock.method(creation, 'createDirectory', (folder, ...args) => {
    if (projectName(folder) === target) {
      // Windows prevents a directory rename with an open child. Open the same inode after displacement.
      handle = sync.openSync(path.join(previous, relative), 'a');
      sync.writeSync(handle, ' saved during publish');
    }
    return mkdir(folder, ...args);
  });
  try {
    await assert.rejects(applyPlan(root, plan), e =>
      e.message.includes('Changed during update') && e.message.includes(previous));
    assert.equal(await fs.readFile(file, 'utf8'), original);
    assert.equal(await fs.readFile(path.join(previous, relative), 'utf8'), original + ' saved during publish');
  } finally {
    if (handle !== undefined) sync.closeSync(handle);
  }
});

for (const kind of ['document', 'skill']) {
  test('preserves a late save to the original ' + kind + ' even after cleanup', async t => {
    const root = await workspace(t);
    const skill = (await readBundle(bundled))[0];
    const isSkill = kind === 'skill';
    if (isSkill) await applyPlan(root, await makePlan(root, [skill], 'install'));
    else await fs.writeFile(path.join(root, 'AGENTS.md'), 'Original');
    const plan = await makePlan(root, isSkill ? [{ ...skill, version: '2.0.0' }] : [], 'update');
    const change = plan.changes.find(c => isSkill ? c.kind === 'skill' : c.target === 'AGENTS.md');
    const target = path.join(root, change.target);
    const file = isSkill ? path.join(target, 'SKILL.md') : target;
    const original = await fs.readFile(file, 'utf8');
    let handle;
    const rename = fs.rename;
    t.mock.method(fs, 'rename', async (from, to) => {
      await rename(from, to);
      if (projectName(from) === target) handle = await fs.open(isSkill ? path.join(to, 'SKILL.md') : to, 'a');
    });
    try {
      const backups = await applyPlan(root, { ...plan, changes: [change], changelog: [] });
      await handle.write(' late edit');
      assert.equal(backups.length, 1);
      const backup = path.join(root, backups[0]);
      assert.deepEqual(await fs.readdir(path.dirname(backup)), ['previous']);
      assert.equal(await fs.readFile(isSkill ? path.join(backup, 'SKILL.md') : backup, 'utf8'), original + ' late edit');
      assert.deepEqual(await fs.readFile(file), isSkill ? change.after.get('SKILL.md') : change.after);
    } finally {
      await handle?.close();
    }
  });
}

test('publishes a complete new instruction without overwriting a concurrent save', async t => {
  const root = await workspace(t);
  const target = path.join(root, 'AGENTS.md');
  const plan = await makePlan(root, [], 'install');
  const change = plan.changes.find(c => c.target === 'AGENTS.md');
  const link = fs.link;
  t.mock.method(fs, 'link', async (from, to) => {
    if (projectName(to) === target) {
      assert.deepEqual(await fs.readFile(from), change.after);
      await fs.writeFile(target, 'Concurrent save', { flag: 'wx' });
    }
    return link(from, to);
  });
  await assert.rejects(applyPlan(root, { ...plan, changes: [change] }), { code: 'EEXIST' });
  assert.equal(await fs.readFile(target, 'utf8'), 'Concurrent save');
  assert.deepEqual(await fs.readdir(root), ['AGENTS.md']);
});

for (const kind of ['document', 'skill']) {
  test('a dirty linked editor stops publication after displacement of a ' + kind, async t => {
    const root = await workspace(t);
    const alias = path.join(await workspace(t), 'project');
    await fs.symlink(root, alias, 'junction');
    const skill = (await readBundle(bundled))[0];
    if (kind === 'skill') await applyPlan(root, await makePlan(root, [skill], 'install'));
    else await fs.writeFile(path.join(root, 'AGENTS.md'), 'Original');
    const plan = await makePlan(root, [{ ...skill, version: '2.0.0' }], 'update');
    const change = plan.changes.find(c => kind === 'skill' ? c.kind === kind : c.target === 'AGENTS.md');
    const target = path.join(root, change.target);
    const suffix = kind === 'skill' ? 'SKILL.md' : '';
    const editor = path.join(alias, change.target, suffix);
    const original = await fs.readFile(editor);
    const rename = fs.rename;
    let displaced = false;
    t.mock.method(fs, 'rename', async (from, to) => {
      await rename(from, to);
      if (projectName(from) === target) displaced = true;
    });
    const error = await applyPlan(root, { ...plan, changes: [change] }, () => {
      if (displaced && touchesDestination(target, editor)) throw new Error('dirty linked editor');
    }).catch(e => e);
    assert.ok(displaced);
    assert.ok(error instanceof Error);
    if (kind === 'document') {
      assert.match(error.message, /dirty linked editor/);
      assert.deepEqual(await fs.readFile(target), original);
    } else {
      assert.ok(error instanceof RecoveryError);
      assert.deepEqual(await fs.readFile(path.join(root, error.backups[0], suffix)), original);
      await assert.rejects(fs.access(target), { code: 'ENOENT' });
    }
  });
}

for (const phase of ['preview', 'between changes', 'linked root']) {
  test('a replacement project receives no installation writes during ' + phase, async t => {
    const dir = await workspace(t);
    const root = path.join(dir, 'selected');
    const original = path.join(dir, 'original');
    const replacement = path.join(dir, 'replacement');
    await fs.mkdir(replacement);
    if (phase === 'linked root') {
      await fs.mkdir(original);
      await fs.symlink(original, root, 'junction');
    } else await fs.mkdir(root);
    const plan = await makePlan(root, [], 'context');
    const swap = () => {
      const sync = require('node:fs');
      if (phase === 'linked root') {
        sync.unlinkSync(root);
        sync.symlinkSync(replacement, root, 'junction');
      } else {
        sync.renameSync(root, original);
        sync.renameSync(replacement, root);
      }
    };
    if (phase !== 'between changes') swap();
    await assert.rejects(applyPlan(root, plan, () => {}, () => {
      if (phase === 'between changes' && require('node:fs').existsSync(path.join(root, contextPath))) swap();
    }), /Output directory changed/);
    assert.deepEqual(await fs.readdir(root), []);
    if (phase === 'between changes') await fs.access(path.join(original, contextPath));
  });
}
