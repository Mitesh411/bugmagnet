import manifest from '../template/manifest.json';
import { processMenuObject } from '../src/lib/process-menu-object.js';
import { handleRecordSmartInjectionMessage, handleSaveCustomPackMessage, validateMenuConfig } from '../src/lib/validate-menu-config.js';
import {
	AI_CONFIG_KEY,
	AI_SESSION_KEY,
	loadAiConfig,
	redactForAi,
	requestAiText,
	saveAiConfig,
	validateAiEndpoint
} from '../src/lib/ai-provider.js';
import { sessionLogToBugReport } from '../src/lib/session-log.js';

const fakeArea = function () {
	const store = {};
	return {
		store,
		get: key => Promise.resolve(key in store ? { [key]: store[key] } : {}),
		set: obj => {
			Object.assign(store, JSON.parse(JSON.stringify(obj)));
			return Promise.resolve();
		},
		remove: key => {
			delete store[key];
			return Promise.resolve();
		}
	};
};

describe('Security hardening regressions (SEC-02 through SEC-07)', () => {
	describe('SEC-02: config validation, null-leaf safety, and saveCustomPack auth', () => {
		it('rejects null leaves, prototype pollution keys, excessive depth, and excessive item counts', () => {
			expect(validateMenuConfig({ Bad: null }).valid).toBe(false);
			expect(validateMenuConfig(JSON.parse('{"__proto__":{"polluted":"1"}}')).valid).toBe(false);
			expect(validateMenuConfig({ constructor: { x: 'y' } }).valid).toBe(false);
			expect(validateMenuConfig({ a: { b: { c: 'x' } } }, { maxDepth: 1 }).valid).toBe(false);
			expect(validateMenuConfig({ a: '1', b: '2', c: '3' }, { maxItems: 2 }).valid).toBe(false);
			expect(validateMenuConfig({ Valid: { Item: 'hello', Gen: { _type: 'uuid' } } }).valid).toBe(true);
		});
		it('does not crash processMenuObject on legacy null leaf values or unsafe keys', () => {
			const menuBuilder = jasmine.createSpyObj('menuBuilder', ['menuItem', 'subMenu']);
			const config = Object.assign(JSON.parse('{"__proto__":{"bad":"1"}}'), { NullItem: null, Good: 'ok' });
			expect(() => processMenuObject(config, menuBuilder, 'root', () => {})).not.toThrow();
			expect(menuBuilder.menuItem).toHaveBeenCalledTimes(1);
			expect(menuBuilder.menuItem).toHaveBeenCalledWith('Good', 'root', jasmine.any(Function), 'ok');
		});
		it('authorizes sender.id, validates payload, and replies via sendResponse in handleSaveCustomPackMessage', async () => {
			const browserInterface = {
				getOptionsAsync: jasmine.createSpy('getOptionsAsync').and.returnValue(Promise.resolve({ additionalMenus: [] })),
				saveOptions: jasmine.createSpy('saveOptions').and.returnValue(Promise.resolve())
			};
			const badSenderReply = jasmine.createSpy('badSenderReply');
			handleSaveCustomPackMessage(
				{ action: 'saveCustomPack', name: 'Pack', config: { a: '1' } },
				{ id: 'other-extension' },
				badSenderReply,
				browserInterface,
				'my-ext-id'
			);
			expect(badSenderReply).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });
			expect(browserInterface.saveOptions).not.toHaveBeenCalled();

			const invalidCfgReply = jasmine.createSpy('invalidCfgReply');
			handleSaveCustomPackMessage(
				{ action: 'saveCustomPack', name: 'Pack', config: { bad: null } },
				{ id: 'my-ext-id' },
				invalidCfgReply,
				browserInterface,
				'my-ext-id'
			);
			expect(invalidCfgReply).toHaveBeenCalledWith(jasmine.objectContaining({ ok: false }));

			const okReply = jasmine.createSpy('okReply');
			const keepOpen = handleSaveCustomPackMessage(
				{ action: 'saveCustomPack', name: 'Smart Pack', config: { Valid: { A: '1' } } },
				{ id: 'my-ext-id' },
				okReply,
				browserInterface,
				'my-ext-id'
			);
			expect(keepOpen).toBe(true);
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(browserInterface.saveOptions).toHaveBeenCalled();
			expect(okReply).toHaveBeenCalledWith({ ok: true });
		});
		it('authorizes sender.id and records Smart Edge Case injections into SessionLog (BUG-07)', async () => {
			const sessionLog = { record: jasmine.createSpy('record').and.returnValue(Promise.resolve(true)) },
				badReply = jasmine.createSpy('badReply'),
				okReply = jasmine.createSpy('okReply');
			handleRecordSmartInjectionMessage(
				{ action: 'recordSmartInjection', menu: 'Smart: Email', value: 'a@b.com', field: { tag: 'input' } },
				{ id: 'other-ext' },
				badReply,
				sessionLog,
				'my-ext-id'
			);
			expect(badReply).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });
			expect(sessionLog.record).not.toHaveBeenCalled();

			const keepOpen = handleRecordSmartInjectionMessage(
				{ action: 'recordSmartInjection', menu: 'Smart: Email', value: 'a@b.com', field: { tag: 'input', id: ':r1:' } },
				{ id: 'my-ext-id', tab: { url: 'https://app.example/signup' }, url: 'https://app.example/signup' },
				okReply,
				sessionLog,
				'my-ext-id'
			);
			expect(keepOpen).toBe(true);
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(sessionLog.record).toHaveBeenCalledWith({
				menu: 'Smart: Email',
				pageUrl: 'https://app.example/signup',
				frameUrl: 'https://app.example/signup',
				mode: 'inject',
				value: 'a@b.com',
				field: { tag: 'input', id: ':r1:' }
			});
			expect(okReply).toHaveBeenCalledWith({ ok: true });
		});
	});

	describe('SEC-03 & SEC-04: AI redaction, HTTPS enforcement, ephemeral API keys, and host permissions', () => {
		it('declares optional_host_permissions in manifest.json', () => {
			expect(manifest.optional_host_permissions).toContain('https://*/*');
			expect(manifest.optional_host_permissions).toContain('http://localhost/*');
		});
		it('redacts private keys, sk-/ghp_/AIza keys, and query secrets', () => {
			const sample = '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY----- ' +
				'sk-proj-1234567890abcdefghij ghp_12345678901234567890 ' +
				'AIzaSyD-1234567890123456789012345678901 https://app.test/?api_key=supersecret&ok=1';
			const redacted = redactForAi(sample);
			expect(redacted).not.toContain('BEGIN PRIVATE KEY');
			expect(redacted).not.toContain('sk-proj-');
			expect(redacted).not.toContain('ghp_');
			expect(redacted).not.toContain('AIzaSyD-');
			expect(redacted).not.toContain('supersecret');
		});
		it('rejects cleartext http:// for remote AI endpoints while permitting loopback and https://', () => {
			expect(validateAiEndpoint('openai-compatible', 'http://api.remote.example/v1/chat').valid).toBe(false);
			expect(validateAiEndpoint('ollama', 'http://remote-ollama.example:11434/v1/chat').valid).toBe(false);
			expect(validateAiEndpoint('ollama', 'http://localhost:11434/v1/chat/completions').valid).toBe(true);
			expect(validateAiEndpoint('openai-compatible', 'https://api.openai.com/v1/chat/completions').valid).toBe(true);
		});
		it('redacts prompts sent to remote ollama endpoints and respects pre-send confirmation cancellation', async () => {
			const fakeFetch = jasmine.createSpy('fetch').and.returnValue(Promise.resolve({
				ok: true,
				headers: { get: () => null },
				text: () => Promise.resolve(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }))
			}));
			await requestAiText(
				{ provider: 'ollama', endpoint: 'https://remote-llm.example/v1/chat', confirmExternalSend: false },
				'sys',
				'Contact alice@corp.com',
				fakeFetch
			);
			const body = JSON.parse(fakeFetch.calls.mostRecent().args[1].body);
			expect(body.messages[1].content).toContain('[REDACTED_EMAIL]');
			expect(body.messages[1].content).not.toContain('alice@corp.com');

			await expectAsync(requestAiText(
				{ provider: 'openai-compatible', endpoint: 'https://api.example/v1/chat', confirmExternalSend: true },
				'sys',
				'hello',
				fakeFetch,
				() => false
			)).toBeRejectedWithError(/cancelled by user/);
		});
		it('stores API keys in sessionStorage by default (not localStorage) unless persistApiKey is explicitly true', async () => {
			const local = fakeArea(),
				session = fakeArea();
			await saveAiConfig(local, {
				provider: 'openai-compatible',
				endpoint: 'https://api.example/v1/chat',
				apiKey: 'sk-test-1234567890abcdef',
				persistApiKey: false
			}, session);
			expect(local.store[AI_CONFIG_KEY].apiKey).toBe('');
			expect(session.store[AI_SESSION_KEY]).toBe('sk-test-1234567890abcdef');
			expect((await loadAiConfig(local, session)).apiKey).toBe('sk-test-1234567890abcdef');

			await saveAiConfig(local, {
				provider: 'openai-compatible',
				endpoint: 'https://api.example/v1/chat',
				apiKey: 'sk-test-1234567890abcdef',
				persistApiKey: true
			}, session);
			expect(local.store[AI_CONFIG_KEY].apiKey).toBe('sk-test-1234567890abcdef');
		});
	});

	describe('SEC-06 & SEC-07: Markdown injection neutralization and bounded AI responses', () => {
		it('neutralizes backtick breakouts and phishing links in Bug Report exports', () => {
			const report = sessionLogToBugReport([{
				pageUrl: 'https://evil.example/`)[click](https://phish.example)',
				menu: 'Item [link](https://bad.example)',
				mode: 'inject',
				value: 'a`b\n[phish](https://evil.example)',
				valueLength: 33,
				note: '[click](https://phish.example)',
				field: { tag: 'input', label: 'Name `break`', selector: '#x`y' }
			}], new Date('2027-01-15T10:30:00.000Z'));
			expect(report).toContain('``https://evil.example/`)[click](https://phish.example)``');
			expect(report).toContain('``input "Name `break`"``');
			expect(report).toContain('``#x`y``');
			expect(report).toContain('\\[click\\](https://phish.example)');
			expect(report).not.toContain('a`b\n[phish]');
		});
		it('rejects oversized AI responses exceeding maxBytes', async () => {
			const hugeFetch = () => Promise.resolve({
				ok: true,
				headers: { get: name => (name === 'content-length' ? '999999' : null) },
				text: () => Promise.resolve('{}')
			});
			await expectAsync(requestAiText(
				{ provider: 'ollama', endpoint: 'http://localhost:11434/v1/chat', maxBytes: 1024 },
				'sys',
				'hi',
				hugeFetch
			)).toBeRejectedWithError(/byte limit/);
		});
	});
});
