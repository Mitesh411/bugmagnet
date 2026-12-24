import manifest from '../template/manifest.json';
import { isLoopbackUrl, toOriginPattern } from '../src/lib/ai-provider.js';

describe('Firefox manifest parity (P0.4, CFG-01)', () => {
	const gecko = manifest.browser_specific_settings && manifest.browser_specific_settings.gecko;
	it('declares a Firefox add-on ID and minimum version', () => {
		expect(gecko).toBeDefined();
		expect(gecko.id).toMatch(/^[a-z0-9._-]+@[a-z0-9.-]+$/i);
		expect(parseInt(gecko.strict_min_version, 10)).toBeGreaterThanOrEqual(128);
	});
	it('declares that no user data is collected', () => {
		expect(gecko.data_collection_permissions).toEqual({ required: ['none'] });
	});
	it('runs the same background bundle as a Chrome service worker and a Firefox background script', () => {
		expect(manifest.background.service_worker).toBe('extension.js');
		expect(manifest.background.scripts).toEqual([manifest.background.service_worker]);
	});
	it('declares every loopback host the code accepts, without ports', () => {
		['http://localhost:11434/v1', 'http://127.0.0.1:1234/v1', 'http://[::1]:11434/v1'].forEach((url) => {
			expect(isLoopbackUrl(url)).toBe(true);
			expect(manifest.optional_host_permissions).toContain(toOriginPattern(url));
		});
		manifest.optional_host_permissions.forEach(pattern => expect(pattern).not.toMatch(/:\d+\//));
	});
});
