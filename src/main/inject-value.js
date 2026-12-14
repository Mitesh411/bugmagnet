import { injectValueWithResult } from '../lib/inject-value-to-active-element.js';

const listener = function (request, sender, sendResponse) {
	if (!request || !Object.prototype.hasOwnProperty.call(request, '_type')) {
		return;
	}
	chrome.runtime.onMessage.removeListener(listener);
	let result;
	try {
		result = injectValueWithResult(request);
	} finally {
		// Report which field received the value (and resolved value for fieldBoundary), for the session log.
		sendResponse(result || null);
	}
};
chrome.runtime.onMessage.addListener(listener);
