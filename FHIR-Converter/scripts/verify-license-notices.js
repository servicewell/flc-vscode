const fs = require('node:fs');
const path = require('node:path');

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
                if (['gofsh', 'fsh-sushi', 'sql.js', 'fhir-package-loader'].includes(pkg.name)) {
                    throw new Error('Unexpected bundled FSH dependency: ' + pkg.name);
                }
                actual.add('[npm] ' + pkg.name + ' ' + pkg.version);
            }
        }
    }
    checkIndex('THIRD-PARTY-NOTICES.txt', '[npm] ', actual);
    const notices = read('THIRD-PARTY-NOTICES.txt');
    const referenced = new Set((notices.match(/^Texts .+$/gm) || []).flatMap(line => line.slice(6).split(', ')));
    const texts = new Set([...notices.matchAll(/^--- (T\d+) ---$/gm)].map(match => match[1]));
    if (!texts.size || referenced.size !== texts.size || [...referenced].some(id => !texts.has(id)) ||
        !notices.includes('Copyright (c) 2012-2016 GitHub, Inc.')) throw new Error('Review bundled license texts and artwork credits');
    console.log('Verified attribution index for ' + actual.size + ' bundled npm packages.');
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
        'Bundled JavaScript terms are in THIRD-PARTY-NOTICES.txt at the extension root.',
        'FLC CLI 1.0.0 runtime terms are in client/engine/THIRD-PARTY-NOTICES.txt.',
        ...[...actual].sort(), ''
    ].join('\n'));
}
