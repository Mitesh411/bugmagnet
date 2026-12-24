// Manages the one-shot message lifecycle for smart-edge-cases.js so listeners
// are always cleaned up when no editable field is focused, when showPicker runs,
// or if the picker message never arrives within the safety timeout.
// confirmAiSend asks the user, in the page, before a remote AI call; the timeout
// is paused while the question is open so a slow answer still gets its picker.
export const SMART_PICKER_LISTENER_TIMEOUT_MS = 30000;

export function createSmartPickerListener(deps) {
	let timer = null,
		removed = false;
	const extract = deps.extract,
		render = deps.render,
		remove = deps.remove,
		confirm = deps.confirm,
		timeoutMs = typeof deps.timeoutMs === 'number' ? deps.timeoutMs : SMART_PICKER_LISTENER_TIMEOUT_MS,
		startTimer = function () {
			if (timeoutMs > 0 && !removed) {
				timer = setTimeout(cleanup, timeoutMs);
			}
		},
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
			} else if (request.action === 'confirmAiSend') {
				if (typeof confirm !== 'function' || removed) {
					sendResponse({ confirmed: false });
					return;
				}
				if (timer) {
					clearTimeout(timer);
					timer = null;
				}
				Promise.resolve()
					.then(() => confirm(String(request.message || '')))
					.catch(() => false)
					.then((confirmed) => {
						startTimer();
						sendResponse({ confirmed: confirmed === true });
					});
				return true;
			} else if (request.action === 'showPicker') {
				cleanup();
				render(request.schema, request.cases, request.source, request.fallbackReason);
				sendResponse({ shown: true });
			}
		};

	startTimer();
	return { listener, cleanup };
}
