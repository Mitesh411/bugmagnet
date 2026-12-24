import { ChromeBrowserInterface, callChromeApi } from '../src/lib/chrome-browser-interface.js';
import { readBoundedText } from '../src/lib/bounded-response.js';
import { toOriginPattern, validateAiEndpoint } from '../src/lib/ai-provider.js';
import { initConfigWidget } from '../src/lib/init-config-widget.js';

const streamResponse = function (chunks, headers) {
	let index = 0;
	const reader = {
		read: jasmine.createSpy('read').and.callFake(() => Promise.resolve(index < chunks.length
			? { done: false, value: new TextEncoder().encode(chunks[index++]) }
			: { done: true, value: undefined })),
		cancel: jasmine.createSpy('cancel').and.returnValue(Promise.resolve())
	};
	return {
		ok: true,
		headers: { get: name => (headers && headers[name]) || null },
		body: { getReader: () => reader },
		text: jasmine.createSpy('text'),
		reader
	};
};

describe('P0.3 storage and remote config hardening', () => {
	describe('callChromeApi (CQ-01)', () => {
		it('reads lastError from the injected chrome object, not the global one', async () => {
			const injected = { runtime: { lastError: { message: 'QUOTA_BYTES_PER_ITEM quota exceeded' } } },
				area = { set: (value, cb) => cb() };
			await expectAsync(callChromeApi(injected, area, 'set', [{ a: 1 }])).toBeRejectedWithError(/QUOTA_BYTES_PER_ITEM/);
		});
		it('supports callback-only APIs', async () => {
			const api = { query: (q, cb) => cb([{ id: 4 }]) };
			expect(await callChromeApi({ runtime: {} }, api, 'query', [{}])).toEqual([{ id: 4 }]);
		});
		it('supports promise-returning APIs and settles only once', async () => {
			const api = { query: (q, cb) => {
				cb([{ id: 1 }]);
				return Promise.resolve([{ id: 2 }]);
			} };
			expect(await callChromeApi({ runtime: {} }, api, 'query', [{}])).toEqual([{ id: 1 }]);
		});
		it('rejects when the API throws', async () => {
			const api = { query: () => {
				throw new Error('boom');
			} };
			await expectAsync(callChromeApi({ runtime: {} }, api, 'query', [{}])).toBeRejectedWithError('boom');
		});
	});

	describe('ChromeBrowserInterface (CQ-01, BUG-02)', () => {
		let chromeMock, underTest;
		beforeEach(() => {
			chromeMock = {
				runtime: { lastError: null },
				storage: {
					sync: { set: jasmine.createSpy('set').and.callFake((v, cb) => cb()), get: (k, cb) => cb({}) },
					local: { set: jasmine.createSpy('set').and.callFake((v, cb) => cb()), get: (k, cb) => cb({}) },
					onChanged: { addListener: () => {} }
				},
				tabs: { query: jasmine.createSpy('query').and.callFake((q, cb) => cb([{ id: 33 }])) },
				scripting: { executeScript: jasmine.createSpy('executeScript').and.returnValue(Promise.resolve([])) },
				permissions: {
					request: jasmine.createSpy('request').and.callFake((req, cb) => cb(true)),
					remove: jasmine.createSpy('remove').and.callFake((req, cb) => cb(true))
				}
			};
			underTest = new ChromeBrowserInterface(chromeMock);
		});
		it('surfaces storage errors reported through the injected lastError', async () => {
			chromeMock.storage.sync.set.and.callFake((v, cb) => {
				chromeMock.runtime.lastError = { message: 'MAX_WRITE_OPERATIONS_PER_MINUTE' };
				cb();
				chromeMock.runtime.lastError = null;
			});
			await expectAsync(underTest.saveOptions({ skipStandard: true })).toBeRejectedWithError(/MAX_WRITE_OPERATIONS/);
		});
		it('finds the active tab with callback-only tabs.query', async () => {
			await underTest.copyToClipboard('abc');
			expect(chromeMock.scripting.executeScript.calls.mostRecent().args[0].target).toEqual({ tabId: 33 });
		});
		it('requests a portless origin pattern for remote configs on a custom port', async () => {
			await underTest.requestOriginPermission('http://localhost:8080/menu.json');
			expect(chromeMock.permissions.request.calls.mostRecent().args[0]).toEqual({ origins: ['http://localhost/*'] });
		});
		it('treats a lastError during the permission prompt as a denial', async () => {
			chromeMock.permissions.request.and.callFake((req, cb) => {
				chromeMock.runtime.lastError = { message: 'Permissions are not allowed' };
				cb(undefined);
				chromeMock.runtime.lastError = null;
			});
			await expectAsync(underTest.requestOriginPermission('https://cfg.example/a.json')).toBeRejectedWithError(/not allowed/);
		});
		it('rejects requestPermissions with an Error when denied', async () => {
			chromeMock.permissions.request.and.callFake((req, cb) => cb(false));
			await expectAsync(underTest.requestPermissions(['clipboardRead'])).toBeRejectedWithError('Permission denied');
		});
		it('never rejects removePermissions, even when the API fails', async () => {
			chromeMock.permissions.remove.and.callFake(() => {
				throw new Error('not granted');
			});
			expect(await underTest.removePermissions(['clipboardRead'])).toBe(false);
			chromeMock.permissions.remove.and.callFake((req, cb) => {
				chromeMock.runtime.lastError = { message: 'unknown permission' };
				cb();
				chromeMock.runtime.lastError = null;
			});
			expect(await underTest.removePermissions(['clipboardRead'])).toBe(false);
		});
		it('stops reading a chunked remote config as soon as it passes the byte limit', async () => {
			const response = streamResponse(['a'.repeat(60), 'b'.repeat(60), 'c'.repeat(60)]);
			await expectAsync(underTest.getRemoteFile('https://cfg.example/a.json', { maxBytes: 100, fetchImpl: () => Promise.resolve(response) }))
				.toBeRejectedWithError(/byte limit/);
			expect(response.reader.read.calls.count()).toBe(2);
			expect(response.reader.cancel).toHaveBeenCalled();
			expect(response.text).not.toHaveBeenCalled();
		});
	});

	describe('origin patterns (BUG-02)', () => {
		it('drops the port from host permission patterns', () => {
			expect(toOriginPattern('http://localhost:11434/v1/chat/completions')).toBe('http://localhost/*');
			expect(toOriginPattern('http://[::1]:11434/v1')).toBe('http://[::1]/*');
			expect(toOriginPattern('https://api.example.com:8443/v1')).toBe('https://api.example.com/*');
		});
		it('validateAiEndpoint returns a portless origin', () => {
			expect(validateAiEndpoint('ollama', 'http://localhost:11434/v1/chat/completions').origin).toBe('http://localhost/*');
		});
	});

	describe('readBoundedText (SEC-06)', () => {
		it('joins streamed chunks under the limit, including multi-byte characters split across chunks', async () => {
			const bytes = new TextEncoder().encode('héllo'),
				reader = {
					parts: [bytes.slice(0, 2), bytes.slice(2)],
					read() {
						return Promise.resolve(this.parts.length ? { done: false, value: this.parts.shift() } : { done: true });
					},
					cancel: () => Promise.resolve()
				};
			expect(await readBoundedText({ headers: { get: () => null }, body: { getReader: () => reader } }, 100)).toBe('héllo');
		});
		it('rejects early from Content-Length without reading the body', async () => {
			const response = streamResponse(['x'], { 'content-length': '5000' });
			await expectAsync(readBoundedText(response, 100, 'AI response')).toBeRejectedWithError('AI response exceeds 100 byte limit');
			expect(response.reader.read).not.toHaveBeenCalled();
		});
		it('falls back to text() when the body cannot be streamed', async () => {
			const response = { headers: { get: () => null }, text: () => Promise.resolve('x'.repeat(200)) };
			await expectAsync(readBoundedText(response, 100)).toBeRejectedWithError(/byte limit/);
		});
	});

	describe('options widget (BUG-07)', () => {
		let container, browserInterface;
		const html = `
			<div role="status"></div>
			<div role="main-screen">
				<input type="checkbox" role="option-skipStandard"/>
				<div role="no-custom"></div>
				<div role="yes-custom"></div>
				<div><div role="template"><span role="name"></span><span role="source"></span><button role="remove">Remove</button></div></div>
				<button role="add"></button><button role="close"></button>
			</div>
			<div role="file-loader"><form>
				<input type="text" role="submenu-name"/>
				<button role="select-file-cover"></button><button role="back"></button>
				<input type="file" role="file-selector"/>
				<textarea role="custom-config-text"></textarea><button role="add-custom-config"></button>
				<input type="text" role="remote-config-url"/><button role="add-remote-config"></button>
			</form></div>`,
			status = () => container.querySelector('[role=status]').textContent,
			names = () => Array.from(container.querySelectorAll('[role=name]')).map(el => el.textContent),
			settle = () => new Promise(resolve => setTimeout(resolve, 10));
		beforeEach(async () => {
			container = document.createElement('div');
			container.innerHTML = html;
			document.body.appendChild(container);
			browserInterface = jasmine.createSpyObj('browserInterface', ['readFile', 'getRemoteFile', 'saveOptions', 'closeWindow', 'getOptionsAsync']);
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({ additionalMenus: [{ name: 'Kept', config: { a: 'b' } }] }));
			browserInterface.saveOptions.and.returnValue(Promise.resolve());
			await initConfigWidget(container, browserInterface);
		});
		afterEach(() => {
			jasmine.clock().uninstall();
			container.remove();
		});
		it('ignores a cancelled file dialog without throwing', () => {
			const selector = container.querySelector('[role=file-selector]');
			expect(() => selector.dispatchEvent(new Event('change'))).not.toThrow();
			expect(browserInterface.readFile).not.toHaveBeenCalled();
			expect(status()).toBe('');
		});
		it('keeps the custom menu list unchanged when saving fails', async () => {
			browserInterface.saveOptions.and.returnValue(Promise.reject(new Error('QUOTA_BYTES exceeded')));
			container.querySelector('[role=remove]').click();
			await settle();
			expect(names()).toEqual(['Kept']);
			expect(status()).toBe('QUOTA_BYTES exceeded');
		});
		it('updates the list after a successful save', async () => {
			container.querySelector('[role=remove]').click();
			await settle();
			expect(names()).toEqual([]);
		});
		it('keeps the latest status message visible for the full 1.5 seconds', () => {
			jasmine.clock().install();
			container.querySelector('[role=add-custom-config]').click();
			jasmine.clock().tick(1000);
			container.querySelector('[role=submenu-name]').value = 'Name';
			container.querySelector('[role=add-custom-config]').click();
			jasmine.clock().tick(1000);
			expect(status()).toBe('Please provide the configuration');
			jasmine.clock().tick(600);
			expect(status()).toBe('');
		});
	});
});
