import { getRequestValue } from './get-request-value.js';

export function copyRequestHandler(browserInterface, tabId, request) {
	return Promise.resolve(browserInterface.copyToClipboard(getRequestValue(request)));
}
