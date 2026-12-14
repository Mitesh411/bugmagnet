// Manages the one-shot message lifecycle for smart-edge-cases.js so listeners
// are always cleaned up when no editable field is focused, when showPicker runs,
// or if the picker message never arrives within the safety timeout.
export const SMART_PICKER_LISTENER_TIMEOUT_MS = 30000;

export function createSmartPickerListener(deps) {
	let timer = null,
		removed = false;
	const extract = deps.extract,
		render = deps.render,
		remove = deps.remove,
		timeoutMs = typeof deps.timeoutMs === 'number' ? deps.timeoutMs : SMART_PICKER_LISTENER_TIMEOUT_MS,
		cleanup = function () {
			if (removed) {
				return;
			}
			removed = true;
			if (timer) {
				clearTimeout(timer);
				timer = null;
			}
			remove(listener);
		},
		listener = function (request, sender, sendResponse) {
			if (!request || !request.action) {
				return;
			}
			if (request.action === 'extractSchema') {
				const schema = extract();
				if (!schema) {
					cleanup();
				}
				sendResponse(schema || null);
			} else if (request.action === 'showPicker') {
				cleanup();
				render(request.schema, request.cases, request.source);
				sendResponse({ shown: true });
			}
		};

	if (timeoutMs > 0) {
		timer = setTimeout(cleanup, timeoutMs);
	}
	return { listener, cleanup };
}
