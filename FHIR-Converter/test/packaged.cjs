const vscode = require('vscode');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
exports.run = async () => {
    const ext = vscode.extensions.getExtension('servicewell.vscode-fhir-liquid-converter');
    assert.ok(ext, 'Marketplace identity must be discoverable');
    assert.ok(Number(process.versions.node.split('.')[0]) >= 22, 'Expected a Node 22+ extension host');
    console.log('Extension host Node', process.versions.node);
    assert.equal(vscode.extensions.getExtension('FHIR-Shorthand.vscode-fsh'), undefined);
    assert.ok(!ext.packageJSON.extensionDependencies && !ext.packageJSON.extensionPack);
    assert.equal(ext.packageJSON.displayName, 'FLC for VS Code');
    const { commands, configuration } = ext.packageJSON.contributes;
    // Keep 1.4.x keybindings and workspace settings usable after a VSIX upgrade.
    for (const name of ['convert', 'convertWithProfileValidation', 'convertWithoutSyntaxValidation', 'batchConvert',
        'convertFhirToFsh', 'convertToFsh', 'selectTemplate', 'selectData', 'createConverterWorkspace']) {
        assert.ok(commands.some(c => c.command === 'vscode-fhir-liquid-converter.' + name), name);
    }
    for (const name of ['enableDiffView', 'enableUnusedSegmentsDiagnostic', 'templateFolder', 'resultFolder',
        'engineFolderPath', 'fhirCacheFolder']) {
        assert.ok(configuration.properties['vscode-fhir-liquid-converter.' + name], name);
    }
    const readme = fs.readFileSync(path.join(ext.extensionPath, 'readme.md'), 'utf8');
    for (const text of ['## Getting Started', '## Optional Companion Tools', 'FHIR-Shorthand.vscode-fsh',
        'FLC MCP', 'Agent Skills', 'GoFSH security note', 'fhir-package-loader']) assert.ok(readme.includes(text), text);
    const root = vscode.workspace.workspaceFolders[0].uri.fsPath;
    const run = (name, file) => vscode.commands.executeCommand('vscode-fhir-liquid-converter.' + name,
        file && vscode.Uri.file(path.join(root, file)));
    if (process.env.FLC_TEST_JSON_ONLY === 'yes') {
        // Do not call activate() or any FLC command until JSON itself has activated FLC.
        const before = vscode.Uri.file(path.join(root, 'before.json'));
        const result = vscode.Uri.file(path.join(root, 'result.json'));
        await vscode.commands.executeCommand('vscode.diff', before, result, 'Synthetic result');
        const deadline = Date.now() + 15000;
        while (!ext.isActive && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(ext.isActive, 'Opening a saved JSON diff must activate FLC without Liquid or flc-config.yaml');
        await run('convertToFsh', 'result.json');
        const doc = vscode.window.activeTextEditor.document;
        assert.ok(doc.isUntitled);
        assert.match(doc.getText(), /InstanceOf: Patient/);
        assert.ok(!fs.existsSync(path.join(root, 'flc-config.yaml')));
        console.log('PASS JSON diff activated FLC and standalone GoFSH without project configuration');
        return;
    }
    await ext.activate();
    assert.equal(ext.isActive, true);
    const standalone = fs.existsSync(path.join(root, 'patient.liquid'));
    if (standalone) {
        const configured = vscode.workspace.getConfiguration('vscode-fhir-liquid-converter').get('templateFolder');
        assert.equal(path.relative(root, configured), '');
        assert.ok(!fs.existsSync(path.join(root, 'input')));
    }
    await run('selectTemplate', standalone ? 'patient.liquid' : 'input/flc/templates/patient.liquid');
    await run('selectData', 'sample.json');
    await run('convert');
    const out = path.join(root, 'flc-generated');
    const files = fs.readdirSync(out).filter(f => f.endsWith('.json'));
    assert.equal(files.length, 1, 'Expected one new conversion result');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, files[0]), 'utf8')),
        { resourceType: 'Patient', id: 'synthetic', active: false });
    console.log('PASS packaged activation and synthetic conversion', standalone ? 'standalone' : 'IG');
    const example = path.join(root, 'input/fsh/examples/Example & Patient.fsh');
    const withCli = process.env.FLC_EXPECT_EXAMPLE === 'yes';
    if (withCli) {
        const text = fs.readFileSync(example, 'utf8');
        assert.match(text, /InstanceOf: Patient/);
        assert.match(text, /Title: "Patient example"\r?\nDescription: "Synthetic patient"\r?\nUsage: #example/);
        fs.unlinkSync(example);
        await run('convertFhirToFsh', path.relative(root, path.join(out, files[0])));
        assert.equal(fs.readFileSync(example, 'utf8'), text);
        const config = fs.readFileSync(path.join(root, 'flc-config.yaml'), 'utf8');
        await run('convertToFsh', path.relative(root, path.join(out, files[0])));
        const preview = vscode.window.activeTextEditor.document;
        assert.ok(preview.isUntitled);
        assert.match(preview.getText(), /InstanceOf: Patient/);
        assert.equal(fs.readFileSync(path.join(root, 'flc-config.yaml'), 'utf8'), config);
        console.log('PASS automatic and explicit mapped IG generation via external CLI');
    } else {
        assert.equal(fs.existsSync(example), false);
        assert.ok(!fs.existsSync(vscode.workspace.getConfiguration('vscode-fhir-liquid-converter').get('gofshPath')));
        console.log('PASS core FLC without FSH Language Support or GoFSH');
    }
};
