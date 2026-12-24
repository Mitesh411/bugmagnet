import { ChromeBrowserInterface } from '../lib/chrome-browser-interface.js';
import { initConfigWidget } from '../lib/init-config-widget.js';
import { initSessionLogWidget } from '../lib/init-session-log-widget.js';
import { SessionLog } from '../lib/session-log.js';
import { loadAiConfig } from '../lib/ai-provider.js';
import { initAiSettingsWidget } from '../lib/init-ai-settings-widget.js';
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
	};

document.addEventListener('DOMContentLoaded', () => {
	const sessionStorage = chrome.storage && chrome.storage.session ? chrome.storage.session : null,
		browserInterface = new ChromeBrowserInterface(chrome);
	initConfigWidget(document.getElementById('main'), browserInterface, STANDARD_CATEGORIES);
	initSessionLogWidget(
		document.getElementById('session-log'),
		new SessionLog(chrome.storage.local),
		download,
		null,
		copyText,
		() => loadAiConfig(chrome.storage.local, sessionStorage)
	);
	initAiSettingsWidget(document.getElementById('ai-settings'), browserInterface, chrome.storage.local, sessionStorage);
});
