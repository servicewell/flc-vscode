const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const project = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(project, file), 'utf8');

function checkIndex(file, label, actual) {
    const lines = read(file).split(/\r?\n/);
    const listed = new Set(lines.filter(line => line.startsWith(label)));
    const difference = [...actual].filter(line => !listed.has(line))
        .concat([...listed].filter(line => !actual.has(line)));
    if (!actual.size || difference.length) throw new Error('Review ' + file + '\n' + difference.join('\n'));
}

// esbuild reports code retained after tree shaking. Host-provided modules have no bundled bytes.
module.exports = function checkBundles(...metafiles) {
    const actual = new Set();
    for (const meta of metafiles) {
        for (const [file, output] of Object.entries(meta.outputs)) {
            if (!file.endsWith('.js')) continue;
            for (const [input, data] of Object.entries(output.inputs)) {
                if (!data.bytesInOutput || !input.includes('node_modules/')) continue;
                const dir = input.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)[0];
                const pkg = JSON.parse(read(dir + '/package.json'));
                actual.add('[npm] ' + pkg.name + ' ' + pkg.version);
            }
        }
    }
    checkIndex('THIRD-PARTY-NOTICES.txt', '[npm] ', actual);
    const wasm = fs.readFileSync(path.join(project, 'client/out/sql-wasm.wasm'));
    const digest = crypto.createHash('sha256').update(wasm).digest('hex');
    if (!read('THIRD-PARTY-NOTICES.txt').includes('SHA-256 ' + digest)) throw new Error('Review SQL.js WASM notices');
    console.log('Verified attribution index for ' + actual.size + ' bundled npm packages and SQL.js WASM.');
};

if (require.main === module) {
    const engine = path.join(project, 'client/engine');
    const deps = JSON.parse(read('client/engine/Microsoft.Health.Fhir.Liquid.Converter.Tool.deps.json'));
    const actual = new Set();
    for (const [id, entry] of Object.entries(deps.targets[deps.runtimeTarget.name])) {
        if (deps.libraries[id].type !== 'package') continue;
        const assets = ['runtime', 'native', 'resources', 'runtimeTargets'].flatMap(group => Object.keys(entry[group] || {}));
        if (assets.some(asset => {
            const parts = asset.split('/');
            return parts.at(-1) !== '_._' && [asset, parts.slice(-2).join('/'), parts.at(-1)]
                .some(name => fs.existsSync(path.join(engine, name)));
        })) actual.add('[NuGet] ' + id.replace('/', ' '));
    }
    checkIndex('client/engine/THIRD-PARTY-NOTICES.txt', '[NuGet] ', actual);
    fs.mkdirSync(path.join(project, 'client/out'), { recursive: true });
    fs.writeFileSync(path.join(project, 'client/out/runtime-notices.txt'), [
        'FLC for VS Code 1.5.0',
        'Bundled JavaScript and SQL.js WASM terms are in THIRD-PARTY-NOTICES.txt at the extension root.',
        'FLC CLI 1.0.0 runtime terms are in client/engine/THIRD-PARTY-NOTICES.txt.',
        ...[...actual].sort(), ''
    ].join('\n'));
}
