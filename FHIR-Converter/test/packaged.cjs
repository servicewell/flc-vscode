const vscode = require('vscode');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
exports.run = async () => {
    const ext = vscode.extensions.getExtension('servicewell.vscode-fhir-liquid-converter');
    assert.ok(ext, 'Marketplace identity must be discoverable');
    assert.ok(Number(process.versions.node.split('.')[0]) >= 22, 'The bundled tar requires a Node 22+ extension host');
    console.log('Extension host Node', process.versions.node);
    await ext.activate();
    assert.equal(ext.isActive, true);
    const root = vscode.workspace.workspaceFolders[0].uri.fsPath;
    const run = (name, file) => vscode.commands.executeCommand('vscode-fhir-liquid-converter.' + name,
        file && vscode.Uri.file(path.join(root, file)));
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
    const result = await vscode.workspace.openTextDocument(path.join(out, files[0]));
    await vscode.window.showTextDocument(result);
    await run('convertFhirToFsh');
    const fsh = vscode.workspace.textDocuments.find(doc => doc.isUntitled && doc.getText().includes('InstanceOf: Patient'));
    assert.ok(fsh, 'The bundled GoFSH command must produce a Patient instance');
    console.log('PASS bundled FHIR to FSH');
};
