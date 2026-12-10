import { getRequestValue } from './get-request-value.js';
import { triggerEvents } from './trigger-events.js';

// Follows focus into same-origin frames and open shadow roots, to the element that really has focus.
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

// Frameworks such as React redefine `value` on the element instance to track changes.
// Calling the prototype's setter bypasses that tracker, so the framework sees the
// following input event as a real change instead of ignoring it.
function setNativeValue(element, value) {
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

// Inserting through the editing API fires beforeinput/input like typing does, so rich text
// editors pick the value up and the browser's undo works. Falls back to innerText.
function setContentEditableValue(element, value) {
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

function labelFor(element) {
	if (element.labels && element.labels.length) {
		return element.labels[0].textContent.trim();
	}
	return element.getAttribute('aria-label') || element.getAttribute('placeholder') || '';
}

export function describeField(element) {
	return {
		tag: element.tagName.toLowerCase(),
		type: element.getAttribute('type') || '',
		name: element.getAttribute('name') || '',
		id: element.id || '',
		label: labelFor(element),
		inShadowDom: element.getRootNode() instanceof element.ownerDocument.defaultView.ShadowRoot
	};
}

export function injectValueToActiveElement(request) {
	const actualValue = getRequestValue(request),
		domElement = findDeepActiveElement(document);
	if (!domElement || !actualValue) {
		return;
	}
	if (domElement.tagName === 'TEXTAREA' || domElement.tagName === 'INPUT') {
		setNativeValue(domElement, actualValue);
		triggerEvents(domElement, ['input', 'change'], actualValue);
	} else if (domElement.isContentEditable || domElement.hasAttribute('contenteditable')) {
		setContentEditableValue(domElement, actualValue);
	} else {
		return;
	}
	return describeField(domElement);
}
