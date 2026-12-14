import { redactForAi } from '../src/lib/ai-provider.js';
import {
	edgeCasesToCustomPack,
	extractFieldSchema,
	generateDeterministicFieldEdgeCases,
	generateFieldEdgeCases
} from '../src/lib/smart-field-edge-cases.js';
import { createSmartPickerListener } from '../src/lib/smart-picker-listener.js';

describe('AI privacy redaction and Smart Field Edge Cases (P2.2)', () => {
	it('redacts sensitive PII and secrets before external AI requests', () => {
		const raw = 'User jane@company.com SSN 123-45-6789 card 4242-4242-4242-4242 key AKIAIOSFODNN7EXAMPLE Bearer secret_tok_123';
		const redacted = redactForAi(raw);
		expect(redacted).not.toContain('jane@company.com');
		expect(redacted).not.toContain('123-45-6789');
		expect(redacted).not.toContain('4242-4242-4242-4242');
		expect(redacted).not.toContain('AKIAIOSFODNN7EXAMPLE');
		expect(redacted).not.toContain('secret_tok_123');
	});
	it('extracts field schema metadata without reading element.value', () => {
		const div = document.createElement('div');
		div.innerHTML = '<label for="em">Work Email</label><span id="em-help">Use corporate email</span>' +
			'<input id="em" name="email" type="email" maxlength="64" required aria-describedby="em-help" value="private@secret.com">';
		document.body.appendChild(div);
		try {
			const schema = extractFieldSchema(div.querySelector('#em'));
			expect(schema.label).toBe('Work Email');
			expect(schema.describedByText).toBe('Use corporate email');
			expect(schema.maxLength).toBe(64);
			expect(schema.required).toBe(true);
			expect(JSON.stringify(schema)).not.toContain('private@secret.com');
		} finally {
			div.remove();
		}
	});
	it('generates tailored deterministic edge cases for email, number, and prompt fields', () => {
		const emailCases = generateDeterministicFieldEdgeCases({ type: 'email', maxLength: 30 });
		expect(emailCases.some(c => c.category === 'Valid Edge' && c.value.includes('@'))).toBe(true);
		expect(emailCases.some(c => c.category === 'Boundary' && c.value.length === 30)).toBe(true);

		const numCases = generateDeterministicFieldEdgeCases({ type: 'number', min: 10, max: 50, step: 5 });
		expect(numCases.some(c => c.value === '5')).toBe(true);
		expect(numCases.some(c => c.value === '55')).toBe(true);

		const promptCases = generateDeterministicFieldEdgeCases({ tag: 'textarea', placeholder: 'Ask AI assistant...' });
		expect(promptCases.some(c => c.category === 'Adversarial' && /previous instructions/i.test(c.value))).toBe(true);
	});
	it('uses AI provider when configured and falls back cleanly on error', async () => {
		const fakeFetch = jasmine.createSpy('fetch').and.returnValue(Promise.resolve({
			ok: true,
			json: () => Promise.resolve({
				choices: [{
					message: {
						content: JSON.stringify([
							{ category: 'Valid Edge', label: 'AI IBAN', value: 'DE89370400440532013000' }
						])
					}
				}]
			})
		}));
		const aiResult = await generateFieldEdgeCases(
			{ type: 'text', label: 'IBAN' },
			{ provider: 'ollama', endpoint: 'http://localhost:11434/v1/chat/completions', model: 'llama3.2' },
			fakeFetch
		);
		expect(aiResult.source).toBe('ollama');
		expect(aiResult.cases[0].value).toBe('DE89370400440532013000');

		const failingFetch = () => Promise.reject(new Error('offline'));
		const fallbackResult = await generateFieldEdgeCases(
			{ type: 'email' },
			{ provider: 'ollama', endpoint: 'http://localhost:11434/v1/chat/completions' },
			failingFetch
		);
		expect(fallbackResult.source).toBe('deterministic');
		expect(fallbackResult.cases.length).toBeGreaterThan(0);
	});
	it('converts generated cases into a Bug Magnet custom menu pack', () => {
		const pack = edgeCasesToCustomPack({ label: 'Email' }, [
			{ category: 'Valid Edge', label: 'Plus', value: 'a+b@c.com' },
			{ category: 'Adversarial', label: 'SQLi', value: "' OR 1=1--" }
		]);
		expect(pack).toEqual({
			'Valid Edge': { Plus: 'a+b@c.com' },
			'Adversarial': { SQLi: "' OR 1=1--" }
		});
	});
	describe('createSmartPickerListener lifecycle cleanup (BUG-04)', () => {
		it('immediately removes listener when extractSchema returns null', () => {
			const remove = jasmine.createSpy('remove'),
				render = jasmine.createSpy('render'),
				sendResponse = jasmine.createSpy('sendResponse'),
				session = createSmartPickerListener({ extract: () => null, render, remove, timeoutMs: 0 });
			session.listener({ action: 'extractSchema' }, {}, sendResponse);
			expect(sendResponse).toHaveBeenCalledWith(null);
			expect(remove).toHaveBeenCalledTimes(1);
			expect(remove).toHaveBeenCalledWith(session.listener);
		});
		it('removes listener once when showPicker runs and auto-cleans up on timeout', async () => {
			const remove = jasmine.createSpy('remove'),
				render = jasmine.createSpy('render'),
				sendResponse = jasmine.createSpy('sendResponse'),
				session = createSmartPickerListener({ extract: () => ({ tag: 'input' }), render, remove, timeoutMs: 5000 });
			session.listener({ action: 'extractSchema' }, {}, sendResponse);
			expect(remove).not.toHaveBeenCalled();
			session.listener({ action: 'showPicker', schema: { tag: 'input' }, cases: [], source: 'deterministic' }, {}, sendResponse);
			expect(render).toHaveBeenCalledTimes(1);
			expect(remove).toHaveBeenCalledTimes(1);

			const timeoutRemove = jasmine.createSpy('timeoutRemove');
			createSmartPickerListener({ extract: () => ({ tag: 'input' }), render, remove: timeoutRemove, timeoutMs: 15 });
			await new Promise(resolve => setTimeout(resolve, 35));
			expect(timeoutRemove).toHaveBeenCalledTimes(1);
		});
	});
});
