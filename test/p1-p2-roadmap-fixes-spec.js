import { generateFromRegex, MAX_REGEX_LENGTH } from '../src/lib/regex-generator.js';
import { copyRequestHandler } from '../src/lib/copy-request-handler.js';
import { SessionLog, SESSION_LOG_KEY, sessionLogToCypress, sessionLogToPlaywright } from '../src/lib/session-log.js';
import { generateDeterministicFieldEdgeCases, generateFieldEdgeCases, MAX_SMART_CASES } from '../src/lib/smart-field-edge-cases.js';
import { createSmartPickerListener } from '../src/lib/smart-picker-listener.js';
import { pickerGeometry } from '../src/lib/picker-geometry.js';
import { handleRecordSmartInjectionMessage, handleSaveCustomPackMessage, MAX_CUSTOM_PACKS, sanitizeLoggedField } from '../src/lib/validate-menu-config.js';
import { AI_CONFIG_KEY, describeAiFailure, requestAiText, saveAiConfig } from '../src/lib/ai-provider.js';
import { initAiSettingsWidget } from '../src/lib/init-ai-settings-widget.js';
import { ContextMenu } from '../src/lib/context-menu.js';

const fakeArea = function (delayMs) {
		const store = {},
			later = value => new Promise(resolve => setTimeout(() => resolve(value), delayMs || 0));
		return {
			store,
			get: key => later(key in store ? { [key]: JSON.parse(JSON.stringify(store[key])) } : {}),
			set: (obj) => {
				const copy = JSON.parse(JSON.stringify(obj));
				return later().then(() => Object.assign(store, copy));
			},
			remove: (key) => {
				delete store[key];
				return later();
			}
		};
	},
	fixedTime = () => new Date('2027-01-15T10:30:00.000Z'),
	okFetch = () => Promise.resolve({
		ok: true,
		headers: { get: () => null },
		text: () => Promise.resolve(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }))
	}),
	remoteConfig = { provider: 'openai-compatible', endpoint: 'https://api.example.com/v1/chat/completions', model: 'm', confirmExternalSend: true };

describe('P1.3 dynamic value generator', () => {
	describe('generateFromRegex (BUG-08)', () => {
		[
			'^(USD|EUR)-[0-9]{3}$',
			'^[^0-9]{4}$',
			'^(?:AB|CD)\\d{2}$',
			'^[a-z\\]]{3}$',
			'^(?<code>[A-F]{2})-\\k<code>?\\w+$',
			'^(?!test)[a-z]{4,6}$',
			'^\\S+@\\S+\\.[a-z]{2,3}$',
			'^a*b+c?$',
			'^(\\w{2})-\\1$',
			'^(?<y>\\d{2})(?<m>[a-c])\\k<y>\\k<m>$'
		].forEach((pattern) => {
			it(`produces values that match ${pattern}`, () => {
				const re = new RegExp(pattern, 'u');
				for (let i = 0; i < 25; i++) {
					expect(re.test(generateFromRegex(pattern))).toBe(true);
				}
			});
		});
		it('honours alternation instead of emitting the literal pipe', () => {
			const value = generateFromRegex('^(cat|dog)$');
			expect(['cat', 'dog']).toContain(value);
		});
		it('rejects patterns that are too long or invalid', () => {
			expect(generateFromRegex('a'.repeat(MAX_REGEX_LENGTH + 1))).toBeFalsy();
			expect(generateFromRegex('([a-z')).toBeFalsy();
		});
	});

	describe('fieldBoundary in Copy mode', () => {
		it('reads the focused field constraints before copying', async () => {
			const browserInterface = {
				readFieldConstraints: jasmine.createSpy('readFieldConstraints').and.returnValue(Promise.resolve({ maxLength: 3 })),
				copyToClipboard: jasmine.createSpy('copyToClipboard').and.returnValue(Promise.resolve())
			};
			const result = await copyRequestHandler(browserInterface, 9, { _type: 'fieldBoundary', boundary: 'maxLength' }, 2);
			expect(browserInterface.readFieldConstraints).toHaveBeenCalledWith(9, 2);
			expect(browserInterface.copyToClipboard).toHaveBeenCalledWith('aaa', 9, 2);
			expect(result).toEqual({ field: null, value: 'aaa' });
		});
		it('falls back to defaults when the field cannot be read', async () => {
			const browserInterface = {
				readFieldConstraints: () => Promise.reject(new Error('no access')),
				copyToClipboard: jasmine.createSpy('copyToClipboard').and.returnValue(Promise.resolve())
			};
			const result = await copyRequestHandler(browserInterface, 9, { _type: 'fieldBoundary', boundary: 'maxLengthPlusOne' });
			expect(result.value.length).toBe(256);
		});
		it('does not touch the page for values that do not depend on it', async () => {
			const browserInterface = {
				readFieldConstraints: jasmine.createSpy('readFieldConstraints'),
				copyToClipboard: jasmine.createSpy('copyToClipboard').and.returnValue(Promise.resolve())
			};
			await copyRequestHandler(browserInterface, 9, { _type: 'literal', value: 'x' });
			expect(browserInterface.readFieldConstraints).not.toHaveBeenCalled();
		});
	});
});

describe('P1.5 session log', () => {
	it('keeps every entry when records and notes overlap (BUG-06)', async () => {
		const storage = fakeArea(5),
			log = new SessionLog(storage, fixedTime);
		await log.setEnabled(true);
		await Promise.all([
			log.record({ menu: 'a', value: '1', mode: 'inject' }),
			log.record({ menu: 'b', value: '2', mode: 'inject' }),
			log.record({ menu: 'c', value: '3', mode: 'inject' })
		]);
		await Promise.all([log.setNote(0, 'first'), log.record({ menu: 'd', value: '4', mode: 'inject' })]);
		const entries = storage.store[SESSION_LOG_KEY];
		expect(entries.map(e => e.menu)).toEqual(['a', 'b', 'c', 'd']);
		expect(entries[0].note).toBe('first');
	});
	it('escapes U+2028 and U+2029 in notes, menus and values (BUG-09)', () => {
		const entries = [{ pageUrl: 'https://e.test/', menu: 'Line\u2028Sep', note: 'n\u2029ote', mode: 'inject', value: 'v\u2028', valueLength: 2, field: { label: 'L' } }],
			pw = sessionLogToPlaywright(entries, fixedTime()),
			cy = sessionLogToCypress(entries, fixedTime());
		[pw, cy].forEach((code) => {
			expect(code).not.toMatch(/[\u2028\u2029]/);
			expect(code).toContain('"v\\u2028"');
		});
	});
	it('emits clear() without type() for an empty Cypress value (BUG-04)', () => {
		const code = sessionLogToCypress([{ pageUrl: 'https://e.test/', menu: 'Empty', mode: 'inject', value: '', valueLength: 0, field: { selector: '#q' } }], fixedTime());
		expect(code).toContain('cy.get("#q").clear();');
		expect(code).not.toContain('.type("")');
	});
	it('targets iframe steps through frameLocator and a Cypress iframe chain', () => {
		const entries = [{ pageUrl: 'https://shop.test/', frameUrl: 'https://pay.test/card?session=1#x', menu: 'Card', mode: 'inject', value: '4242', valueLength: 4, field: { label: 'Card number', selector: '#cc' } }],
			pw = sessionLogToPlaywright(entries, fixedTime()),
			cy = sessionLogToCypress(entries, fixedTime());
		expect(pw).toContain('await page.frameLocator("iframe[src*=\\"https://pay.test/card\\"]").getByLabel("Card number").fill("4242");');
		expect(cy).toContain('cy.get("iframe[src*=\\"https://pay.test/card\\"]").its(\'0.contentDocument.body\')');
		expect(cy).toContain('.find("#cc").clear().type("4242"');
	});
	it('flags values that were truncated in the log', () => {
		const code = sessionLogToPlaywright([{ pageUrl: 'https://e.test/', menu: 'Big', mode: 'inject', value: 'aaa', valueLength: 5000, field: { label: 'Bio' } }], fixedTime());
		expect(code).toContain('// TODO: Value truncated in the session log: 3 of 5000 characters recorded');
	});
});

describe('P2.2 Smart Edge Cases', () => {
	it('keeps maxlength, minlength and required cases ahead of the generic ones (BUG-03)', () => {
		const cases = generateDeterministicFieldEdgeCases({ type: 'text', maxLength: 10, minLength: 3, required: true, pattern: '^[a-z]+$' }),
			labels = cases.map(c => c.label);
		expect(cases.length).toBeLessThanOrEqual(MAX_SMART_CASES);
		expect(labels).toContain('Matches field pattern');
		expect(labels).toContain('Exact maxlength (10)');
		expect(labels).toContain('maxlength + 1 (11)');
		expect(labels).toContain('minlength - 1 (2)');
		expect(cases.some(c => c.value === '')).toBe(true);
	});
	it('does not call a remote AI endpoint without a confirmation callback (SEC-02)', async () => {
		const fetchSpy = jasmine.createSpy('fetch').and.callFake(okFetch),
			res = await generateFieldEdgeCases({ type: 'email' }, remoteConfig, fetchSpy);
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(res.source).toBe('deterministic');
		expect(res.fallbackReason).toBe('remote AI needs confirmation');
	});
	it('accepts an asynchronous confirmation from the page (SEC-02)', async () => {
		const fetchSpy = jasmine.createSpy('fetch').and.returnValue(Promise.resolve({
				ok: true,
				headers: { get: () => null },
				text: () => Promise.resolve(JSON.stringify({ choices: [{ message: { content: '[{"category":"Boundary","label":"L","value":"v"}]' } }] }))
			})),
			res = await generateFieldEdgeCases({ type: 'email' }, remoteConfig, fetchSpy, () => Promise.resolve(true));
		expect(fetchSpy).toHaveBeenCalled();
		expect(res.source).toBe('openai-compatible');
	});

	describe('picker listener confirmation', () => {
		it('asks the page and replies asynchronously', async () => {
			const confirm = jasmine.createSpy('confirm').and.returnValue(Promise.resolve(true)),
				session = createSmartPickerListener({ extract: () => ({}), render: () => {}, remove: () => {}, confirm, timeoutMs: 0 }),
				reply = await new Promise((resolve) => {
					expect(session.listener({ action: 'confirmAiSend', message: 'Send?' }, {}, resolve)).toBe(true);
				});
			expect(confirm).toHaveBeenCalledWith('Send?');
			expect(reply).toEqual({ confirmed: true });
		});
		it('answers no when the page cannot ask', () => {
			const sendResponse = jasmine.createSpy('sendResponse'),
				session = createSmartPickerListener({ extract: () => ({}), render: () => {}, remove: () => {}, timeoutMs: 0 });
			session.listener({ action: 'confirmAiSend', message: 'Send?' }, {}, sendResponse);
			expect(sendResponse).toHaveBeenCalledWith({ confirmed: false });
		});
		it('passes the fallback reason to the picker (CQ-04)', () => {
			const render = jasmine.createSpy('render'),
				session = createSmartPickerListener({ extract: () => ({}), render, remove: () => {}, timeoutMs: 0 });
			session.listener({ action: 'showPicker', schema: {}, cases: [], source: 'deterministic', fallbackReason: 'why' }, {}, () => {});
			expect(render).toHaveBeenCalledWith({}, [], 'deterministic', 'why');
		});
	});

	it('routes the remote-send confirmation through the page from the context menu (SEC-02)', async () => {
		const sent = [],
			browserInterface = {
				executeScript: () => Promise.resolve(),
				getAiConfigAsync: () => Promise.resolve(remoteConfig),
				sendMessage: (tabId, msg) => {
					sent.push(msg.action);
					if (msg.action === 'extractSchema') {
						return Promise.resolve({ type: 'email' });
					}
					if (msg.action === 'confirmAiSend') {
						return Promise.resolve({ confirmed: false });
					}
					return Promise.resolve({ shown: true });
				},
				getOptionsAsync: () => Promise.resolve({}),
				addStorageListener: () => {}
			},
			handlers = {},
			menuBuilder = {
				rootMenu: () => 'root',
				subMenu: () => 'sub',
				menuItem: (title, parent, handler) => {
					handlers[title] = handler;
				},
				choice: () => 'choice',
				separator: () => {},
				removeAll: () => Promise.resolve()
			},
			menu = new ContextMenu({}, browserInterface, menuBuilder, () => {}, false, null, {});
		await menu.init();
		await handlers['Smart Edge Cases for This Field'](1, null, {});
		expect(sent).toEqual(['extractSchema', 'confirmAiSend', 'showPicker']);
	});

	describe('picker geometry (BUG-10)', () => {
		it('stays inside a viewport smaller than the panel', () => {
			const geo = pickerGeometry({ bottom: 180, left: 150 }, 200, 150);
			expect(geo.width).toBe(184);
			expect(geo.left).toBe(8);
			expect(geo.top).toBe(8);
			expect(geo.maxHeight).toBe(134);
		});
		it('anchors below the field when there is room', () => {
			expect(pickerGeometry({ bottom: 40, left: 20 }, 1200, 800)).toEqual({ top: 46, left: 20, width: 320, maxHeight: 340 });
		});
	});

	describe('logged field data (SEC-04)', () => {
		it('keeps only known keys with capped lengths', () => {
			const clean = sanitizeLoggedField({ label: 'x'.repeat(1000), maxLength: 5, valid: true, evil: 'y', selector: { nested: true } });
			expect(Object.keys(clean).sort()).toEqual(['label', 'maxLength', 'valid']);
			expect(clean.label.length).toBe(300);
			expect(sanitizeLoggedField('nope')).toBeNull();
		});
		it('records the sanitized field from recordSmartInjection', async () => {
			const sessionLog = { record: jasmine.createSpy('record').and.returnValue(Promise.resolve(true)) };
			await new Promise((resolve) => {
				handleRecordSmartInjectionMessage({ action: 'recordSmartInjection', value: 'v', field: { label: 'L', extra: 'drop' } }, { id: 'ext' }, resolve, sessionLog, 'ext');
			});
			expect(sessionLog.record.calls.mostRecent().args[0].field).toEqual({ label: 'L' });
		});
	});

	describe('Smart pack saving (SEC-04)', () => {
		const save = (opts, name) => {
			const browserInterface = {
				getOptionsAsync: () => Promise.resolve(opts),
				saveOptions: jasmine.createSpy('saveOptions').and.returnValue(Promise.resolve())
			};
			return new Promise((resolve) => {
				handleSaveCustomPackMessage({ action: 'saveCustomPack', name, config: { Boundary: { a: 'b' } } }, { id: 'ext' }, resolve, browserInterface, 'ext');
			}).then(reply => ({ reply, browserInterface }));
		};
		it('replaces a Smart pack saved again under the same name', async () => {
			const result = await save({ additionalMenus: [{ name: 'Smart: Email', source: 'Smart Field Pack', config: {} }] }, 'Smart: Email');
			expect(result.reply.ok).toBe(true);
			expect(result.browserInterface.saveOptions.calls.mostRecent().args[0].additionalMenus.length).toBe(1);
		});
		it(`refuses a new pack past ${MAX_CUSTOM_PACKS} custom menus`, async () => {
			const menus = Array.from({ length: MAX_CUSTOM_PACKS }, (v, i) => ({ name: `M${i}`, config: {} })),
				result = await save({ additionalMenus: menus }, 'Smart: New');
			expect(result.reply.ok).toBe(false);
			expect(result.browserInterface.saveOptions).not.toHaveBeenCalled();
		});
	});
});

describe('P2.1 AI provider layer', () => {
	it('fails closed when confirmation is on and no callback is given (SEC-02)', async () => {
		const fetchSpy = jasmine.createSpy('fetch').and.callFake(okFetch);
		await expectAsync(requestAiText(remoteConfig, 'sys', 'hi', fetchSpy)).toBeRejectedWithError(/needs your confirmation/);
		expect(fetchSpy).not.toHaveBeenCalled();
	});
	it('treats a rejected or non-true confirmation as a cancel', async () => {
		const fetchSpy = jasmine.createSpy('fetch').and.callFake(okFetch);
		await expectAsync(requestAiText(remoteConfig, 'sys', 'hi', fetchSpy, () => Promise.reject(new Error('x')))).toBeRejectedWithError(/cancelled/);
		await expectAsync(requestAiText(remoteConfig, 'sys', 'hi', fetchSpy, () => 'yes')).toBeRejectedWithError(/cancelled/);
		expect(fetchSpy).not.toHaveBeenCalled();
	});
	it('sends without asking to loopback endpoints', async () => {
		const fetchSpy = jasmine.createSpy('fetch').and.callFake(okFetch);
		await requestAiText({ provider: 'ollama', endpoint: 'http://localhost:11434/v1/chat/completions', model: 'm' }, 'sys', 'hi', fetchSpy);
		expect(fetchSpy).toHaveBeenCalled();
	});
	it('rejects instead of persisting a session-only key when session storage is missing (SEC-03)', async () => {
		const local = fakeArea();
		await expectAsync(saveAiConfig(local, { provider: 'openai-compatible', endpoint: remoteConfig.endpoint, apiKey: 'sk-abc', persistApiKey: false }, null))
			.toBeRejectedWithError(/session only/);
		expect(local.store[AI_CONFIG_KEY]).toBeUndefined();
	});
	it('describes fallback reasons in plain words (CQ-04)', () => {
		const abort = new Error('t');
		abort.name = 'AbortError';
		expect(describeAiFailure(abort)).toBe('AI request timed out');
		expect(describeAiFailure(new SyntaxError('bad'))).toBe('AI returned invalid JSON');
	});

	describe('initAiSettingsWidget (CQ-03)', () => {
		let container;
		const build = () => {
			container = document.createElement('div');
			container.innerHTML = '<select role="ai-provider"><option value="none">none</option><option value="ollama">ollama</option><option value="openai-compatible">oc</option></select>' +
				'<input role="ai-endpoint"><input role="ai-model"><input role="ai-api-key"><input type="checkbox" role="ai-persist-key">' +
				'<input type="checkbox" role="ai-confirm-send"><button role="ai-save">Save</button><span role="ai-status"></span>';
			document.body.appendChild(container);
			return container;
		};
		afterEach(() => container && container.remove());
		const fill = (provider, endpoint, apiKey) => {
				container.querySelector('[role=ai-provider]').value = provider;
				container.querySelector('[role=ai-endpoint]').value = endpoint;
				container.querySelector('[role=ai-api-key]').value = apiKey || '';
			},
			clickSave = () => {
				container.querySelector('[role=ai-save]').click();
				return new Promise(resolve => setTimeout(resolve, 20));
			},
			status = () => container.querySelector('[role=ai-status]').textContent;
		it('loads saved settings into the form', async () => {
			const local = fakeArea();
			local.store[AI_CONFIG_KEY] = { provider: 'ollama', endpoint: 'http://localhost:11434/v1/chat/completions', model: 'llama', confirmExternalSend: false };
			await initAiSettingsWidget(build(), {}, local, fakeArea());
			expect(container.querySelector('[role=ai-provider]').value).toBe('ollama');
			expect(container.querySelector('[role=ai-model]').value).toBe('llama');
			expect(container.querySelector('[role=ai-confirm-send]').checked).toBe(false);
		});
		it('shows the validation error and saves nothing for an http remote endpoint', async () => {
			const local = fakeArea(),
				browserInterface = { requestOriginPermission: jasmine.createSpy('requestOriginPermission') };
			await initAiSettingsWidget(build(), browserInterface, local, fakeArea());
			fill('openai-compatible', 'http://api.example.com/v1');
			await clickSave();
			expect(status()).toMatch(/https/);
			expect(browserInterface.requestOriginPermission).not.toHaveBeenCalled();
			expect(local.store[AI_CONFIG_KEY]).toBeUndefined();
		});
		it('requests host access through the browser interface, then saves', async () => {
			const local = fakeArea(),
				browserInterface = { requestOriginPermission: jasmine.createSpy('requestOriginPermission').and.returnValue(Promise.resolve()) };
			await initAiSettingsWidget(build(), browserInterface, local, fakeArea());
			fill('openai-compatible', remoteConfig.endpoint, 'sk-1');
			await clickSave();
			expect(browserInterface.requestOriginPermission).toHaveBeenCalledWith(remoteConfig.endpoint);
			expect(local.store[AI_CONFIG_KEY].provider).toBe('openai-compatible');
			expect(status()).toContain('session only');
		});
		it('keeps the old settings and reports a denied permission', async () => {
			const local = fakeArea(),
				browserInterface = { requestOriginPermission: () => Promise.reject(new Error('denied')) };
			await initAiSettingsWidget(build(), browserInterface, local, fakeArea());
			fill('openai-compatible', remoteConfig.endpoint);
			await clickSave();
			expect(status()).toBe('Host permission was denied for this AI endpoint');
			expect(local.store[AI_CONFIG_KEY]).toBeUndefined();
		});
	});
});
