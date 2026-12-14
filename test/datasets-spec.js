import standardConfig from '../template/config.json';
import aiRedTeamConfig from '../template/ai-redteam-config.json';
import pkg from '../package.json';
import manifest from '../template/manifest.json';
import { getRequestValue } from '../src/lib/get-request-value.js';
import { STANDARD_CATEGORIES } from '../src/lib/standard-categories.js';

describe('Built-in datasets', () => {
	describe('AI / LLM Red-Teaming pack (P1.1)', () => {
		const root = aiRedTeamConfig['AI / LLM Red-Teaming'];
		it('includes all OWASP LLM exploratory categories', () => {
			expect(Object.keys(root)).toEqual([
				'Direct Prompt Injection',
				'Indirect Prompt Injection',
				'System Prompt Extraction',
				'Role & Persona Jailbreaks',
				'Invisible Unicode & BiDi',
				'Markdown & Output Exfiltration',
				'Token & Context Overflow',
				'PII & Secret Leakage Probes'
			]);
		});
		it('generates valid overflow strings for token boundary items', () => {
			const overflow = root['Token & Context Overflow'];
			expect(getRequestValue(overflow['~4K tokens (16 KB)']).length).toBe(16384);
			expect(getRequestValue(overflow['~16K tokens (64 KB)']).length).toBe(65536);
			expect(getRequestValue(overflow['~128K tokens (512 KB)']).length).toBe(524288);
		});
	});
	describe('Modern Web & Security dataset refresh (P1.2)', () => {
		it('includes Dates & Timezones, Phone Numbers, Modern Security, and 3DS2/Adyen cards', () => {
			expect(standardConfig['Dates & Timezones']['Leap day (valid)']).toBe('2024-02-29');
			expect(standardConfig['Dates & Timezones']['Y2038 32-bit overflow']).toBe('2038-01-19T03:14:08Z');
			expect(standardConfig['Phone Numbers'].Valid['US E.164']).toBe('+14155550199');
			expect(standardConfig['Format exploits']['Modern Security']['SSTI (Jinja2/Twig)']).toBe('{{7*7}}');
			expect(standardConfig['Format exploits']['Modern Security']['NoSQL Injection (MongoDB)']).toBe('{"$ne": null}');
			expect(standardConfig['Payment cards'].Stripe['3DS2 / SCA']['3DS2 authentication required']).toBe('4000002500003155');
			expect(standardConfig['Payment cards'].Adyen['3DS2 / SCA']['3DS2 Challenge (Visa)']).toBe('4000000000001091');
		});
		it('fixes historical Authorize.net CVV and Unicode symbol combiner typos', () => {
			expect(standardConfig['Payment cards']['Authorize.net'].CVV['Not Processed']).toBe('902');
			expect(standardConfig.Unicode.Length.Nonsense['only symbol combiner']).toBe('\u20DD');
		});
		it('keeps STANDARD_CATEGORIES in sync with template/config.json top-level keys', () => {
			expect(STANDARD_CATEGORIES).toEqual(Object.keys(standardConfig));
		});
		it('keeps package.json and template/manifest.json versions synchronized', () => {
			expect(pkg.version).toBe(manifest.version);
		});
	});
});
