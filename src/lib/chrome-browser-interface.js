import { isLoopbackUrl, loadAiConfig, toOriginPattern } from './ai-provider.js';
import { readBoundedText } from './bounded-response.js';

export const OPERATIONAL_MODE_KEY = 'operationalMode',
	REMOTE_FETCH_TIMEOUT_MS = 15000,
	MAX_REMOTE_CONFIG_BYTES = 262144;

// Calls a chrome.* API that may take a callback (older Firefox bindings) or return a
// Promise (MV3), reading lastError from the injected `chromeApi`, never the global.
export function callChromeApi(chromeApi, target, method, args) {
	return new Promise((resolve, reject) => {
		let settled = false;
		const settle = (fn, value) => {
			if (!settled) {
				settled = true;
				fn(value);
			}
		};
		try {
			const maybePromise = target[method](...(args || []), (result) => {
				const lastError = chromeApi && chromeApi.runtime && chromeApi.runtime.lastError;
				if (lastError) {
					settle(reject, new Error(lastError.message || String(lastError)));
				} else {
					settle(resolve, result);
				}
			});
			if (maybePromise && typeof maybePromise.then === 'function') {
				maybePromise.then(value => settle(resolve, value), err => settle(reject, err));
			}
		} catch (e) {
			settle(reject, e);
		}
	});
}

export function ChromeBrowserInterface(chrome) {
	const instance = this,
		hasLocal = !!(chrome.storage && chrome.storage.local),
		storageCall = (area, method, arg) => callChromeApi(chrome, area, method, [arg]),
		resolveTargetTab = function (tabId) {
			if (typeof tabId === 'number') {
				return Promise.resolve(tabId);
			}
			return callChromeApi(chrome, chrome.tabs, 'query', [{ active: true, currentWindow: true }])
				.then(tabs => (tabs && tabs[0] ? tabs[0].id : null));
		},
		requestPermissionSet = function (request) {
			if (!chrome.permissions || typeof chrome.permissions.request !== 'function') {
				return Promise.resolve(true);
			}
			return callChromeApi(chrome, chrome.permissions, 'request', [request]).then(granted => !!granted);
		};
	// Store large custom menu configs in storage.local (10 MB+) to avoid storage.sync's
	// 8 KB per-item quota cliff, while keeping lightweight flags in storage.sync.
	instance.saveOptions = function (options) {
		const source = options || {},
			syncOptions = {},
			tasks = [];
		Object.keys(source).forEach((key) => {
			if (key !== 'additionalMenus') {
				syncOptions[key] = source[key];
			}
		});
		if (hasLocal && Object.prototype.hasOwnProperty.call(source, 'additionalMenus')) {
			tasks.push(storageCall(chrome.storage.local, 'set', { additionalMenus: source.additionalMenus }));
			if (chrome.storage.sync && typeof chrome.storage.sync.remove === 'function') {
				tasks.push(storageCall(chrome.storage.sync, 'remove', 'additionalMenus').catch(() => {}));
			}
		} else if (Object.prototype.hasOwnProperty.call(source, 'additionalMenus')) {
			syncOptions.additionalMenus = source.additionalMenus;
		}
		if (Object.keys(syncOptions).length) {
			tasks.push(storageCall(chrome.storage.sync, 'set', syncOptions));
		}
		return Promise.all(tasks);
	};
	instance.getOptionsAsync = function () {
		const syncRead = storageCall(chrome.storage.sync, 'get', null).then(res => res || {}),
			localRead = hasLocal
				? storageCall(chrome.storage.local, 'get', 'additionalMenus').then(res => res || {}).catch(() => ({}))
				: Promise.resolve({});
		return Promise.all([syncRead, localRead]).then(([syncOpts, localOpts]) => {
			const merged = Object.assign({}, syncOpts);
			if (Array.isArray(localOpts.additionalMenus)) {
				merged.additionalMenus = localOpts.additionalMenus;
			}
			return merged;
		});
	};
	instance.saveMode = function (mode) {
		if (!hasLocal) {
			return Promise.resolve();
		}
		return storageCall(chrome.storage.local, 'set', { [OPERATIONAL_MODE_KEY]: mode });
	};
	instance.getModeAsync = function () {
		if (!hasLocal) {
			return Promise.resolve(null);
		}
		return storageCall(chrome.storage.local, 'get', OPERATIONAL_MODE_KEY)
			.then(result => (result && result[OPERATIONAL_MODE_KEY]) || null)
			.catch(() => null);
	};
	instance.getAiConfigAsync = function () {
		const sessionArea = (chrome.storage && chrome.storage.session) || null;
		return loadAiConfig(hasLocal ? chrome.storage.local : null, sessionArea);
	};
	instance.openSettings = function () {
		if (chrome.runtime.openOptionsPage) {
			chrome.runtime.openOptionsPage();
		} else {
			chrome.tabs.create({ url: chrome.runtime.getURL('options.html') });
		}
	};
	instance.openUrl = function (url) {
		chrome.tabs.create({ url: url });
	};
	instance.addStorageListener = function (listener) {
		chrome.storage.onChanged.addListener((changes, areaName) => {
			if (areaName === 'sync' || (areaName === 'local' && changes && Object.prototype.hasOwnProperty.call(changes, 'additionalMenus'))) {
				listener(changes);
			}
		});
	};
	instance.getRemoteFile = function (url, limits) {
		const opts = limits || {},
			timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : REMOTE_FETCH_TIMEOUT_MS,
			maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : MAX_REMOTE_CONFIG_BYTES,
			doFetch = opts.fetchImpl || fetch;
		if (typeof url !== 'string' || (!/^https:\/\//i.test(url.trim()) && !isLoopbackUrl(url))) {
			return Promise.reject(new Error('Remote URL must use https:// (or http://localhost)'));
		}
		{
			const controller = typeof AbortController === 'function' ? new AbortController() : null,
				timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null,
				fetchOpts = { mode: 'cors' };
			if (controller) {
				fetchOpts.signal = controller.signal;
			}
			return Promise.resolve(doFetch(url, fetchOpts)).then((response) => {
				if (!response.ok) {
					throw new Error('Network error reading the remote URL');
				}
				return readBoundedText(response, maxBytes, 'Remote configuration');
			}).finally(() => {
				if (timer) {
					clearTimeout(timer);
				}
			});
		}
	};
	instance.closeWindow = function () {
		window.close();
	};
	instance.readFile = function (fileInfo) {
		return new Promise((resolve, reject) => {
			const oFReader = new FileReader();
			oFReader.onload = function (oFREvent) {
				try {
					resolve(oFREvent.target.result);
				} catch (e) {
					reject(e);
				}
			};
			oFReader.onerror = reject;
			oFReader.readAsText(fileInfo, 'UTF-8');
		});
	};
	instance.executeScript = function (tabId, source, frameId) {
		const target = typeof frameId === 'number'
			? { tabId: tabId, frameIds: [frameId] }
			: { tabId: tabId };
		return chrome.scripting.executeScript({
			target: target,
			files: [source]
		});
	};
	instance.sendMessage = function (tabId, message, frameId) {
		if (typeof frameId === 'number') {
			return chrome.tabs.sendMessage(tabId, message, { frameId: frameId });
		}
		return chrome.tabs.sendMessage(tabId, message);
	};

	instance.requestPermissions = function (permissionsArray) {
		return requestPermissionSet({ permissions: permissionsArray }).then((granted) => {
			if (!granted) {
				throw new Error('Permission denied');
			}
		});
	};
	instance.requestOriginPermission = function (url) {
		let originPattern;
		try {
			originPattern = toOriginPattern(url);
		} catch (e) {
			return Promise.reject(new Error('Invalid remote URL'));
		}
		return requestPermissionSet({ origins: [originPattern] }).then((granted) => {
			if (!granted) {
				throw new Error('Host permission denied for remote URL');
			}
		});
	};
	// Never rejects: failing to drop an optional permission must not break mode switching.
	instance.removePermissions = function (permissionsArray) {
		if (!chrome.permissions || typeof chrome.permissions.remove !== 'function') {
			return Promise.resolve(false);
		}
		return callChromeApi(chrome, chrome.permissions, 'remove', [{ permissions: permissionsArray }])
			.then(removed => !!removed)
			.catch(() => false);
	};
	instance.copyToClipboard = function (text, tabId, frameId) {
		return resolveTargetTab(tabId).then((resolvedTabId) => {
			if (typeof resolvedTabId !== 'number') {
				return;
			}
			const target = typeof frameId === 'number'
				? { tabId: resolvedTabId, frameIds: [frameId] }
				: { tabId: resolvedTabId };
			return chrome.scripting.executeScript({
				target: target,
				func: (textToCopy) => {
					const fallbackCopy = function () {
						const handler = function (e) {
							e.clipboardData.setData('text/plain', textToCopy);
							e.preventDefault();
						};
						document.addEventListener('copy', handler);
						document.execCommand('copy');
						document.removeEventListener('copy', handler);
					};
					if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
						return navigator.clipboard.writeText(textToCopy).catch(fallbackCopy);
					}
					fallbackCopy();
				},
				args: [text]
			});
		});
	};
	// Reads the focused field's length and range attributes (never its value), so
	// fieldBoundary values can be resolved in Copy and Paste modes.
	instance.readFieldConstraints = function (tabId, frameId) {
		return resolveTargetTab(tabId).then((resolvedTabId) => {
			if (typeof resolvedTabId !== 'number') {
				return null;
			}
			const target = typeof frameId === 'number'
				? { tabId: resolvedTabId, frameIds: [frameId] }
				: { tabId: resolvedTabId };
			return chrome.scripting.executeScript({
				target: target,
				func: () => {
					let element = document.activeElement;
					while (element && ((element.shadowRoot && element.shadowRoot.activeElement) || (element.contentDocument && element.contentDocument.activeElement))) {
						element = (element.shadowRoot && element.shadowRoot.activeElement) || element.contentDocument.activeElement;
					}
					if (!element || typeof element.getAttribute !== 'function') {
						return null;
					}
					const num = (attr, minValid) => {
						if (!element.hasAttribute(attr)) {
							return null;
						}
						const parsed = Number(element.getAttribute(attr));
						return Number.isFinite(parsed) && (typeof minValid !== 'number' || parsed >= minValid) ? parsed : null;
					};
					return {
						type: element.getAttribute('type') || '',
						maxLength: num('maxlength', 0),
						minLength: num('minlength', 0),
						min: num('min'),
						max: num('max'),
						step: num('step')
					};
				}
			}).then(results => (results && results[0] && results[0].result) || null);
		});
	};
	// Non-intrusive, self-dismissing Shadow DOM toast instead of page-blocking alert().
	instance.showMessage = function (text, tabId) {
		return resolveTargetTab(tabId).then((resolvedTabId) => {
			if (typeof resolvedTabId !== 'number') {
				return;
			}
			return chrome.scripting.executeScript({
				target: { tabId: resolvedTabId },
				func: (message) => {
					const host = document.createElement('div'),
						shadow = host.attachShadow({ mode: 'closed' }),
						toast = document.createElement('div');
					host.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:2147483647;pointer-events:none;';
					toast.setAttribute('role', 'status');
					toast.setAttribute('aria-live', 'polite');
					toast.textContent = `Bug Magnet: ${message}`;
					toast.style.cssText = 'background:#1f2937;color:#fff;padding:10px 14px;border-radius:6px;font:13px/1.4 system-ui,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,0.25);max-width:320px;';
					shadow.appendChild(toast);
					(document.body || document.documentElement).appendChild(host);
					setTimeout(() => host.remove(), 3500);
				},
				args: [text]
			});
		});
	};
};

