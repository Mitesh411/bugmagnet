import { findDeepActiveElement, injectValueToActiveElement } from '../lib/inject-value-to-active-element.js';
import { edgeCasesToCustomPack, extractFieldSchema } from '../lib/smart-field-edge-cases.js';

const PICKER_ID = 'bugmagnet-smart-edge-cases-host',
	listener = function (request, sender, sendResponse) {
		if (!request || !request.action) {
			return;
		}
		if (request.action === 'extractSchema') {
			lastTarget = findDeepActiveElement(document);
			sendResponse(extractFieldSchema(lastTarget));
		} else if (request.action === 'showPicker') {
			chrome.runtime.onMessage.removeListener(listener);
			renderPicker(request.schema, request.cases, request.source);
			sendResponse({ shown: true });
		}
	};
let lastTarget = null;

function removeExistingPicker() {
	const existing = document.getElementById(PICKER_ID);
	if (existing) {
		existing.remove();
	}
}

function renderPicker(schema, cases, source) {
	removeExistingPicker();
	const host = document.createElement('div'),
		shadow = host.attachShadow({ mode: 'open' }),
		panel = document.createElement('div'),
		header = document.createElement('div'),
		title = document.createElement('strong'),
		closeBtn = document.createElement('button'),
		list = document.createElement('div'),
		footer = document.createElement('div'),
		saveBtn = document.createElement('button'),
		rect = lastTarget && typeof lastTarget.getBoundingClientRect === 'function'
			? lastTarget.getBoundingClientRect()
			: { bottom: 40, left: 20 };
	host.id = PICKER_ID;
	host.style.cssText = `position:fixed;top:${Math.min(Math.max(rect.bottom + 6, 12), window.innerHeight - 260)}px;left:${Math.min(Math.max(rect.left, 12), window.innerWidth - 340)}px;z-index:2147483647;`;
	panel.style.cssText = 'width:320px;max-height:340px;overflow-y:auto;background:#111827;color:#f9fafb;border:1px solid #374151;border-radius:8px;padding:10px;font:12px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.35);';
	header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;';
	title.textContent = `Smart Edge Cases (${source === 'deterministic' ? 'Local' : source})`;
	closeBtn.textContent = '×';
	closeBtn.style.cssText = 'background:none;border:none;color:#9ca3af;font-size:16px;cursor:pointer;';
	closeBtn.addEventListener('click', removeExistingPicker);
	header.appendChild(title);
	header.appendChild(closeBtn);
	(cases || []).forEach((item) => {
		const btn = document.createElement('button');
		btn.style.cssText = 'display:block;width:100%;text-align:left;background:#1f2937;color:#f3f4f6;border:1px solid #374151;border-radius:5px;padding:6px 8px;margin-bottom:5px;cursor:pointer;font-size:12px;';
		btn.textContent = `[${item.category}] ${item.label}`;
		btn.title = item.value;
		btn.addEventListener('click', () => {
			if (lastTarget && typeof lastTarget.focus === 'function') {
				lastTarget.focus();
			}
			injectValueToActiveElement({ _type: 'literal', value: item.value });
			removeExistingPicker();
		});
		list.appendChild(btn);
	});
	footer.style.cssText = 'margin-top:6px;text-align:right;';
	saveBtn.textContent = 'Save as Custom Pack';
	saveBtn.style.cssText = 'background:#2563eb;color:#fff;border:none;border-radius:5px;padding:5px 10px;cursor:pointer;font-size:11px;';
	saveBtn.addEventListener('click', () => {
		const packName = `Smart: ${(schema && (schema.label || schema.name || schema.id || schema.type)) || 'Field'}`;
		if (chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
			chrome.runtime.sendMessage({
				action: 'saveCustomPack',
				name: packName,
				config: edgeCasesToCustomPack(schema, cases)
			});
		}
		saveBtn.textContent = 'Saved!';
		saveBtn.disabled = true;
	});
	footer.appendChild(saveBtn);
	panel.appendChild(header);
	panel.appendChild(list);
	panel.appendChild(footer);
	shadow.appendChild(panel);
	(document.body || document.documentElement).appendChild(host);
}

chrome.runtime.onMessage.addListener(listener);
