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
		outfile: 'client/out/extension.js',
	});

	const server = await esbuild.build({
		...shared,
		entryPoints: ['server/src/server.ts'],
		outfile: 'server/out/server.js',
	});

	require('./verify-license-notices')(client.metafile, server.metafile);
}

build().catch((err) => {
	console.error(err);
	process.exit(1);
});
