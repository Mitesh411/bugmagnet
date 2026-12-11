import { findDeepActiveElement, injectValueToActiveElement } from '../lib/inject-value-to-active-element.js';

const legacyPaste = function () {
		if (typeof document.execCommand === 'function') {
			document.execCommand('paste');
		}
	},
	dispatchPasteEvent = function (element, text) {
		const view = (element.ownerDocument && element.ownerDocument.defaultView) || window;
		if (typeof view.ClipboardEvent !== 'function' || typeof view.DataTransfer !== 'function') {
			return false;
		}
		{
			const dataTransfer = new view.DataTransfer(),
				event = new view.ClipboardEvent('paste', {
					bubbles: true,
					composed: true,
					cancelable: true,
					clipboardData: dataTransfer
				});
			dataTransfer.setData('text/plain', text);
			element.dispatchEvent(event);
			return event.defaultPrevented;
		}
	};

if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
	navigator.clipboard.readText().then((text) => {
		const active = findDeepActiveElement(document);
		if (!active || typeof text !== 'string') {
			return;
		}
		if (!dispatchPasteEvent(active, text)) {
			injectValueToActiveElement({ _type: 'literal', value: text });
		}
	}).catch(legacyPaste);
} else {
	legacyPaste();
}
