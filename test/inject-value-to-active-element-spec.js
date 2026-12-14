import { injectValueToActiveElement } from '../src/lib/inject-value-to-active-element.js';

describe('injectValueToAciveElement', () => {
	const template = '<input type="text" value="old text"/>' +
					'<textarea>old text area</textarea>' +
					'<div contenteditable>old div</div>' +
					'<span contenteditable>old span</span>' +
					'<iframe></iframe>';

	let testElements, input, textArea, contentEditable, iframe, span;
	beforeEach(() => {
		testElements = document.createElement('div');
		testElements.innerHTML = template;
		input = testElements.getElementsByTagName('input')[0];
		textArea = testElements.getElementsByTagName('textarea')[0];
		contentEditable = testElements.getElementsByTagName('div')[0];
		span = testElements.getElementsByTagName('span')[0];
		document.body.appendChild(testElements);
		iframe = testElements.getElementsByTagName('iframe')[0];

	});
	afterEach(() => {
		document.body.removeChild(testElements);
	});
	it('does not blow up if a message is passed before an element is actually clicked', () => {
		expect(() => injectValueToActiveElement({'_type': 'literal', 'value': 'xxx'})).not.toThrow();
	});
	it('sets the input text value if input element in focus', () => {
		input.focus();
		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});

		expect(input.value).toBe('xyz');
	});
	it('dispatches change event on input', () => {
		const spy = jasmine.createSpy('change');
		input.focus();
		input.onchange = spy;
		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
		expect(spy).toHaveBeenCalled();
	});
	it('dispatches input event on input', () => {
		const spy = jasmine.createSpy('input');
		input.focus();
		input.oninput = spy;
		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
		expect(spy).toHaveBeenCalled();
	});
	it('sets the text area text value if text area in focus', () => {
		textArea.focus();
		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});

		expect(textArea.value).toBe('xyz');
	});
	it('dispatches change event on textarea', () => {
		const spy = jasmine.createSpy('change');
		textArea.focus();
		textArea.onchange = spy;
		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
		expect(spy).toHaveBeenCalled();
	});
	it('dispatches input event on textarea', () => {
		const spy = jasmine.createSpy('input');
		textArea.focus();
		textArea.oninput = spy;
		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
		expect(spy).toHaveBeenCalled();
	});
	it('allows injecting an empty string to clear a field', () => {
		input.focus();
		const described = injectValueToActiveElement({'_type': 'literal', 'value': ''});
		expect(input.value).toBe('');
		expect(described).toEqual(jasmine.objectContaining({ tag: 'input' }));
	});
	it('injects field-aware boundary values using element constraints', () => {
		input.setAttribute('maxlength', '5');
		input.focus();
		injectValueToActiveElement({'_type': 'fieldBoundary', 'boundary': 'maxLength'});
		expect(input.value).toBe('aaaaa');
		injectValueToActiveElement({'_type': 'fieldBoundary', 'boundary': 'maxLengthPlusOne'});
		expect(input.value).toBe('aaaaaa');
	});
	it('sets the contenteditable div inner text if a contenteditable div is in focus', () => {
		contentEditable.focus();
		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});

		expect(contentEditable.innerText).toBe('xyz');
	});
	it('spans can also be contenteditable', () => {
		span.focus();
		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});

		expect(span.innerText).toBe('xyz');
	});
	it('sets the value of an element inside an iframe if it is in focus', () => {
		iframe.contentDocument.body.innerHTML = template;
		const insideInput = iframe.contentDocument.getElementsByTagName('input')[0];
		iframe.focus(); /* make phantomjs think it's clicked */
		insideInput.focus();

		expect(document.activeElement).toBe(iframe);

		injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
		expect(insideInput.value).toBe('xyz');
	});
	describe('framework-controlled inputs', () => {
		it('sets the value through the native setter, so a framework value tracker sees a change', () => {
			const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
			let tracked = input.value;
			// React redefines `value` on the instance and remembers the last value set through it
			Object.defineProperty(input, 'value', {
				configurable: true,
				get() {
					return nativeValue.get.call(this);
				},
				set(v) {
					tracked = v;
					nativeValue.set.call(this, v);
				}
			});
			let valueAtInputEvent;
			input.addEventListener('input', () => valueAtInputEvent = input.value);
			input.focus();
			injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
			expect(input.value).toBe('xyz');
			expect(valueAtInputEvent).toBe('xyz');
			expect(tracked).toBe('old text');
		});
		it('dispatches a bubbling InputEvent carrying the value', () => {
			let received;
			testElements.addEventListener('input', e => received = e);
			input.focus();
			injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
			expect(received instanceof InputEvent).toBe(true);
			expect(received.target).toBe(input);
			expect(received.data).toBe('xyz');
		});
		it('dispatches a bubbling change event', () => {
			const spy = jasmine.createSpy('change');
			testElements.addEventListener('change', spy);
			input.focus();
			injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
			expect(spy).toHaveBeenCalled();
		});
		it('dispatches an input event on contenteditable elements', () => {
			const spy = jasmine.createSpy('input');
			contentEditable.addEventListener('input', spy);
			contentEditable.focus();
			injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
			expect(contentEditable.innerText).toBe('xyz');
			expect(spy).toHaveBeenCalled();
		});
	});
	describe('shadow DOM', () => {
		let host, shadowInput, shadowEditable;
		beforeEach(() => {
			host = document.createElement('div');
			testElements.appendChild(host);
			const root = host.attachShadow({mode: 'open'});
			root.innerHTML = '<label for="inner">Inner name</label><input id="inner" name="inner-name" type="email"><div contenteditable="true">old</div>';
			shadowInput = root.querySelector('input');
			shadowEditable = root.querySelector('div');
		});
		it('sets the value of an input inside an open shadow root', () => {
			shadowInput.focus();
			injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
			expect(shadowInput.value).toBe('xyz');
		});
		it('sets the value of an input inside nested shadow roots', () => {
			const innerHost = document.createElement('span');
			host.shadowRoot.appendChild(innerHost);
			const innerRoot = innerHost.attachShadow({mode: 'open'});
			innerRoot.innerHTML = '<textarea></textarea>';
			const deepTextArea = innerRoot.querySelector('textarea');
			deepTextArea.focus();
			injectValueToActiveElement({'_type': 'literal', 'value': 'deep'});
			expect(deepTextArea.value).toBe('deep');
		});
		it('sets contenteditable text inside a shadow root', () => {
			shadowEditable.focus();
			injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
			expect(shadowEditable.innerText).toBe('xyz');
		});
		it('composes the input event so listeners outside the shadow root receive it', () => {
			const spy = jasmine.createSpy('input');
			testElements.addEventListener('input', spy);
			shadowInput.focus();
			injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
			expect(spy).toHaveBeenCalled();
		});
		it('describes the field, noting that it is in a shadow root', () => {
			shadowInput.focus();
			expect(injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'})).toEqual(jasmine.objectContaining({
				tag: 'input', type: 'email', name: 'inner-name', id: 'inner', label: 'Inner name',
				selector: '#inner', valid: false, inShadowDom: true
			}));
		});
	});
	describe('field description', () => {
		it('describes the field that received the value', () => {
			input.setAttribute('name', 'city');
			input.setAttribute('placeholder', 'Your city');
			input.setAttribute('data-testid', 'city-input');
			input.setAttribute('maxlength', '50');
			input.setAttribute('pattern', '[a-z]+');
			input.focus();
			expect(injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'})).toEqual({
				tag: 'input', type: 'text', name: 'city', id: '', label: 'Your city',
				placeholder: 'Your city', role: '', testId: 'city-input',
				selector: '[data-testid="city-input"]', maxLength: 50, pattern: '[a-z]+',
				valid: true, validationMessage: '', inShadowDom: false
			});
		});
		it('captures constraint validation failure right after injection', () => {
			input.setAttribute('pattern', '[0-9]+');
			input.focus();
			const described = injectValueToActiveElement({'_type': 'literal', 'value': 'abc'});
			expect(described.valid).toBe(false);
			expect(described.validationMessage.length).toBeGreaterThan(0);
		});
		it('escapes React useId() and special-character IDs as valid CSS attribute selectors (BUG-06)', () => {
			input.id = ':r1:';
			input.focus();
			const described = injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'});
			expect(described.selector).toBe('[id=":r1:"]');
			expect(document.querySelector(described.selector)).toBe(input);
		});
		it('returns nothing when no editable element has focus', () => {
			expect(injectValueToActiveElement({'_type': 'literal', 'value': 'xyz'})).toBeUndefined();
		});
	});
	describe('size generator', () => {
		it('sets the field content to a text of specified size by multiplying the template', () => {
			input.focus();
			injectValueToActiveElement({ '_type': 'size', 'size': '20', 'template': '1234567' });
			expect(input.value).toBe('12345671234567123456');
		});
	});
});
