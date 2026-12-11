const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const {
  applyPlan, assistants, contextPath, makePlan, readBundle, skillStatus,
} = require('../client/out/core/ai-assistance');

const bundled = path.join(__dirname, '../agent-skills');
async function workspace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'flc-ai-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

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
  version2.files.set('SKILL.md', Buffer.from(skill.files.get('SKILL.md').toString().replace('1.0.0', '2.0.0')));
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
