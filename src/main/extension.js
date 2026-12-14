import { ContextMenu } from '../lib/context-menu.js';
import { ChromeMenuBuilder } from '../lib/chrome-menu-builder.js';
import { ChromeBrowserInterface } from '../lib/chrome-browser-interface.js';
import { processMenuObject } from '../lib/process-menu-object.js';
import { SessionLog } from '../lib/session-log.js';
import { handleRecordSmartInjectionMessage, handleSaveCustomPackMessage } from '../lib/validate-menu-config.js';
import standardConfig from '../../template/config.json';
import aiRedTeamConfig from '../../template/ai-redteam-config.json';

const isFirefox = (typeof browser !== 'undefined'),
	browserInterface = new ChromeBrowserInterface(chrome),
	sessionLog = new SessionLog(chrome.storage.local),
	contextMenu = new ContextMenu(
		standardConfig,
		browserInterface,
		new ChromeMenuBuilder(chrome),
		processMenuObject,
		!isFirefox,
		sessionLog,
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
	chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
		if (message && message.action === 'recordSmartInjection') {
			return handleRecordSmartInjectionMessage(message, sender, sendResponse, sessionLog, chrome.runtime.id);
		}
		return handleSaveCustomPackMessage(message, sender, sendResponse, browserInterface, chrome.runtime.id);
	});
}

