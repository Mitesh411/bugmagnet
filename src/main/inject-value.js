import { injectValueToActiveElement } from '../lib/inject-value-to-active-element.js';

const listener = function (request, sender, sendResponse) {
	chrome.runtime.onMessage.removeListener(listener);
	let field;
	try {
		field = injectValueToActiveElement(request);
	} finally {
		// Report which field received the value, for the session log.
		sendResponse(field || null);
	}
};
chrome.runtime.onMessage.addListener(listener);
