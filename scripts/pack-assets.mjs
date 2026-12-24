import fs from 'node:fs';
import path from 'node:path';

// Copy only runtime static assets into ./pack and inject the single-source
// version from package.json into pack/manifest.json.
// Bundled datasets (config.json, ai-redteam-config.json) are already inlined by esbuild.
const templateDir = path.resolve('template'),
	packDir = path.resolve('pack'),
	pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')),
	STATIC_ASSETS = [
		'options.html',
		'magnet.png',
		'magnet-16.png'
	];

fs.rmSync(packDir, { recursive: true, force: true });
fs.mkdirSync(packDir, { recursive: true });

const manifest = JSON.parse(fs.readFileSync(path.join(templateDir, 'manifest.json'), 'utf8')),
	background = manifest.background || {},
	gecko = manifest.browser_specific_settings && manifest.browser_specific_settings.gecko;
// One manifest serves both browsers: Chrome runs background.service_worker and
// Firefox runs background.scripts, so both must name the same bundle (CFG-01).
if (!Array.isArray(background.scripts) || background.scripts.length !== 1 || background.scripts[0] !== background.service_worker) {
	throw new Error('manifest.json: background.scripts must list exactly the service_worker bundle');
}
if (!gecko || !gecko.id) {
	throw new Error('manifest.json: browser_specific_settings.gecko.id is required for Firefox');
}
manifest.version = pkg.version;
fs.writeFileSync(path.join(packDir, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`, 'utf8');

for (const asset of STATIC_ASSETS) {
	fs.copyFileSync(path.join(templateDir, asset), path.join(packDir, asset));
}
