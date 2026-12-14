import { applyTextToElement, findDeepActiveElement } from './dom-injection.js';
import { resolvePageValue } from './resolve-page-value.js';

export { findDeepActiveElement };

function labelFor(element) {
	if (element.labels && element.labels.length) {
		return element.labels[0].textContent.trim();
	}
	return element.getAttribute('aria-label') || element.getAttribute('placeholder') || '';
}

function escapeAttrValue(value) {
	return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function formatIdSelector(id) {
	if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) {
		return `#${id}`;
	}
	return `[id="${escapeAttrValue(id)}"]`;
}

function selectorFor(element) {
	const tag = element.tagName.toLowerCase(),
		testIdAttr = ['data-testid', 'data-test', 'data-cy'].find(attr => element.getAttribute(attr)),
		name = element.getAttribute('name'),
		type = element.getAttribute('type');
	if (testIdAttr) {
		return `[${testIdAttr}="${escapeAttrValue(element.getAttribute(testIdAttr))}"]`;
	}
	if (element.id) {
		return formatIdSelector(element.id);
	}
	if (name) {
		return `${tag}[name="${escapeAttrValue(name)}"]`;
	}
	if (type) {
		return `${tag}[type="${escapeAttrValue(type)}"]`;
	}
	return tag;
}

function parseNumberAttr(element, attr, minValid) {
	if (!element.hasAttribute(attr)) {
		return null;
	}
	const parsed = Number(element.getAttribute(attr));
	if (!Number.isFinite(parsed)) {
		return null;
	}
	if (typeof minValid === 'number' && parsed < minValid) {
		return null;
	}
	return parsed;
}

export function describeField(element) {
	const validity = element.validity;
	return {
		tag: element.tagName.toLowerCase(),
		type: element.getAttribute('type') || '',
		name: element.getAttribute('name') || '',
		id: element.id || '',
		label: labelFor(element),
		placeholder: element.getAttribute('placeholder') || '',
		role: element.getAttribute('role') || '',
		testId: element.getAttribute('data-testid') || element.getAttribute('data-test') || element.getAttribute('data-cy') || '',
		selector: selectorFor(element),
		maxLength: parseNumberAttr(element, 'maxlength', 0),
		pattern: element.getAttribute('pattern') || '',
		valid: (validity && typeof validity.valid === 'boolean') ? validity.valid : null,
		validationMessage: typeof element.validationMessage === 'string' ? element.validationMessage : '',
		inShadowDom: element.getRootNode() instanceof element.ownerDocument.defaultView.ShadowRoot
	};
}

function readFieldConstraints(element) {
	return {
		type: element.getAttribute('type') || '',
		maxLength: parseNumberAttr(element, 'maxlength', 0),
		minLength: parseNumberAttr(element, 'minlength', 0),
		min: parseNumberAttr(element, 'min'),
		max: parseNumberAttr(element, 'max'),
		step: parseNumberAttr(element, 'step')
	};
}

export function injectValueWithResult(request) {
	const domElement = findDeepActiveElement(document),
		actualValue = domElement ? resolvePageValue(request, readFieldConstraints(domElement)) : false;
	if (!domElement || actualValue === false || typeof actualValue !== 'string') {
		return;
	}
	if (!applyTextToElement(domElement, actualValue)) {
		return;
	}
	return { field: describeField(domElement), value: actualValue };
}

export function injectValueToActiveElement(request) {
	const result = injectValueWithResult(request);
	return result ? result.field : undefined;
}
