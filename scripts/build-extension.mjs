import path from 'node:path';
import { build } from 'esbuild';

const outDir = path.resolve('pack'),
	common = {
		bundle: true,
		minify: true,
		outdir: outDir,
		platform: 'browser',
		target: 'es2020'
	};

// Service worker runs as an ES module (manifest.json background.type = "module").
await build({
	...common,
	entryPoints: [path.resolve('src/main/extension.js')],
	format: 'esm'
});

// Content scripts and options run as classic scripts; bundling as IIFE keeps
// each script isolated so re-injection never collides on global var names.
await build({
	...common,
	entryPoints: [
		path.resolve('src/main/inject-value.js'),
		path.resolve('src/main/paste.js'),
		path.resolve('src/main/smart-edge-cases.js'),
		path.resolve('src/main/options.js')
	],
	format: 'iife'
});
