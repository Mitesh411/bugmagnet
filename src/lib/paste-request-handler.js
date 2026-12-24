import { copyRequestHandler } from './copy-request-handler.js';

export function pasteRequestHandler(browserInterface, tabId, request, frameId) {
	const hasFrame = typeof frameId === 'number';
	return copyRequestHandler(browserInterface, tabId, request, frameId)
		.then(copied => Promise.resolve(
			hasFrame
				? browserInterface.executeScript(tabId, 'paste.js', frameId)
				: browserInterface.executeScript(tabId, 'paste.js')
		).then(() => copied));
}
