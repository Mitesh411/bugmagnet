import { applyTextToElement, findDeepActiveElement } from '../lib/dom-injection.js';
import { describeField } from '../lib/inject-value-to-active-element.js';
import { edgeCasesToCustomPack, extractFieldSchema } from '../lib/field-schema.js';
import { createSmartPickerListener } from '../lib/smart-picker-listener.js';
import { pickerGeometry } from '../lib/picker-geometry.js';

let lastTarget = null;

function removeExistingPicker() {
	const host = globalThis[HOST_KEY];
	if (host) {
		host.remove();
		globalThis[HOST_KEY] = null;
	}
}

function sendRuntimeMessage(message, callback) {
	if (!chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
		return false;
	}
	try {
		const done = (res) => {
				// Reading lastError marks it as handled when the worker is gone.
				const failed = chrome.runtime.lastError;
				if (callback) {
					callback(failed ? null : res);
				}
			},
			sent = chrome.runtime.sendMessage(message, done);
		if (sent && typeof sent.catch === 'function') {
			sent.catch(() => callback && callback(null));
		}
		return true;
	} catch (e) {
		return false;
	}
}

function createPanel(titleText) {
	removeExistingPicker();
	const host = document.createElement('div'),
		shadow = host.attachShadow({ mode: 'closed' }),
		panel = document.createElement('div'),
		header = document.createElement('div'),
		title = document.createElement('strong'),
		closeBtn = document.createElement('button'),
		rect = lastTarget && typeof lastTarget.getBoundingClientRect === 'function'
			? lastTarget.getBoundingClientRect()
			: { bottom: 40, left: 20 },
		geo = pickerGeometry(rect, window.innerWidth, window.innerHeight);
	globalThis[HOST_KEY] = host;
	host.style.cssText = `position:fixed;top:${geo.top}px;left:${geo.left}px;z-index:2147483647;`;
	panel.style.cssText = `box-sizing:border-box;width:${geo.width}px;max-height:${geo.maxHeight}px;overflow-y:auto;background:#111827;color:#f9fafb;border:1px solid #374151;border-radius:8px;padding:10px;font:12px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.35);`;
	header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;';
	title.textContent = titleText;
	closeBtn.textContent = '×';
	closeBtn.setAttribute('aria-label', 'Close');
	closeBtn.style.cssText = 'background:none;border:none;color:#9ca3af;font-size:16px;cursor:pointer;';
	header.appendChild(title);
	header.appendChild(closeBtn);
	panel.appendChild(header);
	shadow.appendChild(panel);
	(document.body || document.documentElement).appendChild(host);
	return { panel, closeBtn };
}

function buttonStyle(primary) {
	return primary
		? 'background:#2563eb;color:#fff;border:none;border-radius:5px;padding:5px 10px;cursor:pointer;font-size:11px;'
		: 'background:#374151;color:#f3f4f6;border:none;border-radius:5px;padding:5px 10px;cursor:pointer;font-size:11px;';
}

// In-page replacement for window.confirm before a remote AI call (SEC-02).
function confirmInPage(message) {
	return new Promise((resolve) => {
		const parts = createPanel('Send to remote AI?'),
			text = document.createElement('pre'),
			footer = document.createElement('div'),
			cancel = document.createElement('button'),
			send = document.createElement('button'),
			finish = (answer) => {
				removeExistingPicker();
				resolve(answer);
			};
		text.textContent = message;
		text.style.cssText = 'white-space:pre-wrap;word-break:break-word;font:11px/1.4 ui-monospace,monospace;background:#1f2937;border-radius:5px;padding:6px;margin:0 0 8px;';
		footer.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
		cancel.textContent = 'Use local cases';
		cancel.style.cssText = buttonStyle(false);
		send.textContent = 'Send';
		send.style.cssText = buttonStyle(true);
		cancel.addEventListener('click', () => finish(false));
		parts.closeBtn.addEventListener('click', () => finish(false));
		send.addEventListener('click', () => finish(true));
		footer.appendChild(cancel);
		footer.appendChild(send);
		parts.panel.appendChild(text);
		parts.panel.appendChild(footer);
		cancel.focus();
	});
}

function renderPicker(schema, cases, source, fallbackReason) {
	const parts = createPanel(`Smart Edge Cases (${source === 'deterministic' ? 'Local' : source})`),
		list = document.createElement('div'),
		footer = document.createElement('div'),
		saveBtn = document.createElement('button');
	parts.closeBtn.addEventListener('click', removeExistingPicker);
	if (fallbackReason) {
		const note = document.createElement('div');
		note.textContent = `AI not used: ${fallbackReason}`;
		note.style.cssText = 'color:#fbbf24;margin-bottom:6px;';
		parts.panel.appendChild(note);
	}
	(cases || []).forEach((item) => {
		const btn = document.createElement('button');
		btn.style.cssText = 'display:block;width:100%;text-align:left;background:#1f2937;color:#f3f4f6;border:1px solid #374151;border-radius:5px;padding:6px 8px;margin-bottom:5px;cursor:pointer;font-size:12px;';
		btn.textContent = `[${item.category}] ${item.label}`;
		btn.title = item.value;
		btn.addEventListener('click', () => {
			const target = lastTarget || findDeepActiveElement(document);
			if (target && typeof target.focus === 'function') {
				target.focus();
			}
			if (applyTextToElement(target, item.value)) {
				sendRuntimeMessage({
					action: 'recordSmartInjection',
					menu: `Smart Edge Cases: ${item.label}`,
					value: item.value,
					field: describeField(target),
					pageUrl: window.location.href
				});
			}
			removeExistingPicker();
		});
		list.appendChild(btn);
	});
	footer.style.cssText = 'margin-top:6px;text-align:right;';
	saveBtn.textContent = 'Save as Custom Pack';
	saveBtn.style.cssText = buttonStyle(true);
	saveBtn.addEventListener('click', () => {
		const packName = `Smart: ${(schema && (schema.label || schema.name || schema.id || schema.type)) || 'Field'}`,
			failed = () => {
				saveBtn.textContent = 'Save failed';
				saveBtn.disabled = false;
			};
		saveBtn.disabled = true;
		saveBtn.textContent = 'Saving...';
		if (!sendRuntimeMessage({
			action: 'saveCustomPack',
			name: packName,
			config: edgeCasesToCustomPack(schema, cases)
		}, (res) => {
			if (res && res.ok) {
				saveBtn.textContent = 'Saved!';
			} else {
				failed();
			}
		})) {
			failed();
		}
	});
	footer.appendChild(saveBtn);
	parts.panel.appendChild(list);
	parts.panel.appendChild(footer);
}

// This script is injected afresh on every click, and each injection is its own
// bundle scope, so the open picker is tracked on the page's global object (BUG-01).
const HOST_KEY = Symbol.for('bugmagnet.smartPickerHost'),
	pickerSession = createSmartPickerListener({
		extract: () => {
			lastTarget = findDeepActiveElement(document);
			return extractFieldSchema(lastTarget);
		},
		confirm: confirmInPage,
		render: renderPicker,
		remove: fn => chrome.runtime.onMessage.removeListener(fn)
	});

chrome.runtime.onMessage.addListener(pickerSession.listener);
