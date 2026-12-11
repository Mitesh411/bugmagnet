import { FakeChromeApi } from './utils/fake-chrome-api.js';
import { ChromeMenuBuilder } from '../src/lib/chrome-menu-builder.js';

describe('BugMagnet.ChromeMenuBuilder', () => {
	let underTest, chrome, index = 0, clickHandler;
	const lastMenu = function () {
		return chrome.contextMenus.create.calls.argsFor(0)[0];
	};
	beforeEach(() => {
		chrome = new FakeChromeApi();
		chrome.contextMenus.create.and.callFake(() => index++);
		underTest = new ChromeMenuBuilder(chrome);
		clickHandler = chrome.contextMenus.onClicked.addListener.calls.mostRecent().args[0];
	});
	describe('rootMenu', () => {
		it('creates a menu item without a parent', () => {
			underTest.rootMenu('test me');
			expect(chrome.contextMenus.create.calls.count()).toBe(1);
			const result = lastMenu();
			expect(result.contexts).toEqual(['editable']);
			expect(result.title).toBe('test me');
			expect(result.parentId).toBeFalsy();
			expect(result.onclick).toBeUndefined();
		});
	});
	describe('subMenu', () => {
		it('creates a menu item with a parent', () => {
			underTest.subMenu('test me', 'root');
			expect(chrome.contextMenus.create.calls.count()).toBe(1);
			const result = lastMenu();
			expect(result.contexts).toEqual(['editable']);
			expect(result.title).toBe('test me');
			expect(result.parentId).toBe('root');
			expect(result.onclick).toBeUndefined();
		});
	});
	describe('separator', () => {
		it('creates a separator under a parent', () => {
			underTest.separator('root');
			expect(chrome.contextMenus.create.calls.count()).toBe(1);
			const result = lastMenu();
			expect(result.contexts).toEqual(['editable']);
			expect(result.parentId).toBe('root');
			expect(result.type).toBe('separator');
		});
	});
	describe('menuItem', () => {
		it('creates a clickable menu item without a click handler', () => {
			underTest.menuItem('test me', 'root', 'some value');
			expect(chrome.contextMenus.create.calls.count()).toBe(1);
			const result = lastMenu();
			expect(result.contexts).toEqual(['editable']);
			expect(result.title).toBe('test me');
			expect(result.parentId).toBe('root');
			expect(result.onclick).toBeUndefined();
		});
		it('passes the value to the click handler', () => {
			const onClick = jasmine.createSpy('click'),
				result = underTest.menuItem('test me', 'root', onClick, 'some value');

			clickHandler({menuItemId: result}, {id: 5});
			expect(onClick).toHaveBeenCalledWith(5, 'some value', jasmine.any(Object));
		});
		it('passes the item title and page details to the click handler', () => {
			const onClick = jasmine.createSpy('click'),
				result = underTest.menuItem('test me', 'root', onClick, 'some value');

			clickHandler({menuItemId: result, pageUrl: 'https://example.com/form', frameUrl: 'https://example.com/frame'}, {id: 5});
			expect(onClick).toHaveBeenCalledWith(5, 'some value', {
				title: 'test me',
				pageUrl: 'https://example.com/form',
				frameUrl: 'https://example.com/frame'
			});
		});
		it('executes the click handler even without a value', () => {
			const onClick = jasmine.createSpy('click'),
				result = underTest.menuItem('test me', 'root', onClick);
			clickHandler({menuItemId: result}, {id: 5});
			expect(onClick).toHaveBeenCalledWith(5, undefined, jasmine.any(Object));
		});
		it('forwards frameId when present for cross-origin iframe targeting', () => {
			const onClick = jasmine.createSpy('click'),
				result = underTest.menuItem('test me', 'root', onClick, 'some value');
			clickHandler({menuItemId: result, pageUrl: 'https://example.com', frameUrl: 'https://js.stripe.com/frame', frameId: 42}, {id: 5});
			expect(onClick).toHaveBeenCalledWith(5, 'some value', {
				title: 'test me',
				pageUrl: 'https://example.com',
				frameUrl: 'https://js.stripe.com/frame',
				frameId: 42
			});
		});
		it('queues cold-wake clicks until whenReady resolves instead of dropping them', async () => {
			let resolveReady;
			const onClick = jasmine.createSpy('click');
			underTest.whenReady(new Promise(resolve => resolveReady = resolve));
			// Click arrives before hydration registers menu-0
			clickHandler({menuItemId: 'menu-0', pageUrl: 'https://example.com'}, {id: 7});
			expect(onClick).not.toHaveBeenCalled();
			underTest.setCreateMenus(false);
			underTest.menuItem('hydrated item', 'root', onClick, 'hydrated-val');
			underTest.setCreateMenus(true);
			resolveReady();
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(chrome.contextMenus.create).not.toHaveBeenCalled();
			expect(onClick).toHaveBeenCalledWith(7, 'hydrated-val', jasmine.objectContaining({title: 'hydrated item'}));
		});
	});
});

