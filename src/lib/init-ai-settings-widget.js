import { loadAiConfig, saveAiConfig, validateAiEndpoint } from './ai-provider.js';

// Wires the opt-in AI settings section of the options page.
// `browserInterface.requestOriginPermission(url)` must resolve when host access
// to the endpoint is granted and reject when it is denied (ChromeBrowserInterface does).
export function initAiSettingsWidget(container, browserInterface, localStorage, sessionStorage) {
	if (!container) {
		return Promise.resolve();
	}
	const providerEl = container.querySelector('[role=ai-provider]'),
		endpointEl = container.querySelector('[role=ai-endpoint]'),
		modelEl = container.querySelector('[role=ai-model]'),
		apiKeyEl = container.querySelector('[role=ai-api-key]'),
		persistKeyEl = container.querySelector('[role=ai-persist-key]'),
		confirmSendEl = container.querySelector('[role=ai-confirm-send]'),
		statusEl = container.querySelector('[role=ai-status]'),
		saveBtn = container.querySelector('[role=ai-save]'),
		showStatus = function (message) {
			if (statusEl) {
				statusEl.textContent = message;
			}
		},
		readForm = function () {
			return {
				provider: providerEl && providerEl.value,
				endpoint: endpointEl && endpointEl.value,
				model: modelEl && modelEl.value,
				apiKey: apiKeyEl && apiKeyEl.value,
				persistApiKey: !!(persistKeyEl && persistKeyEl.checked),
				confirmExternalSend: confirmSendEl ? !!confirmSendEl.checked : true
			};
		},
		requestAccess = function (cfg, validation) {
			if (!validation.origin) {
				return Promise.resolve();
			}
			if (!browserInterface || typeof browserInterface.requestOriginPermission !== 'function') {
				return Promise.reject(new Error('Host permission cannot be requested here'));
			}
			return Promise.resolve(browserInterface.requestOriginPermission(cfg.endpoint))
				.catch(() => {
					throw new Error('Host permission was denied for this AI endpoint');
				});
		},
		save = function () {
			const cfg = readForm(),
				validation = validateAiEndpoint(cfg.provider, cfg.endpoint);
			if (!validation.valid) {
				showStatus(validation.error);
				return Promise.resolve(false);
			}
			return requestAccess(cfg, validation)
				.then(() => saveAiConfig(localStorage, cfg, sessionStorage))
				.then(() => {
					showStatus(cfg.persistApiKey || !cfg.apiKey
						? 'AI settings saved locally.'
						: 'AI settings saved (API key kept for this browser session only).');
					return true;
				})
				.catch((err) => {
					showStatus((err && err.message) || String(err));
					return false;
				});
		};
	if (saveBtn) {
		saveBtn.addEventListener('click', (e) => {
			e.preventDefault();
			save();
		});
	}
	return loadAiConfig(localStorage, sessionStorage).then((cfg) => {
		if (providerEl) {
			providerEl.value = cfg.provider;
		}
		if (endpointEl) {
			endpointEl.value = cfg.endpoint;
		}
		if (modelEl) {
			modelEl.value = cfg.model;
		}
		if (apiKeyEl) {
			apiKeyEl.value = cfg.apiKey;
		}
		if (persistKeyEl) {
			persistKeyEl.checked = !!cfg.persistApiKey;
		}
		if (confirmSendEl) {
			confirmSendEl.checked = cfg.confirmExternalSend !== false;
		}
	}).catch(err => showStatus(`Could not load AI settings: ${(err && err.message) || err}`));
}
