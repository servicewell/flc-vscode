const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');
const { Readable } = require('node:stream');
const tar = require('../client/node_modules/tar');

test('bundled package loader extracts a synthetic compressed package from a stream', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flc-loader-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, 'package'));
  await fs.writeFile(path.join(dir, 'package/package.json'), '{"name":"example.synthetic"}');
  const archive = path.join(dir, 'example.tgz');
  await tar.create({ cwd: dir, file: archive, gzip: true }, ['package']);
  const outfile = path.join(dir, 'cache.cjs');
  await esbuild.build({
    platform: 'node', bundle: true, outfile, plugins: [require('../scripts/package-loader')],
    entryPoints: [require.resolve('../client/node_modules/fhir-package-loader/dist/cache/DiskBasedPackageCache.js')],
  });
  const { DiskBasedPackageCache } = require(outfile);
  const cache = new DiskBasedPackageCache(path.join(dir, 'cache'));
  const root = await cache.cachePackageTarball('example.synthetic', '1.0.0', Readable.from([await fs.readFile(archive)]));
  const result = JSON.parse(await fs.readFile(path.join(root, 'package/package.json'), 'utf8'));
  assert.equal(result.name, 'example.synthetic');
});
