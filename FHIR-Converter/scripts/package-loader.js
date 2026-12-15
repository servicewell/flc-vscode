const path = require('node:path');

// fhir-package-loader 2.3 passes tar.x() as the destination of stream.pipeline.
// tar 8 consumes an async iterable. Only adapt that caller and temp's old callback API.
module.exports = {
    name: 'package-loader-compatibility',
    setup(build) {
        build.onResolve({ filter: /^(tar|rimraf)$/ }, args => {
            const file = args.importer.split(path.sep).join('/');
            if ((args.path === 'tar' && file.endsWith('/fhir-package-loader/dist/cache/DiskBasedPackageCache.js')) ||
                (args.path === 'rimraf' && file.endsWith('/temp/lib/temp.js'))) {
                return { path: args.path, namespace: 'package-compat' };
            }
        });
        build.onLoad({ filter: /.*/, namespace: 'package-compat' }, args => ({
            resolveDir: path.resolve(__dirname, '../client'),
            contents: args.path === 'tar'
                ? "const tar = require('tar'); exports.x = options => async input => tar.x({ ...options, input });"
                : `const { rimraf, sync } = require('rimraf');
                   module.exports = (file, options, done) => rimraf(file, { maxRetries: options.maxBusyTries }).then(() => done(null), done);
                   module.exports.sync = (file, options) => sync(file, { maxRetries: options.maxBusyTries });`,
        }));
    },
};
