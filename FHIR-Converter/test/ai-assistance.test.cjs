const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const {
  applyPlan, assistants, contextPath, makePlan, readBundle, RecoveryError, skillStatus,
} = require('../client/out/core/ai-assistance');

const bundled = path.join(__dirname, '../agent-skills');
async function workspace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'flc-ai-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('a later conflict reports originals retained earlier in the plan', async t => {
  const root = await workspace(t);
  const changes = ['CLAUDE.md', 'AGENTS.md'].map(target => ({
    kind: 'document', target, before: Buffer.from('original'), after: Buffer.from('updated')
  }));
  await fs.writeFile(path.join(root, 'CLAUDE.md'), 'original');
  await fs.writeFile(path.join(root, 'AGENTS.md'), 'late edit');
  const error = await applyPlan(root, { changes, changelog: [] }).catch(e => e);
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
  assert.deepEqual(afterCheckout, { changes: [], changelog: [] });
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
    if (!injected && (from === target || to === target)) {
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
    if (to === target && path.basename(from) === 'next') {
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
    if (to === target && path.basename(from) === 'next') {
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

for (const phase of ['publication', 'restoration']) {
  test('preserves a concurrently recreated empty Skill directory during ' + phase, async t => {
    const root = await workspace(t);
    const skill = (await readBundle(bundled))[0];
    await applyPlan(root, await makePlan(root, [skill], 'install'));
    const plan = await makePlan(root, [{ ...skill, version: '2.0.0' }], 'update');
    const target = path.join(root, plan.changes[0].target);
    const original = await fs.readFile(path.join(target, 'SKILL.md'));
    const mkdir = fs.mkdir;
    let competing;
    let attempts = 0;
    t.mock.method(fs, 'mkdir', async (folder, options) => {
      if (folder === target) {
        attempts++;
        if (phase === 'restoration' && attempts === 1) throw new Error('injected publish failure');
        if (!competing) {
          await mkdir(target);
          competing = await fs.lstat(target, { bigint: true });
        }
      }
      return mkdir(folder, options);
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
  const mkdir = fs.mkdir;
  let previous;
  t.mock.method(fs, 'rename', async (from, to) => {
    await rename(from, to);
    if (from === target) previous = to;
  });
  t.mock.method(fs, 'mkdir', async (folder, options) => {
    if (folder === target) {
      // Windows prevents a directory rename with an open child. Open the same inode after displacement.
      handle = await fs.open(path.join(previous, relative), 'a');
      await handle.write(' saved during publish');
    }
    return mkdir(folder, options);
  });
  try {
    await assert.rejects(applyPlan(root, plan), e =>
      e.message.includes('Changed during update') && e.message.includes(previous));
    assert.equal(await fs.readFile(file, 'utf8'), original);
    assert.equal(await fs.readFile(path.join(previous, relative), 'utf8'), original + ' saved during publish');
  } finally {
    await handle?.close();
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
      if (from === target) handle = await fs.open(isSkill ? path.join(to, 'SKILL.md') : to, 'a');
    });
    try {
      const backups = await applyPlan(root, { changes: [change], changelog: [] });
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
    if (to === target) {
      assert.deepEqual(await fs.readFile(from), change.after);
      await fs.writeFile(target, 'Concurrent save', { flag: 'wx' });
    }
    return link(from, to);
  });
  await assert.rejects(applyPlan(root, { changes: [change] }), { code: 'EEXIST' });
  assert.equal(await fs.readFile(target, 'utf8'), 'Concurrent save');
  assert.deepEqual(await fs.readdir(root), ['AGENTS.md']);
});
