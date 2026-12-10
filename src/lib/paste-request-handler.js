import { copyRequestHandler } from './copy-request-handler.js';

export function pasteRequestHandler(browserInterface, tabId, request) {
	return copyRequestHandler(browserInterface, tabId, request)
		.then(() => browserInterface.executeScript(tabId, 'paste.js'));
}
