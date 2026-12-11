import fs from 'node:fs';
import path from 'node:path';

// Copy only runtime static assets into ./pack.
// Bundled datasets (config.json, ai-redteam-config.json) are already inlined by esbuild.
const templateDir = path.resolve('template'),
	packDir = path.resolve('pack'),
	RUNTIME_ASSETS = [
		'manifest.json',
		'options.html',
		'magnet.png',
		'magnet-16.png'
	];

fs.rmSync(packDir, { recursive: true, force: true });
fs.mkdirSync(packDir, { recursive: true });

for (const asset of RUNTIME_ASSETS) {
	fs.copyFileSync(path.join(templateDir, asset), path.join(packDir, asset));
}
