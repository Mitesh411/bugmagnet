import { triggerEvents } from './trigger-events.js';

// Follows focus into same-origin frames and open shadow roots.
export function findDeepActiveElement(doc) {
	let element = doc.activeElement;
	while (element) {
		if (element.shadowRoot && element.shadowRoot.activeElement) {
			element = element.shadowRoot.activeElement;
		} else if (element.contentDocument && element.contentDocument.activeElement) {
			element = element.contentDocument.activeElement;
		} else {
			break;
		}
	}
	return element;
}

// Calls the native prototype setter so frameworks such as React detect changes.
export function setNativeValue(element, value) {
	let proto = Object.getPrototypeOf(element);
	while (proto) {
		const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
		if (descriptor && descriptor.set) {
			descriptor.set.call(element, value);
			return;
		}
		proto = Object.getPrototypeOf(proto);
	}
	element.value = value;
}

// Uses insertText so rich text editors receive beforeinput/input and preserve undo.
export function setContentEditableValue(element, value) {
	const doc = element.ownerDocument,
		selection = doc.getSelection && doc.getSelection(),
		before = element.textContent;
	let inserted = false;
	if (selection && typeof doc.execCommand === 'function') {
		try {
			element.focus();
			const range = doc.createRange();
			range.selectNodeContents(element);
			selection.removeAllRanges();
			selection.addRange(range);
			inserted = doc.execCommand('insertText', false, value) && (element.textContent !== before || before === value);
		} catch (e) {
			inserted = false;
		}
	}
	if (!inserted) {
		element.innerText = value;
		triggerEvents(element, ['input'], value);
	}
}

export function applyTextToElement(domElement, value) {
	if (!domElement || typeof value !== 'string') {
		return false;
	}
	if (domElement.tagName === 'TEXTAREA' || domElement.tagName === 'INPUT') {
		setNativeValue(domElement, value);
		triggerEvents(domElement, ['input', 'change'], value);
		return true;
	}
	if (domElement.isContentEditable || domElement.hasAttribute('contenteditable')) {
		setContentEditableValue(domElement, value);
		return true;
	}
	return false;
}
