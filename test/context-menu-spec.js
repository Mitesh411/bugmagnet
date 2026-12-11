import { ContextMenu } from '../src/lib/context-menu.js';

describe('ContextMenu', () => {
	let fakeRoot, standardConfig, browserInterface, underTest, processMenuObject, menuBuilder;
	beforeEach(() => {
		standardConfig = {
			name: 'value'
		};
		fakeRoot = {fake: 'root'};
		processMenuObject = jasmine.createSpy('processMenuObject');
		menuBuilder = jasmine.createSpyObj('menuBuilder', ['rootMenu', 'separator', 'menuItem', 'removeAll', 'subMenu', 'choice']);
		browserInterface = jasmine.createSpyObj('browserInterface', ['getOptionsAsync', 'openSettings', 'addStorageListener', 'executeScript', 'sendMessage']);
		browserInterface.executeScript.and.returnValue(Promise.resolve({}));
		browserInterface.sendMessage.and.returnValue(Promise.resolve({}));
		menuBuilder.rootMenu.and.returnValue(fakeRoot);
		menuBuilder.removeAll.and.returnValue(Promise.resolve({}));
		underTest = new ContextMenu(standardConfig, browserInterface, menuBuilder, processMenuObject);
	});
	describe('initial load', () => {
		it('clears existing menus before building, so a service worker restart does not create duplicates', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve());
			menuBuilder.removeAll.and.callFake(() => {
				expect(menuBuilder.rootMenu).not.toHaveBeenCalled();
				expect(browserInterface.getOptionsAsync).not.toHaveBeenCalled();
				return Promise.resolve();
			});
			await underTest.init();
			expect(menuBuilder.removeAll).toHaveBeenCalled();
			expect(menuBuilder.rootMenu).toHaveBeenCalled();
		});
		it('sets up the basic menu when no local settings', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve());
			await underTest.init();
			expect(processMenuObject.calls.count()).toBe(1);
			expect(processMenuObject.calls.argsFor(0)).toEqual([standardConfig, menuBuilder, fakeRoot, jasmine.any(Function)]);
		});
		it('sets up only the basic menu when local settings do not contain additional menus', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({another: true}));
			await underTest.init();
			expect(processMenuObject.calls.count()).toBe(1);
			expect(processMenuObject.calls.argsFor(0)).toEqual([standardConfig, menuBuilder, fakeRoot, jasmine.any(Function)]);
		});
		it('sets up only the basic menu when local settings do contain an empty menu list', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({additionalMenus: []}));
			await underTest.init();
			expect(processMenuObject.calls.count()).toBe(1);
			expect(processMenuObject.calls.argsFor(0)).toEqual([standardConfig, menuBuilder, fakeRoot, jasmine.any(Function)]);
		});
		it('sets up the additional menus between the standard config and generic menus', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({
				additionalMenus: [{name: 'first', config: '123'}, {name: 'second', config: 'xyz'}]
			}));
			await underTest.init();
			expect(processMenuObject.calls.count()).toBe(3);
			expect(processMenuObject.calls.argsFor(0)).toEqual([standardConfig, menuBuilder, fakeRoot, jasmine.any(Function)]);
			expect(processMenuObject.calls.argsFor(1)).toEqual([{
				first: '123'
			}, menuBuilder, fakeRoot, jasmine.any(Function)]);
			expect(processMenuObject.calls.argsFor(2)).toEqual([{
				second: 'xyz'
			}, menuBuilder, fakeRoot, jasmine.any(Function)]);
		});
		it('sets up only the additional menus when skipStandard is set', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({
				skipStandard: true,
				additionalMenus: [{name: 'first', config: '123'}, {name: 'second', config: 'xyz'}]
			}));
			await underTest.init();
			expect(processMenuObject.calls.count()).toBe(2);
			expect(processMenuObject.calls.argsFor(0)).toEqual([{
				first: '123'
			}, menuBuilder, fakeRoot, jasmine.any(Function)]);
			expect(processMenuObject.calls.argsFor(1)).toEqual([{
				second: 'xyz'
			}, menuBuilder, fakeRoot, jasmine.any(Function)]);
		});
		it('includes the AI red-teaming pack by default and hides it when skipAiRedTeam is set', async () => {
			const aiConfig = {'AI / LLM Red-Teaming': {'Direct': 'probe'}};
			underTest = new ContextMenu(standardConfig, browserInterface, menuBuilder, processMenuObject, false, null, aiConfig);
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({}));
			await underTest.init();
			expect(processMenuObject.calls.count()).toBe(2);
			expect(processMenuObject.calls.argsFor(1)).toEqual([aiConfig, menuBuilder, fakeRoot, jasmine.any(Function)]);

			processMenuObject.calls.reset();
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({skipAiRedTeam: true}));
			await underTest.init();
			expect(processMenuObject.calls.count()).toBe(1);
			expect(processMenuObject.calls.argsFor(0)).toEqual([standardConfig, menuBuilder, fakeRoot, jasmine.any(Function)]);
		});
		it('filters hidden standard category packs when hiddenCategories is set', async () => {
			const multiStandard = {Lorems: 'a', Names: 'b', Numbers: 'c'};
			underTest = new ContextMenu(multiStandard, browserInterface, menuBuilder, processMenuObject);
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({
				hiddenCategories: ['Names']
			}));
			await underTest.init();
			expect(processMenuObject.calls.argsFor(0)[0]).toEqual({Lorems: 'a', Numbers: 'c'});
		});
	});
	describe('sync storage listener', () => {
		let listener, validChange, newRoot;
		beforeEach(async () => {
			validChange = {additionalMenus: [{name: 'a', config: {'b': 'c'}}]};
			newRoot = {newRoot: 'root'};
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({
				additionalMenus: [{name: 'first', config: '123'}, {name: 'second', config: 'xyz'}]
			}));
			await underTest.init();
			menuBuilder.rootMenu.and.returnValue(newRoot);
			listener = browserInterface.addStorageListener.calls.argsFor(0)[0];
			processMenuObject.calls.reset();
			menuBuilder.rootMenu.calls.reset();
		});
		it('clears all menu items', async () => {
			await listener(validChange);
			expect(menuBuilder.removeAll).toHaveBeenCalled();
		});
		it('does not re-create menus before the old menu is cleared', async () => {
			let callbackExecuted = false;
			menuBuilder.removeAll.and.callFake(() => {
				expect(menuBuilder.rootMenu).not.toHaveBeenCalled();
				expect(processMenuObject).not.toHaveBeenCalled();
				callbackExecuted = true;
				return new Promise(() => false);
			});
			listener({additionalMenus: [{name: 'a', config: {'b': 'c'}}]});
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(callbackExecuted).toBe(true);
		});
		it('sets up the new menus after clearing', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({
				additionalMenus: [
					{name: 'new1', config: {n1: 'v1'}},
					{name: 'new2', config: {n2: 'v2'}}
				]
			}));
			await listener();
			expect(processMenuObject.calls.count()).toBe(3);
			expect(processMenuObject.calls.argsFor(0)).toEqual([standardConfig, menuBuilder, newRoot, jasmine.any(Function)]);
			expect(processMenuObject.calls.argsFor(1)).toEqual([{
				new1: {n1: 'v1'}
			}, menuBuilder, newRoot, jasmine.any(Function)]);
			expect(processMenuObject.calls.argsFor(2)).toEqual([{
				new2: {n2: 'v2'}
			}, menuBuilder, newRoot, jasmine.any(Function)]);
		});
		it('sets up only the additional menus when skipStandard is set', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({
				skipStandard: true,
				additionalMenus: [
					{name: 'new1', config: {n1: 'v1'}},
					{name: 'new2', config: {n2: 'v2'}}
				]
			}));
			await listener();
			expect(processMenuObject.calls.count()).toBe(2);
			expect(processMenuObject.calls.argsFor(0)).toEqual([{
				new1: {n1: 'v1'}
			}, menuBuilder, newRoot, jasmine.any(Function)]);
			expect(processMenuObject.calls.argsFor(1)).toEqual([{
				new2: {n2: 'v2'}
			}, menuBuilder, newRoot, jasmine.any(Function)]);
		});

	});
	describe('click handler for menus', () => {
		let clickHandler;
		beforeEach(async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve());
			await underTest.init();
			clickHandler = processMenuObject.calls.argsFor(0)[3];
		});
		it('does nothing when the value is false -- but not empty string', () => {
			clickHandler(1, null);
			clickHandler(2, false);
			clickHandler(3, undefined);
			expect(browserInterface.executeScript).not.toHaveBeenCalled();
		});
		it('executes the script when the message is valid', async () => {
			let callbackExecuted = false;
			browserInterface.executeScript.and.callFake((tabId, url) => {
				expect(tabId).toEqual(1);
				expect(url).toEqual('inject-value.js');
				callbackExecuted = true;
				return new Promise(() => false);
			});
			clickHandler(1, 'something');
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(callbackExecuted).toBe(true);
		});
		it('does not send the message before the script executes', async () => {
			let callbackExecuted = false;
			browserInterface.executeScript.and.callFake(() => {
				expect(browserInterface.sendMessage).not.toHaveBeenCalled();
				callbackExecuted = true;
				return new Promise(() => false);
			});
			clickHandler(1, 'something');
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(callbackExecuted).toBe(true);
		});
		it('sends plain strings as a literal type object after the script executes', async () => {
			await clickHandler(1, 'something');
			expect(browserInterface.sendMessage).toHaveBeenCalledWith(1, {_type: 'literal', value: 'something'});
		});
		it('sends empty strings as a literal type object after the script executes', async () => {
			await clickHandler(1, '');
			expect(browserInterface.sendMessage).toHaveBeenCalledWith(1, {_type: 'literal', value: ''});
		});
		it('sends objects directly after the script executes', async () => {
			await clickHandler(1, {a: 'b'});
			expect(browserInterface.sendMessage).toHaveBeenCalledWith(1, {a: 'b'});
		});
		it('passes frameId to executeScript and sendMessage for cross-origin iframes', async () => {
			await clickHandler(1, '4242', {title: 'Visa', pageUrl: 'https://shop.example', frameUrl: 'https://js.stripe.com', frameId: 99});
			expect(browserInterface.executeScript).toHaveBeenCalledWith(1, 'inject-value.js', 99);
			expect(browserInterface.sendMessage).toHaveBeenCalledWith(1, {_type: 'literal', value: '4242'}, 99);
		});
	});
	describe('MV3 cold-wake hydration and mode persistence', () => {
		it('hydrates handlers and restores persisted mode without calling removeAll', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({}));
			browserInterface.getModeAsync = jasmine.createSpy('getModeAsync').and.returnValue(Promise.resolve('copy'));
			browserInterface.copyToClipboard = jasmine.createSpy('copyToClipboard').and.returnValue(Promise.resolve());
			menuBuilder.setCreateMenus = jasmine.createSpy('setCreateMenus');
			menuBuilder.resetState = jasmine.createSpy('resetState');
			menuBuilder.whenReady = jasmine.createSpy('whenReady').and.callFake(p => p);
			underTest = new ContextMenu(standardConfig, browserInterface, menuBuilder, processMenuObject, false);
			await underTest.hydrate();
			expect(menuBuilder.removeAll).not.toHaveBeenCalled();
			expect(menuBuilder.setCreateMenus).toHaveBeenCalledWith(false);
			expect(menuBuilder.setCreateMenus).toHaveBeenCalledWith(true);
			const clickHandler = processMenuObject.calls.argsFor(0)[3];
			await clickHandler(3, 'hello', {title: 'Test'});
			expect(browserInterface.copyToClipboard).toHaveBeenCalledWith('hello');
			expect(browserInterface.executeScript).not.toHaveBeenCalled();
		});
		it('persists mode changes and exposes Copy to clipboard even when pasteSupported is false', async () => {
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve({}));
			browserInterface.saveMode = jasmine.createSpy('saveMode').and.returnValue(Promise.resolve());
			browserInterface.requestPermissions = jasmine.createSpy('requestPermissions').and.returnValue(Promise.resolve());
			underTest = new ContextMenu(standardConfig, browserInterface, menuBuilder, processMenuObject, false);
			await underTest.init();
			const copyChoiceCall = menuBuilder.choice.calls.allArgs().find(args => args[0] === 'Copy to clipboard');
			expect(copyChoiceCall).toBeDefined();
			await copyChoiceCall[2]();
			expect(browserInterface.requestPermissions).toHaveBeenCalledWith(['clipboardWrite']);
			expect(browserInterface.saveMode).toHaveBeenCalledWith('copy');
		});
		it('serializes concurrent hydrate() and init() calls so createMenus never interleaves', async () => {
			let resolveFirstOptions;
			const order = [];
			browserInterface.getOptionsAsync.and.callFake(() => {
				if (!resolveFirstOptions) {
					return new Promise(resolve => resolveFirstOptions = resolve);
				}
				return Promise.resolve({});
			});
			menuBuilder.setCreateMenus = jasmine.createSpy('setCreateMenus').and.callFake(v => order.push(`create:${v}`));
			menuBuilder.resetState = jasmine.createSpy('resetState');
			menuBuilder.removeAll.and.callFake(() => {
				order.push('removeAll');
				return Promise.resolve();
			});
			underTest = new ContextMenu(standardConfig, browserInterface, menuBuilder, processMenuObject, false);
			const p1 = underTest.hydrate();
			const p2 = underTest.init();
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(menuBuilder.removeAll).not.toHaveBeenCalled();
			resolveFirstOptions({});
			await Promise.all([p1, p2]);
			expect(order).toEqual(['create:false', 'create:true', 'removeAll']);
		});
	});
	describe('session log', () => {
		let clickHandler, sessionLog;
		const clickInfo = {title: 'Welsh', pageUrl: 'https://example.com/form', frameUrl: 'https://example.com/form'},
			field = {tag: 'input', type: 'text', name: 'city', id: '', label: 'City', inShadowDom: false};
		beforeEach(async () => {
			sessionLog = jasmine.createSpyObj('sessionLog', ['record']);
			sessionLog.record.and.returnValue(Promise.resolve(true));
			underTest = new ContextMenu(standardConfig, browserInterface, menuBuilder, processMenuObject, false, sessionLog);
			browserInterface.getOptionsAsync.and.returnValue(Promise.resolve());
			await underTest.init();
			clickHandler = processMenuObject.calls.argsFor(0)[3];
		});
		it('records the value, page, menu item, mode and the field that received it', async () => {
			browserInterface.sendMessage.and.returnValue(Promise.resolve(field));
			await clickHandler(1, 'Llanfair', clickInfo);
			expect(sessionLog.record).toHaveBeenCalledWith({
				menu: 'Welsh',
				pageUrl: 'https://example.com/form',
				frameUrl: 'https://example.com/form',
				mode: 'inject',
				value: 'Llanfair',
				field: field
			});
		});
		it('records the generated value for size requests', async () => {
			await clickHandler(1, {_type: 'size', size: '5', template: 'ab'}, clickInfo);
			expect(sessionLog.record.calls.mostRecent().args[0].value).toBe('ababa');
		});
		it('records only after the value has been injected', async () => {
			let resolveSend;
			browserInterface.sendMessage.and.returnValue(new Promise(resolve => resolveSend = resolve));
			const result = clickHandler(1, 'x', clickInfo);
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(sessionLog.record).not.toHaveBeenCalled();
			resolveSend(field);
			await result;
			expect(sessionLog.record).toHaveBeenCalled();
		});
		it('does not record when nothing was clicked', async () => {
			await clickHandler(1, null, clickInfo);
			expect(sessionLog.record).not.toHaveBeenCalled();
		});
		it('does not fail the click when the log cannot be written', async () => {
			sessionLog.record.and.returnValue(Promise.reject(new Error('quota')));
			spyOn(console, 'warn');
			await expectAsync(clickHandler(1, 'x', clickInfo)).toBeResolved();
			expect(console.warn).toHaveBeenCalled();
		});
		it('resolves dynamic generators once so page injection and session log match exactly', async () => {
			browserInterface.sendMessage.and.returnValue(Promise.resolve(field));
			await clickHandler(1, { _type: 'uuid' }, clickInfo);
			const sent = browserInterface.sendMessage.calls.mostRecent().args[1];
			expect(sent._type).toBe('literal');
			expect(sessionLog.record.calls.mostRecent().args[0].value).toBe(sent.value);
		});
		it('records exact fieldBoundary value returned from inject-value.js', async () => {
			browserInterface.sendMessage.and.returnValue(Promise.resolve({ field: field, value: 'aaaaa' }));
			await clickHandler(1, { _type: 'fieldBoundary', boundary: 'maxLength' }, clickInfo);
			expect(sessionLog.record.calls.mostRecent().args[0].value).toBe('aaaaa');
			expect(sessionLog.record.calls.mostRecent().args[0].field).toEqual(field);
		});


	});
});
