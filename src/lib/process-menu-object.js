const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function processMenuObject(configObject, menuBuilder, parentMenu, onClick) {
	const getTitle = function (key) {
		if (configObject instanceof Array) {
			return configObject[key];
		}
		return key;
	};
	if (!configObject || typeof (configObject) !== 'object') {
		return;
	}
	Object.keys(configObject).forEach((key) => {
		if (UNSAFE_KEYS.has(key)) {
			return;
		}
		const value = configObject[key],
			title = getTitle(key);
		let result;
		if (typeof (value) === 'string' || (value !== null && typeof (value) === 'object' && Object.prototype.hasOwnProperty.call(value, '_type'))) {
			menuBuilder.menuItem(title, parentMenu, onClick, value);
		} else if (value !== null && typeof (value) === 'object') {
			result = menuBuilder.subMenu(title, parentMenu);
			processMenuObject(value, menuBuilder, result, onClick);
		}
	});
}

