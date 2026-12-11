import { ChromeBrowserInterface } from '../lib/chrome-browser-interface.js';
import { initConfigWidget } from '../lib/init-config-widget.js';
import { initSessionLogWidget } from '../lib/init-session-log-widget.js';
import { SessionLog } from '../lib/session-log.js';
import { loadAiConfig, saveAiConfig } from '../lib/ai-provider.js';
import standardConfig from '../../template/config.json';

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
	initAiSettings = function (container, storage) {
		if (!container) {
			return;
		}
		const providerEl = container.querySelector('[role=ai-provider]'),
			endpointEl = container.querySelector('[role=ai-endpoint]'),
			modelEl = container.querySelector('[role=ai-model]'),
			apiKeyEl = container.querySelector('[role=ai-api-key]'),
			statusEl = container.querySelector('[role=ai-status]'),
			saveBtn = container.querySelector('[role=ai-save]');
		loadAiConfig(storage).then((cfg) => {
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
		});
		if (saveBtn) {
			saveBtn.addEventListener('click', (e) => {
				e.preventDefault();
				saveAiConfig(storage, {
					provider: providerEl && providerEl.value,
					endpoint: endpointEl && endpointEl.value,
					model: modelEl && modelEl.value,
					apiKey: apiKeyEl && apiKeyEl.value
				}).then(() => {
					if (statusEl) {
						statusEl.textContent = 'AI settings saved locally.';
					}
				});
			});
		}
	};

document.addEventListener('DOMContentLoaded', () => {
	initConfigWidget(document.getElementById('main'), new ChromeBrowserInterface(chrome), Object.keys(standardConfig));
	initSessionLogWidget(
		document.getElementById('session-log'),
		new SessionLog(chrome.storage.local),
		download,
		null,
		copyText,
		() => loadAiConfig(chrome.storage.local)
	);
	initAiSettings(document.getElementById('ai-settings'), chrome.storage.local);
});
