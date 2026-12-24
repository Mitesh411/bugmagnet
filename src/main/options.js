import { ChromeBrowserInterface, callChromeApi } from '../lib/chrome-browser-interface.js';
import { initConfigWidget } from '../lib/init-config-widget.js';
import { initSessionLogWidget } from '../lib/init-session-log-widget.js';
import { SessionLog } from '../lib/session-log.js';
import { loadAiConfig, saveAiConfig, validateAiEndpoint } from '../lib/ai-provider.js';
import { STANDARD_CATEGORIES } from '../lib/standard-categories.js';

const download = function (fileName, mimeType, text) {
		const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` })),
			link = document.createElement('a');
		link.href = url;
		link.download = fileName;
		document.body.appendChild(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	},
	copyText = function (text) {
		if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
			return navigator.clipboard.writeText(text);
		}
		return Promise.reject(new Error('Clipboard unavailable'));
	},
	requestOriginPermission = function (originPattern) {
		if (!originPattern || !chrome.permissions || typeof chrome.permissions.request !== 'function') {
			return Promise.resolve(true);
		}
		return callChromeApi(chrome, chrome.permissions, 'request', [{ origins: [originPattern] }])
			.then(granted => !!granted)
			.catch(() => false);
	},
	initAiSettings = function (container, localStorage, sessionStorage) {
		if (!container) {
			return;
		}
		const providerEl = container.querySelector('[role=ai-provider]'),
			endpointEl = container.querySelector('[role=ai-endpoint]'),
			modelEl = container.querySelector('[role=ai-model]'),
			apiKeyEl = container.querySelector('[role=ai-api-key]'),
			persistKeyEl = container.querySelector('[role=ai-persist-key]'),
			confirmSendEl = container.querySelector('[role=ai-confirm-send]'),
			statusEl = container.querySelector('[role=ai-status]'),
			saveBtn = container.querySelector('[role=ai-save]');
		loadAiConfig(localStorage, sessionStorage).then((cfg) => {
			if (providerEl) {
				providerEl.value = cfg.provider;
			}
			if (endpointEl) {
				endpointEl.value = cfg.endpoint;
			}
			if (modelEl) {
				modelEl.value = cfg.model;
			}
			if (apiKeyEl) {
				apiKeyEl.value = cfg.apiKey;
			}
			if (persistKeyEl) {
				persistKeyEl.checked = !!cfg.persistApiKey;
			}
			if (confirmSendEl) {
				confirmSendEl.checked = cfg.confirmExternalSend !== false;
			}
		});
		if (saveBtn) {
			saveBtn.addEventListener('click', (e) => {
				e.preventDefault();
				const nextCfg = {
						provider: providerEl && providerEl.value,
						endpoint: endpointEl && endpointEl.value,
						model: modelEl && modelEl.value,
						apiKey: apiKeyEl && apiKeyEl.value,
						persistApiKey: !!(persistKeyEl && persistKeyEl.checked),
						confirmExternalSend: confirmSendEl ? !!confirmSendEl.checked : true
					},
					validation = validateAiEndpoint(nextCfg.provider, nextCfg.endpoint);
				if (!validation.valid) {
					if (statusEl) {
						statusEl.textContent = validation.error;
					}
					return;
				}
				requestOriginPermission(validation.origin).then((granted) => {
					if (!granted) {
						throw new Error('Host permission was denied for this AI endpoint');
					}
					return saveAiConfig(localStorage, nextCfg, sessionStorage);
				}).then(() => {
					if (statusEl) {
						statusEl.textContent = nextCfg.persistApiKey
							? 'AI settings saved locally.'
							: 'AI settings saved (API key kept for this browser session only).';
					}
				}).catch((err) => {
					if (statusEl) {
						statusEl.textContent = (err && err.message) || String(err);
					}
				});
			});
		}
	};

document.addEventListener('DOMContentLoaded', () => {
	const sessionStorage = chrome.storage && chrome.storage.session ? chrome.storage.session : null;
	initConfigWidget(document.getElementById('main'), new ChromeBrowserInterface(chrome), STANDARD_CATEGORIES);
	initSessionLogWidget(
		document.getElementById('session-log'),
		new SessionLog(chrome.storage.local),
		download,
		null,
		copyText,
		() => loadAiConfig(chrome.storage.local, sessionStorage)
	);
	initAiSettings(document.getElementById('ai-settings'), chrome.storage.local, sessionStorage);
});
