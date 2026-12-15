const { runTests } = require('@vscode/test-electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// Keep macOS profile and IPC paths short and canonical. Retain special characters in the workspace.
const temp = process.platform === 'darwin' ? (process.env.RUNNER_TEMP || '/tmp') : os.tmpdir();
const dir = fs.realpathSync(fs.mkdtempSync(path.join(temp, 'flc-')));
const workspace = path.join(dir, 'Synthetic & test');
const standalone = process.argv.includes('--standalone');
const templates = standalone ? workspace : path.join(workspace, 'input/flc/templates');
const project = standalone ? path.join(dir, 'standalone.code-workspace') : workspace;
fs.mkdirSync(templates, { recursive: true });
if (standalone) {
    fs.writeFileSync(project, JSON.stringify({
        folders: [{ path: templates }],
        settings: { 'vscode-fhir-liquid-converter.templateFolder': templates },
    }));
}
fs.writeFileSync(path.join(templates, 'metadata.json'), '{"type":"json"}');
fs.writeFileSync(path.join(templates, 'patient.liquid'), '{"resourceType":"Patient","id":"{{ msg.key }}","active":false}');
fs.writeFileSync(path.join(workspace, 'sample.json'), '{"key":"synthetic"}');
const host = process.env.FLC_TEST_VSCODE;
runTests({
    ...(host ? { vscodeExecutablePath: host } : { version: '1.106.3' }),
    // The disposable macOS runner supplies a fresh home. Preserve its native host environment.
    extensionTestsEnv: process.platform === 'darwin' && process.env.GITHUB_ACTIONS === 'true'
        ? {} : { HOME: dir, USERPROFILE: dir },
    extensionDevelopmentPath: path.resolve(process.argv[2]),
    extensionTestsPath: require.resolve('./packaged.cjs'),
    launchArgs: [project, '--disable-extensions', '--disable-user-env-probe', '--disable-telemetry',
        '--user-data-dir=' + path.join(dir, 'profile'), '--extensions-dir=' + path.join(dir, 'extensions')],
}).catch(error => { console.error(error); process.exitCode = 1; });
