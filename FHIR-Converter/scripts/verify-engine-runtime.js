// Reject stale assets even if the package scripts are invoked independently.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../client/engine');
const tool = 'Microsoft.Health.Fhir.Liquid.Converter.Tool';
const read = suffix => JSON.parse(fs.readFileSync(path.join(root, tool + suffix), 'utf8'));
const runtime = read('.runtimeconfig.json').runtimeOptions;
const versions = /^10\.0\.(\d+)$/.exec(runtime.framework?.version);
const packages = Object.keys(read('.deps.json').libraries);
if (!packages.includes(tool + '/1.0.0-rc.1') || !packages.includes('Servicewell.Fhir.Liquid.Converter/1.0.0-rc.1') ||
    runtime.tfm !== 'net10.0' || !versions || Number(versions[1]) < 16 ||
    packages.some(id => /^(System\.Text\.(Json|RegularExpressions)|Microsoft\.Data\.Sql.*|Azure\..*)\//i.test(id)) ||
    fs.readdirSync(root).some(name => /^System\.Text\.(Json|RegularExpressions)\.dll$/i.test(name))) {
    throw new Error('Packaging blocked. Use the reviewed .NET 10 verification build in BUILDING.md.');
}
