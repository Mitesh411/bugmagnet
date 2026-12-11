export function ChromeMenuBuilder(chrome) {
	let itemValues = {},
		itemHandlers = {},
		itemTitles = {},
		menuIdCounter = 0,
		createMenus = true,
		isReady = true,
		readyPromise = Promise.resolve();
	const instance = this,
		contexts = ['editable'],
		getNextId = () => `menu-${menuIdCounter++}`,
		dispatchClick = function (info, tab) {
			const itemId = info && info.menuItemId;
			if (itemHandlers[itemId]) {
				const clickInfo = {
					title: itemTitles[itemId],
					pageUrl: info.pageUrl,
					frameUrl: info.frameUrl
				};
				if (typeof info.frameId === 'number') {
					clickInfo.frameId = info.frameId;
				}
				itemHandlers[itemId](tab && tab.id, itemValues[itemId], clickInfo);
			}
		};
	instance.setCreateMenus = function (enabled) {
		createMenus = !!enabled;
	};
	instance.resetState = function () {
		itemValues = {};
		itemHandlers = {};
		itemTitles = {};
		menuIdCounter = 0;
	};
	instance.whenReady = function (promise) {
		isReady = false;
		const current = Promise.resolve(promise).then(() => {
			if (readyPromise === current) {
				isReady = true;
			}
		}, () => {
			if (readyPromise === current) {
				isReady = true;
			}
		});
		readyPromise = current;
		return current;
	};
	instance.rootMenu = function (title) {
		const id = getNextId();
		return createMenus ? chrome.contextMenus.create({id, 'title': title, 'contexts': contexts}) : id;
	};
	instance.subMenu = function (title, parentMenu) {
		const id = getNextId();
		return createMenus ? chrome.contextMenus.create({id, 'title': title, 'parentId': parentMenu, 'contexts': contexts}) : id;
	};
	instance.separator = function (parentMenu) {
		const id = getNextId();
		return createMenus ? chrome.contextMenus.create({id, 'type': 'separator', 'parentId': parentMenu, 'contexts': contexts}) : id;
	};
	instance.menuItem = function (title, parentMenu, clickHandler, value) {
		const id = getNextId();
		if (createMenus) {
			chrome.contextMenus.create({id, 'title': title, 'parentId': parentMenu, 'contexts': contexts});
		}
		itemValues[id] = value;
		itemHandlers[id] = clickHandler;
		itemTitles[id] = title;
		return id;
	};
	instance.choice = function (title, parentMenu, clickHandler, value) {
		const id = getNextId();
		if (createMenus) {
			chrome.contextMenus.create({id, type: 'radio', checked: value, title: title, parentId: parentMenu, 'contexts': contexts});
		}
		itemHandlers[id] = clickHandler;
		return id;
	};
	instance.removeAll = function () {
		instance.resetState();
		return new Promise(resolve => chrome.contextMenus.removeAll(resolve));
	};
	chrome.contextMenus.onClicked.addListener((info, tab) => {
		if (isReady) {
			dispatchClick(info, tab);
		} else {
			readyPromise.then(() => dispatchClick(info, tab));
		}
	});
	instance.selectChoice = function (menuId) {
		return chrome.contextMenus.update(menuId, {checked: true});
	};
};
