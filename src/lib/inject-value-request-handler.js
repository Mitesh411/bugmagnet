export function injectValueRequestHandler(browserInterface, tabId, requestValue, frameId) {
	const hasFrame = typeof frameId === 'number',
		exec = hasFrame
			? browserInterface.executeScript(tabId, 'inject-value.js', frameId)
			: browserInterface.executeScript(tabId, 'inject-value.js');
	return exec.then(() => (
		hasFrame
			? browserInterface.sendMessage(tabId, requestValue, frameId)
			: browserInterface.sendMessage(tabId, requestValue)
	));
}

