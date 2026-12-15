const fs = require('node:fs');
const path = require('node:path');

const project = path.resolve(__dirname, '..');
const notices = new Set(
    fs.readFileSync(path.join(project, 'THIRD-PARTY-NOTICES.txt'), 'utf8').split(/\r?\n/),
);
const required = new Set();
const supplement = ['FLC for VS Code 1.5.0', 'Engine: Servicewell.Fhir.Liquid.Converter.Tool 1.0.0-rc.1',
    'Use the accompanying historical notices for unchanged components. The file-only tool excludes SQL, Azure and ORAS.'];
const covered = new Set(notices);

for (const lockPath of ['package-lock.json', 'client/package-lock.json', 'server/package-lock.json']) {
    const lock = JSON.parse(fs.readFileSync(path.join(project, lockPath), 'utf8'));
    for (const [location, entry] of Object.entries(lock.packages)) {
        if (location && !entry.dev && entry.version) {
            const name = location.split('node_modules/').at(-1);
            const key = '[npm] ' + name + ' ' + entry.version;
            required.add(key);
            if (!covered.has(key)) {
                const dir = path.join(project, path.dirname(lockPath), location);
                const files = fs.readdirSync(dir).filter(f => /^(license|notice)(\..*)?$/i.test(f));
                if (!files.length) throw new Error('Review missing license for ' + key);
                supplement.push('', key, entry.license, entry.resolved);
                for (const file of files) supplement.push(fs.readFileSync(path.join(dir, file), 'utf8').trim());
                covered.add(key);
            }
        }
    }
}

const engine = path.join(project, 'client/engine');
const depsPath = path.join(engine, 'Microsoft.Health.Fhir.Liquid.Converter.Tool.deps.json');
const deps = JSON.parse(fs.readFileSync(depsPath, 'utf8'));
for (const [id, entry] of Object.entries(deps.targets[deps.runtimeTarget.name])) {
    if (deps.libraries[id].type !== 'package') {
        continue;
    }
    const assets = ['runtime', 'native', 'resources', 'runtimeTargets']
        .flatMap(group => Object.keys(entry[group] || {}));
    const shipsAsset = assets.some(asset => {
        const parts = asset.split('/');
        const basename = parts.at(-1);
        return basename !== '_._' && [
            path.join(engine, asset),
            path.join(engine, ...parts.slice(-2)),
            path.join(engine, basename),
        ].some(candidate => fs.existsSync(candidate));
    });
    if (shipsAsset) {
        const [name, version] = id.split('/');
        required.add('[NuGet] ' + name + ' ' + version);
    }
}

const missing = [...required].filter(line => !covered.has(line));
if (missing.length) {
    throw new Error('Update THIRD-PARTY-NOTICES.txt before packaging:\n' + missing.join('\n'));
}
fs.mkdirSync(path.join(project, 'client/out'), { recursive: true });
fs.writeFileSync(path.join(project, 'client/out/runtime-notices.txt'), supplement.join('\n') + '\n');
console.log('Third-party notices cover all locked npm packages and the redistributed engine assets.');
