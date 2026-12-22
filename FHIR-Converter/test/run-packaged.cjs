const { runTests } = require('@vscode/test-electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// Keep macOS profile and IPC paths short and canonical. Retain special characters in the workspace.
const temp = process.platform === 'darwin' ? (process.env.RUNNER_TEMP || '/tmp') : os.tmpdir();
const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(temp, 'flc-')));
const workspace = path.join(dir, 'Synthetic & test');
const standalone = process.argv.includes('--standalone');
const jsonOnly = process.argv.includes('--json-only');
const templates = standalone ? workspace : path.join(workspace, 'input/flc/templates');
const project = standalone ? path.join(dir, 'standalone.code-workspace') : workspace;
fs.mkdirSync(templates, { recursive: true });
if (standalone) {
    fs.writeFileSync(project, JSON.stringify({
        folders: [{ path: templates }],
        settings: { 'vscode-fhir-liquid-converter.templateFolder': templates },
    }));
}
if (jsonOnly) {
    fs.writeFileSync(path.join(workspace, 'before.json'), '{"resourceType":"Patient","id":"synthetic","active":true}');
    fs.writeFileSync(path.join(workspace, 'result.json'), '{"resourceType":"Patient","id":"synthetic","active":false}');
} else {
    fs.writeFileSync(path.join(templates, 'metadata.json'), '{"type":"json"}');
    fs.writeFileSync(path.join(templates, 'patient.liquid'), '{"resourceType":"Patient","id":"{{ msg.key }}","active":false}');
    fs.writeFileSync(path.join(workspace, 'sample.json'), '{"key":"synthetic"}');
}
const cli = jsonOnly || process.argv.includes('--gofsh');
const profile = path.join(dir, 'profile');
// Exercise an enabled mapping even when the optional tooling is absent.
if (!standalone && !jsonOnly) {
    fs.writeFileSync(path.join(workspace, 'flc-config.yaml'), JSON.stringify({
        includeInIG: { examples: {
            enabled: true, autoGenerateOnTransform: true, outputExamplesFolder: 'input/fsh/examples',
            generateExampleFrom: [{ input: 'sample.json', output: 'Example & Patient.fsh',
                title: 'Patient example', description: 'Synthetic patient' }]
        } }
    }));
}
if (cli && process.env.FLC_TEST_R4_PACKAGE) {
    // Preseed only the public R4 definitions in the disposable host home.
    fs.cpSync(process.env.FLC_TEST_R4_PACKAGE, path.join(dir, '.fhir/packages/hl7.fhir.r4.core#4.0.1'), { recursive: true });
}
const gofsh = cli ? process.env.FLC_TEST_GOFSH : path.join(dir, 'absent-gofsh');
if (!gofsh || (cli && !fs.existsSync(gofsh))) throw new Error('Set FLC_TEST_GOFSH to a test CLI');
fs.mkdirSync(path.join(profile, 'User'), { recursive: true });
fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({
    'vscode-fhir-liquid-converter.gofshPath': gofsh
}));
const host = process.env.FLC_TEST_VSCODE;
runTests({
    ...(host ? { vscodeExecutablePath: host } : { version: '1.106.3' }),
    // The disposable macOS runner supplies a fresh home. Preserve its native host environment.
    extensionTestsEnv: {
        ...(process.platform === 'darwin' && process.env.GITHUB_ACTIONS === 'true' ? {} : { HOME: dir, USERPROFILE: dir }),
        FLC_EXPECT_EXAMPLE: cli ? 'yes' : 'no',
        FLC_TEST_JSON_ONLY: jsonOnly ? 'yes' : 'no'
    },
    extensionDevelopmentPath: path.resolve(process.argv[2]),
    extensionTestsPath: require.resolve('./packaged.cjs'),
    launchArgs: [project, '--disable-extensions', '--disable-user-env-probe', '--disable-telemetry',
        '--user-data-dir=' + profile, '--extensions-dir=' + path.join(dir, 'extensions')],
}).catch(error => { console.error(error); process.exitCode = 1; });
