import { ContextMenu } from '../lib/context-menu.js';
import { ChromeMenuBuilder } from '../lib/chrome-menu-builder.js';
import { ChromeBrowserInterface } from '../lib/chrome-browser-interface.js';
import { processMenuObject } from '../lib/process-menu-object.js';
import { SessionLog } from '../lib/session-log.js';
import standardConfig from '../../template/config.json';
import aiRedTeamConfig from '../../template/ai-redteam-config.json';

const isFirefox = (typeof browser !== 'undefined'),
	browserInterface = new ChromeBrowserInterface(chrome),
	contextMenu = new ContextMenu(
		standardConfig,
		browserInterface,
		new ChromeMenuBuilder(chrome),
		processMenuObject,
		!isFirefox,
		new SessionLog(chrome.storage.local),
		aiRedTeamConfig
	);

// Hydrate in-memory click handlers and persisted mode immediately on MV3 worker wake
// without tearing down Chrome's persisted context menus.
contextMenu.hydrate();

if (chrome.runtime && chrome.runtime.onInstalled) {
	chrome.runtime.onInstalled.addListener(() => contextMenu.init());
}
if (chrome.runtime && chrome.runtime.onStartup) {
	chrome.runtime.onStartup.addListener(() => contextMenu.init());
}
if (chrome.runtime && chrome.runtime.onMessage) {
	chrome.runtime.onMessage.addListener((message) => {
		if (message && message.action === 'saveCustomPack' && message.name && message.config) {
			browserInterface.getOptionsAsync().then((opts) => {
				const existing = (opts && Array.isArray(opts.additionalMenus)) ? opts.additionalMenus.slice() : [];
				existing.push({ name: message.name, source: 'Smart Field Pack', config: message.config });
				return browserInterface.saveOptions(Object.assign({}, opts, { additionalMenus: existing }));
			});
		}
	});
}

