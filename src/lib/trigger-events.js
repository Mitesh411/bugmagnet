// Dispatches events using the element's own window, so frames get events of their own realm.
// `input` is sent as an InputEvent, which frameworks and rich text editors expect.
export function triggerEvents(element, eventArray, data) {
	const view = (element.ownerDocument && element.ownerDocument.defaultView) || window;
	eventArray.forEach((eventName) => {
		let evt;
		if (eventName === 'input' && typeof view.InputEvent === 'function') {
			evt = new view.InputEvent('input', {
				bubbles: true,
				composed: true,
				inputType: 'insertReplacementText',
				data: typeof data === 'string' ? data : null
			});
		} else {
			evt = new view.Event(eventName, { bubbles: true, composed: true });
		}
		element.dispatchEvent(evt);
	});
}
