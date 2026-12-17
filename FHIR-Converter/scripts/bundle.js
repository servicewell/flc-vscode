const esbuild = require('esbuild');

const shared = {
	bundle: true,
	metafile: true,
	platform: 'node',
	format: 'cjs',
	target: 'node20',
	external: ['vscode'], // VS Code provides this at runtime
	sourcemap: true,
	logLevel: 'info',
};

async function build() {
	const client = await esbuild.build({
		...shared,
		entryPoints: ['client/src/extension.ts'],
		// The package's UMD entry hides require() calls from esbuild. Bundle its ESM entry.
		alias: { 'jsonc-parser': './client/node_modules/jsonc-parser/lib/esm/main.js' },
		outfile: 'client/out/extension.bundle.js',
	});

	const server = await esbuild.build({
		...shared,
		entryPoints: ['server/src/server.ts'],
		outfile: 'server/out/server.bundle.js',
	});

	require('./verify-license-notices')(client.metafile, server.metafile);
}

build().catch((err) => {
	console.error(err);
	process.exit(1);
});
