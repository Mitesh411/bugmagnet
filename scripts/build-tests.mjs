import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const testDir = path.resolve('test'),
	outDir = path.resolve('testem/compiled'),
	specFiles = fs.readdirSync(testDir)
		.filter(file => file.endsWith('-spec.js'))
		.sort();

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

await build({
	entryPoints: specFiles.map(file => path.join(testDir, file)),
	bundle: true,
	outdir: outDir,
	platform: 'browser',
	format: 'esm',
	target: 'es2020',
	sourcemap: true
});

const loaderContent = specFiles.map(file => `import './${file}';`).join('\n') + '\n';
fs.writeFileSync(path.join(outDir, 'index.js'), loaderContent, 'utf8');
