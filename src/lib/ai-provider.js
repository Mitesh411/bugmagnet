import { readBoundedText } from './bounded-response.js';

// Opt-in, privacy-first AI provider abstraction.
// Defaults to 'none' (100% offline deterministic mode).
export const AI_CONFIG_KEY = 'aiConfig',
	AI_SESSION_KEY = 'aiSessionApiKey',
	DEFAULT_AI_TIMEOUT_MS = 30000,
	MAX_AI_RESPONSE_BYTES = 262144,
	DEFAULT_AI_CONFIG = {
		provider: 'none',
		endpoint: 'http://localhost:11434/v1/chat/completions',
		model: 'llama3.2',
		apiKey: '',
		persistApiKey: false,
		confirmExternalSend: true
	};

export function isLoopbackUrl(url) {
	if (typeof url !== 'string' || !url.trim()) {
		return false;
	}
	try {
		const parsed = new URL(url.trim()),
			host = parsed.hostname.toLowerCase();
		return (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
			(host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]');
	} catch (e) {
		return false;
	}
}

// Host permission match patterns may not contain a port (Firefox rejects them, and Chrome
// ignores the port anyway), so http://localhost:11434/v1 becomes http://localhost/*.
export function toOriginPattern(url) {
	const parsed = new URL(String(url).trim());
	return `${parsed.protocol}//${parsed.hostname}/*`;
}

export function validateAiEndpoint(provider, endpoint) {
	if (!provider || provider === 'none' || provider === 'chrome') {
		return { valid: true };
	}
	if (typeof endpoint !== 'string' || !endpoint.trim()) {
		return { valid: false, error: 'Please provide an AI endpoint URL' };
	}
	try {
		const parsed = new URL(endpoint.trim()),
			loopback = isLoopbackUrl(endpoint);
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
			return { valid: false, error: 'AI endpoint must use https:// (or http://localhost)' };
		}
		if (parsed.protocol === 'http:' && !loopback) {
			return { valid: false, error: 'Remote AI endpoints must use https:// to protect credentials and data' };
		}
		return { valid: true, origin: toOriginPattern(endpoint), loopback: loopback };
	} catch (e) {
		return { valid: false, error: 'Invalid AI endpoint URL' };
	}
}

export function redactForAi(text) {
	if (typeof text !== 'string' || !text) {
		return '';
	}
	return text
		.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
		.replace(/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]')
		.replace(/\b(?:sk|pk|rk)-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_API_KEY]')
		.replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[REDACTED_GH_TOKEN]')
		.replace(/\bAIza[0-9A-Za-z_-]{35}\b/g, '[REDACTED_GOOGLE_KEY]')
		.replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
		.replace(/([?&](?:token|api_key|apikey|key|secret|password|auth)=)[^&\s"'`]+/gi, '$1[REDACTED_SECRET]')
		.replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]')
		.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_SSN]')
		.replace(/\b(?:\d[ -]*?){13,19}\b/g, '[REDACTED_CARD]')
		.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]');
}

export function loadAiConfig(storage, sessionStorage) {
	const readLocal = (storage && typeof storage.get === 'function')
			? Promise.resolve(storage.get(AI_CONFIG_KEY)).then(res => (res && res[AI_CONFIG_KEY]) || {}).catch(() => ({}))
			: Promise.resolve({}),
		readSession = (sessionStorage && typeof sessionStorage.get === 'function')
			? Promise.resolve(sessionStorage.get(AI_SESSION_KEY)).then(res => (res && res[AI_SESSION_KEY]) || '').catch(() => '')
			: Promise.resolve('');
	return Promise.all([readLocal, readSession]).then(([localCfg, sessionKey]) => {
		const merged = Object.assign({}, DEFAULT_AI_CONFIG, localCfg);
		if (typeof sessionKey === 'string' && sessionKey) {
			merged.apiKey = sessionKey;
		}
		return merged;
	});
}

export function saveAiConfig(storage, config, sessionStorage) {
	const provider = (config && config.provider) || 'none',
		endpoint = (config && typeof config.endpoint === 'string' && config.endpoint.trim()) || DEFAULT_AI_CONFIG.endpoint,
		model = (config && typeof config.model === 'string' && config.model.trim()) || DEFAULT_AI_CONFIG.model,
		apiKey = (config && typeof config.apiKey === 'string') ? config.apiKey.trim() : '',
		persistApiKey = !!(config && config.persistApiKey),
		confirmExternalSend = (config && typeof config.confirmExternalSend === 'boolean') ? config.confirmExternalSend : true,
		validation = validateAiEndpoint(provider, endpoint);
	if (!validation.valid) {
		return Promise.reject(new Error(validation.error));
	}
	{
		const hasSession = !!(sessionStorage && typeof sessionStorage.set === 'function');
		if (apiKey && !persistApiKey && !hasSession) {
			return Promise.reject(new Error('This browser cannot keep the API key for the session only. Tick "Remember API key across browser restarts" to store it, or leave the key empty.'));
		}
	}
	{
		const hasSession = !!(sessionStorage && typeof sessionStorage.set === 'function'),
			storedLocal = {
				provider,
				endpoint,
				model,
				apiKey: persistApiKey ? apiKey : '',
				persistApiKey,
				confirmExternalSend
			},
			tasks = [Promise.resolve(storage.set({ [AI_CONFIG_KEY]: storedLocal }))];
		if (hasSession) {
			if (apiKey) {
				tasks.push(Promise.resolve(sessionStorage.set({ [AI_SESSION_KEY]: apiKey })));
			} else if (typeof sessionStorage.remove === 'function') {
				tasks.push(Promise.resolve(sessionStorage.remove(AI_SESSION_KEY)));
			}
		}
		return Promise.all(tasks).then(() => Object.assign({}, storedLocal, { apiKey }));
	}
}

function callChromeBuiltInAi(systemPrompt, userPrompt) {
	const api = (typeof globalThis !== 'undefined' && (
		globalThis.LanguageModel || (globalThis.ai && globalThis.ai.languageModel)
	)) || null;
	if (!api || typeof api.create !== 'function') {
		return Promise.reject(new Error('Chrome Built-in AI is unavailable in this browser'));
	}
	return api.create({ systemPrompt: systemPrompt }).then((session) => {
		return Promise.resolve(session.prompt(userPrompt)).finally(() => {
			if (typeof session.destroy === 'function') {
				session.destroy();
			}
		});
	});
}

function readBoundedResponseText(response, maxBytes) {
	if (typeof response.text !== 'function' && !(response.body && typeof response.body.getReader === 'function')) {
		return response.json();
	}
	return readBoundedText(response, maxBytes, 'AI response').then(text => JSON.parse(text));
}

function callOpenAiCompatible(config, systemPrompt, userPrompt, fetchImpl) {
	const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null),
		headers = { 'Content-Type': 'application/json' },
		validation = validateAiEndpoint(config.provider, config.endpoint),
		timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : DEFAULT_AI_TIMEOUT_MS,
		maxBytes = Number(config.maxBytes) > 0 ? Number(config.maxBytes) : MAX_AI_RESPONSE_BYTES;
	if (!doFetch) {
		return Promise.reject(new Error('Fetch API is unavailable'));
	}
	if (!validation.valid) {
		return Promise.reject(new Error(validation.error));
	}
	if (config.apiKey) {
		headers.Authorization = `Bearer ${config.apiKey}`;
	}
	{
		const controller = typeof AbortController === 'function' ? new AbortController() : null,
			timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null,
			fetchOpts = {
				method: 'POST',
				headers: headers,
				body: JSON.stringify({
					model: config.model || DEFAULT_AI_CONFIG.model,
					temperature: 0.2,
					messages: [
						{ role: 'system', content: systemPrompt },
						{ role: 'user', content: userPrompt }
					]
				})
			};
		if (controller) {
			fetchOpts.signal = controller.signal;
		}
		return Promise.resolve(doFetch(config.endpoint, fetchOpts)).then((response) => {
			if (!response.ok) {
				throw new Error(`AI endpoint returned HTTP ${response.status}`);
			}
			return readBoundedResponseText(response, maxBytes);
		}).then((data) => {
			const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
			if (typeof content !== 'string') {
				throw new Error('Unexpected AI response format');
			}
			return content.trim();
		}).finally(() => {
			if (timer) {
				clearTimeout(timer);
			}
		});
	}
}

export function requestAiText(config, systemPrompt, userPrompt, fetchImpl, confirmSend) {
	const active = Object.assign({}, DEFAULT_AI_CONFIG, config || {}),
		isRemote = (active.provider === 'ollama' || active.provider === 'openai-compatible') && !isLoopbackUrl(active.endpoint),
		safeUserPrompt = isRemote ? redactForAi(userPrompt) : userPrompt;
	if (!active.provider || active.provider === 'none') {
		return Promise.reject(new Error('AI provider is disabled'));
	}
	if (active.provider !== 'chrome' && active.provider !== 'ollama' && active.provider !== 'openai-compatible') {
		return Promise.reject(new Error(`Unsupported AI provider: ${active.provider}`));
	}
	{
		const send = () => (active.provider === 'chrome'
				? callChromeBuiltInAi(systemPrompt, safeUserPrompt)
				: callOpenAiCompatible(active, systemPrompt, safeUserPrompt, fetchImpl)),
			needsConfirmation = isRemote && active.confirmExternalSend !== false;
		if (!needsConfirmation) {
			return send();
		}
		// Fail closed: with confirmation on, nothing is sent unless the user can be asked and agrees.
		if (typeof confirmSend !== 'function') {
			return Promise.reject(aiError('confirmation-unavailable', 'Remote AI send needs your confirmation, which this screen cannot ask for'));
		}
		{
			const preview = safeUserPrompt.length > 500 ? `${safeUserPrompt.slice(0, 500)}…` : safeUserPrompt;
			return Promise.resolve()
				.then(() => confirmSend(`Send redacted data to ${active.endpoint}?\n\nPreview:\n${preview}`))
				.catch(() => false)
				.then((confirmed) => {
					if (confirmed !== true) {
						throw aiError('cancelled', 'External AI request cancelled by user');
					}
					return send();
				});
		}
	}
}

export function aiError(code, message) {
	const error = new Error(message);
	error.code = code;
	return error;
}

// A short, user-facing reason for falling back to local results (CQ-04).
export function describeAiFailure(error) {
	if (!error) {
		return 'AI unavailable';
	}
	if (error.code === 'cancelled') {
		return 'you cancelled the AI request';
	}
	if (error.code === 'confirmation-unavailable') {
		return 'remote AI needs confirmation';
	}
	if (error.name === 'AbortError') {
		return 'AI request timed out';
	}
	if (error instanceof SyntaxError) {
		return 'AI returned invalid JSON';
	}
	return String(error.message || error).slice(0, 120);
}

export function requestAiJson(config, systemPrompt, userPrompt, fetchImpl, confirmSend) {
	return requestAiText(config, systemPrompt, userPrompt, fetchImpl, confirmSend).then((text) => {
		const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
		return JSON.parse(cleaned);
	});
}
