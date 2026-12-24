import { getRequestValue } from './get-request-value.js';

// Generators that need the focused field's attributes (maxlength, min, max...).
export const PAGE_DEPENDENT_TYPES = new Set(['fieldBoundary']);

function resolveValue(browserInterface, tabId, request, frameId) {
	if (request && PAGE_DEPENDENT_TYPES.has(request._type) && typeof browserInterface.readFieldConstraints === 'function') {
		return Promise.resolve(browserInterface.readFieldConstraints(tabId, frameId))
			.catch(() => null)
			.then(field => getRequestValue(request, { field: field || undefined }));
	}
	return Promise.resolve(getRequestValue(request));
}

// Resolves to { field: null, value } so the session log records the value that was copied.
export function copyRequestHandler(browserInterface, tabId, request, frameId) {
	return resolveValue(browserInterface, tabId, request, frameId).then((value) => {
		const copied = typeof frameId === 'number'
			? browserInterface.copyToClipboard(value, tabId, frameId)
			: browserInterface.copyToClipboard(value);
		return Promise.resolve(copied).then(() => ({ field: null, value }));
	});
}
