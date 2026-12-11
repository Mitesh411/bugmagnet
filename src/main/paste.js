import { applyTextToElement, findDeepActiveElement } from '../lib/dom-injection.js';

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
			const dataTransfer = new view.DataTransfer();
			dataTransfer.setData('text/plain', text);
			{
				const event = new view.ClipboardEvent('paste', {
					bubbles: true,
					composed: true,
					cancelable: true,
					clipboardData: dataTransfer
				});
				element.dispatchEvent(event);
				return event.defaultPrevented;
			}
		}
	};

if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
	navigator.clipboard.readText().then((text) => {
		const active = findDeepActiveElement(document);
		if (!active || typeof text !== 'string') {
			return;
		}
		if (!dispatchPasteEvent(active, text)) {
			applyTextToElement(active, text);
		}
	}).catch(legacyPaste);
} else {
	legacyPaste();
}
