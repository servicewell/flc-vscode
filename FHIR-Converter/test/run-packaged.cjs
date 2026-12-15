const { runTests } = require('@vscode/test-electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flc packaged '));
const workspace = path.join(dir, 'Synthetic & test');
const templates = path.join(workspace, 'input/flc/templates');
fs.mkdirSync(templates, { recursive: true });
fs.writeFileSync(path.join(templates, 'metadata.json'), '{"type":"json"}');
fs.writeFileSync(path.join(templates, 'patient.liquid'), '{"resourceType":"Patient","id":"{{ msg.key }}","active":false}');
fs.writeFileSync(path.join(workspace, 'sample.json'), '{"key":"synthetic"}');
const host = process.env.FLC_TEST_VSCODE;
runTests({
    ...(host ? { vscodeExecutablePath: host } : { version: '1.106.3' }),
    extensionTestsEnv: { HOME: dir, USERPROFILE: dir },
    extensionDevelopmentPath: path.resolve(process.argv[2]),
    extensionTestsPath: require.resolve('./packaged.cjs'),
    launchArgs: [workspace, '--disable-extensions', '--disable-gpu', '--disable-telemetry',
        '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust',
        '--user-data-dir', path.join(dir, 'profile'), '--extensions-dir', path.join(dir, 'extensions')],
}).catch(error => { console.error(error); process.exitCode = 1; });
