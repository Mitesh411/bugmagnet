// Validates and sanitizes Bug Magnet custom menu configurations to prevent
// prototype pollution, null-leaf crashes, and oversized context menu DoS.
export const MAX_CONFIG_DEPTH = 6,
	MAX_CONFIG_ITEMS = 500,
	MAX_CONFIG_BYTES = 262144,
	MAX_PACK_NAME_LENGTH = 100,
	UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeDescriptor(obj) {
	const clean = {};
	Object.keys(obj).forEach((key) => {
		if (UNSAFE_KEYS.has(key)) {
			throw new Error(`Unsafe key "${key}" is not allowed`);
		}
		const val = obj[key];
		if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
			clean[key] = val;
		} else {
			throw new Error(`Unsupported generator parameter type for "${key}"`);
		}
	});
	if (typeof clean._type !== 'string' || !clean._type.trim()) {
		throw new Error('Generator "_type" must be a non-empty string');
	}
	return clean;
}

export function validateMenuConfig(config, limits) {
	const opts = limits || {},
		maxDepth = opts.maxDepth || MAX_CONFIG_DEPTH,
		maxItems = opts.maxItems || MAX_CONFIG_ITEMS,
		maxBytes = opts.maxBytes || MAX_CONFIG_BYTES,
		walk = function (node, depth) {
			if (depth > maxDepth) {
				throw new Error(`Configuration exceeds maximum nesting depth of ${maxDepth}`);
			}
			if (Array.isArray(node)) {
				return node.map((item) => {
					if (typeof item === 'string') {
						itemCount++;
						if (itemCount > maxItems) {
							throw new Error(`Configuration exceeds maximum of ${maxItems} menu items`);
						}
						return item;
					}
					if (isPlainObject(item) && Object.prototype.hasOwnProperty.call(item, '_type')) {
						itemCount++;
						if (itemCount > maxItems) {
							throw new Error(`Configuration exceeds maximum of ${maxItems} menu items`);
						}
						return sanitizeDescriptor(item);
					}
					throw new Error('Array menu entries must be strings or generator descriptors');
				});
			}
			if (!isPlainObject(node)) {
				throw new Error('Menu nodes must be objects, arrays, or strings');
			}
			const clean = {};
			Object.keys(node).forEach((key) => {
				if (UNSAFE_KEYS.has(key)) {
					throw new Error(`Unsafe key "${key}" is not allowed`);
				}
				const value = node[key];
				if (typeof value === 'string') {
					itemCount++;
					if (itemCount > maxItems) {
						throw new Error(`Configuration exceeds maximum of ${maxItems} menu items`);
					}
					clean[key] = value;
				} else if (isPlainObject(value) && Object.prototype.hasOwnProperty.call(value, '_type')) {
					itemCount++;
					if (itemCount > maxItems) {
						throw new Error(`Configuration exceeds maximum of ${maxItems} menu items`);
					}
					clean[key] = sanitizeDescriptor(value);
				} else if (value !== null && typeof value === 'object') {
					clean[key] = walk(value, depth + 1);
				} else {
					throw new Error(`Invalid menu value for "${key}" (null and unsupported primitives are not allowed)`);
				}
			});
			return clean;
		};
	let itemCount = 0;

	if (!config || typeof config !== 'object') {
		return { valid: false, error: 'Configuration must be a JSON object or array' };
	}
	try {
		const serialized = JSON.stringify(config);
		if (!serialized || serialized.length > maxBytes) {
			return { valid: false, error: `Configuration exceeds maximum size of ${maxBytes} bytes` };
		}
	} catch (e) {
		return { valid: false, error: 'Configuration could not be serialized' };
	}

	try {
		return { valid: true, sanitized: walk(config, 0) };
	} catch (e) {
		return { valid: false, error: (e && e.message) || 'Invalid configuration' };
	}
}

export function handleSaveCustomPackMessage(message, sender, sendResponse, browserInterface, runtimeId) {
	if (!message || message.action !== 'saveCustomPack') {
		return false;
	}
	const reply = typeof sendResponse === 'function' ? sendResponse : () => {};
	if (!sender || !runtimeId || sender.id !== runtimeId) {
		reply({ ok: false, error: 'Unauthorized sender' });
		return false;
	}
	{
		const name = typeof message.name === 'string' ? message.name.trim() : '',
			checked = validateMenuConfig(message.config);
		if (!name || name.length > MAX_PACK_NAME_LENGTH) {
			reply({ ok: false, error: 'Invalid pack name' });
			return false;
		}
		if (!checked.valid) {
			reply({ ok: false, error: checked.error });
			return false;
		}
		Promise.resolve(browserInterface.getOptionsAsync())
			.then((opts) => {
				const existing = (opts && Array.isArray(opts.additionalMenus)) ? opts.additionalMenus.slice() : [];
				existing.push({ name: name, source: 'Smart Field Pack', config: checked.sanitized });
				return browserInterface.saveOptions(Object.assign({}, opts, { additionalMenus: existing }));
			})
			.then(() => reply({ ok: true }))
			.catch((e) => reply({ ok: false, error: (e && e.message) || 'Could not save pack' }));
		return true;
	}
}

export function handleRecordSmartInjectionMessage(message, sender, sendResponse, sessionLog, runtimeId) {
	if (!message || message.action !== 'recordSmartInjection') {
		return false;
	}
	const reply = typeof sendResponse === 'function' ? sendResponse : () => {};
	if (!sender || !runtimeId || sender.id !== runtimeId) {
		reply({ ok: false, error: 'Unauthorized sender' });
		return false;
	}
	if (!sessionLog || typeof sessionLog.record !== 'function') {
		reply({ ok: false, error: 'Session log unavailable' });
		return false;
	}
	{
		const pageUrl = (sender.tab && sender.tab.url) || (typeof message.pageUrl === 'string' ? message.pageUrl : ''),
			frameUrl = sender.url || '',
			menu = typeof message.menu === 'string' ? message.menu.slice(0, 200) : 'Smart Edge Cases',
			value = typeof message.value === 'string' ? message.value : '',
			field = (message.field && typeof message.field === 'object') ? message.field : null;
		Promise.resolve(sessionLog.record({
			menu,
			pageUrl,
			frameUrl,
			mode: 'inject',
			value,
			field
		}))
			.then(() => reply({ ok: true }))
			.catch((e) => reply({ ok: false, error: (e && e.message) || 'Could not record session log' }));
		return true;
	}
}
