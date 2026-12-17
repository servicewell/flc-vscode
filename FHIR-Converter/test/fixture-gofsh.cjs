// Synthetic CLI for the packaged host matrix. No registry access or FHIR package downloads.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '--version') {
    console.log('goFSH v2.0.0 (fixture)');
} else {
    assert.deepEqual(args, ['in', '--out', 'out', '--style', 'single-file', '--log-level', 'error']);
    assert.deepEqual(fs.readdirSync('in'), ['resource.json']);
    assert.deepEqual(JSON.parse(fs.readFileSync('in/resource.json', 'utf8')),
        { resourceType: 'Patient', id: 'synthetic', active: false });
    fs.mkdirSync('out/input/fsh', { recursive: true });
    fs.writeFileSync('out/input/fsh/resources.fsh', 'Instance: synthetic\nInstanceOf: Patient\nUsage: #example\n* active = false\n');
}
