import { getRequestValue } from './get-request-value.js';

export function copyRequestHandler(browserInterface, tabId, request, frameId) {
	const value = getRequestValue(request);
	if (typeof frameId === 'number') {
		return Promise.resolve(browserInterface.copyToClipboard(value, tabId, frameId));
	}
	return Promise.resolve(browserInterface.copyToClipboard(value));
}
