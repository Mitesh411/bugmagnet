import { ChromeBrowserInterface, OPERATIONAL_MODE_KEY } from '../src/lib/chrome-browser-interface.js';

describe('ChromeBrowserInterface', () => {
	let chromeMock, underTest, syncData, localData, storageListeners;
	const makeArea = function (store) {
		return {
			get: jasmine.createSpy('get').and.callFake((key, cb) => {
				let res;
				if (key === null) {
					res = Object.assign({}, store);
				} else {
					res = key in store ? { [key]: store[key] } : {};
				}
				if (cb) {
					cb(res);
				}
				return Promise.resolve(res);
			}),
			set: jasmine.createSpy('set').and.callFake((values, cb) => {
				Object.assign(store, values);
				if (cb) {
					cb();
				}
				return Promise.resolve();
			}),
			remove: jasmine.createSpy('remove').and.callFake((key, cb) => {
				delete store[key];
				if (cb) {
					cb();
				}
				return Promise.resolve();
			})
		};
	};
	beforeEach(() => {
		syncData = {};
		localData = {};
		storageListeners = [];
		chromeMock = {
			runtime: { lastError: null },
			storage: {
				sync: makeArea(syncData),
				local: makeArea(localData),
				onChanged: {
					addListener: fn => storageListeners.push(fn)
				}
			},
			scripting: {
				executeScript: jasmine.createSpy('executeScript').and.returnValue(Promise.resolve([]))
			},
			tabs: {
				sendMessage: jasmine.createSpy('sendMessage').and.returnValue(Promise.resolve()),
				query: jasmine.createSpy('query').and.returnValue(Promise.resolve([{ id: 10 }]))
			}
		};
		underTest = new ChromeBrowserInterface(chromeMock);
	});
	describe('storage quota resilience', () => {
		it('stores additionalMenus in storage.local and lightweight options in storage.sync', async () => {
			await underTest.saveOptions({
				skipStandard: true,
				additionalMenus: [{ name: 'Large', config: { big: 'x'.repeat(10000) } }]
			});
			expect(localData.additionalMenus.length).toBe(1);
			expect(syncData.skipStandard).toBe(true);
			expect(syncData.additionalMenus).toBeUndefined();
		});
		it('merges sync flags with local additionalMenus and falls back to legacy sync menus', async () => {
			syncData.skipStandard = true;
			syncData.additionalMenus = [{ name: 'Legacy', config: { a: '1' } }];
			expect(await underTest.getOptionsAsync()).toEqual({
				skipStandard: true,
				additionalMenus: [{ name: 'Legacy', config: { a: '1' } }]
			});
			localData.additionalMenus = [{ name: 'Local', config: { b: '2' } }];
			expect(await underTest.getOptionsAsync()).toEqual({
				skipStandard: true,
				additionalMenus: [{ name: 'Local', config: { b: '2' } }]
			});
		});
		it('listens to sync changes and local additionalMenus changes, ignoring sessionLog changes', () => {
			const spy = jasmine.createSpy('listener');
			underTest.addStorageListener(spy);
			storageListeners[0]({ sessionLog: { newValue: [] } }, 'local');
			expect(spy).not.toHaveBeenCalled();
			storageListeners[0]({ additionalMenus: { newValue: [] } }, 'local');
			expect(spy).toHaveBeenCalledTimes(1);
			storageListeners[0]({ skipStandard: { newValue: true } }, 'sync');
			expect(spy).toHaveBeenCalledTimes(2);
		});
		it('persists and restores operational mode in storage.local', async () => {
			await underTest.saveMode('copy');
			expect(localData[OPERATIONAL_MODE_KEY]).toBe('copy');
			expect(await underTest.getModeAsync()).toBe('copy');
		});
	});
	describe('cross-origin iframe targeting', () => {
		it('passes frameIds to executeScript and frameId to sendMessage when provided', () => {
			underTest.executeScript(5, 'inject-value.js', 77);
			expect(chromeMock.scripting.executeScript).toHaveBeenCalledWith({
				target: { tabId: 5, frameIds: [77] },
				files: ['inject-value.js']
			});
			underTest.sendMessage(5, { _type: 'literal', value: 'hi' }, 77);
			expect(chromeMock.tabs.sendMessage).toHaveBeenCalledWith(5, { _type: 'literal', value: 'hi' }, { frameId: 77 });
		});
	});
	describe('clipboard and non-intrusive messaging', () => {
		it('targets the provided tabId and frameId when copying to clipboard', async () => {
			await underTest.copyToClipboard('secret', 12, 34);
			expect(chromeMock.tabs.query).not.toHaveBeenCalled();
			expect(chromeMock.scripting.executeScript).toHaveBeenCalledWith(jasmine.objectContaining({
				target: { tabId: 12, frameIds: [34] },
				args: ['secret']
			}));
		});
		it('uses a non-intrusive closed Shadow DOM toast instead of alert() for showMessage', async () => {
			await underTest.showMessage('Could not access clipboard', 12);
			const call = chromeMock.scripting.executeScript.calls.mostRecent().args[0];
			expect(call.target).toEqual({ tabId: 12 });
			expect(call.args).toEqual(['Could not access clipboard']);
			expect(String(call.func)).not.toContain('alert(');
			expect(String(call.func)).toContain('attachShadow');
			expect(String(call.func)).toContain('closed');
		});
		it('enforces https and response byte limits in getRemoteFile', async () => {
			await expectAsync(underTest.getRemoteFile('http://evil.example/config.json')).toBeRejectedWithError(/https:\/\//);
			const bigFetch = () => Promise.resolve({
				ok: true,
				headers: { get: () => null },
				text: () => Promise.resolve('x'.repeat(500))
			});
			await expectAsync(underTest.getRemoteFile('https://safe.example/config.json', { maxBytes: 100, fetchImpl: bigFetch }))
				.toBeRejectedWithError(/byte limit/);
		});
		it('requests origin-scoped optional host permission for remote URLs', async () => {
			chromeMock.permissions = {
				request: jasmine.createSpy('request').and.callFake((req, cb) => cb(true))
			};
			await expectAsync(underTest.requestOriginPermission('https://cfg.example/path/menu.json')).toBeResolved();
			expect(chromeMock.permissions.request).toHaveBeenCalledWith(
				{ origins: ['https://cfg.example/*'] },
				jasmine.any(Function)
			);
			chromeMock.permissions.request.and.callFake((req, cb) => cb(false));
			await expectAsync(underTest.requestOriginPermission('https://denied.example/menu.json'))
				.toBeRejectedWithError(/Host permission denied/);
		});
	});
});
