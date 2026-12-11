// Opt-in, privacy-first AI provider abstraction.
// Defaults to 'none' (100% offline deterministic mode).
export const AI_CONFIG_KEY = 'aiConfig',
	DEFAULT_AI_CONFIG = {
		provider: 'none',
		endpoint: 'http://localhost:11434/v1/chat/completions',
		model: 'llama3.2',
		apiKey: ''
	};

export function redactForAi(text) {
	if (typeof text !== 'string' || !text) {
		return '';
	}
	return text
		.replace(/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]')
		.replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
		.replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]')
		.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_SSN]')
		.replace(/\b(?:\d[ -]*?){13,19}\b/g, '[REDACTED_CARD]')
		.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]');
}

export function loadAiConfig(storage) {
	if (!storage || typeof storage.get !== 'function') {
		return Promise.resolve(Object.assign({}, DEFAULT_AI_CONFIG));
	}
	return Promise.resolve(storage.get(AI_CONFIG_KEY))
		.then(result => Object.assign({}, DEFAULT_AI_CONFIG, (result && result[AI_CONFIG_KEY]) || {}))
		.catch(() => Object.assign({}, DEFAULT_AI_CONFIG));
}

export function saveAiConfig(storage, config) {
	const sanitized = {
		provider: (config && config.provider) || 'none',
		endpoint: (config && typeof config.endpoint === 'string' && config.endpoint.trim()) || DEFAULT_AI_CONFIG.endpoint,
		model: (config && typeof config.model === 'string' && config.model.trim()) || DEFAULT_AI_CONFIG.model,
		apiKey: (config && typeof config.apiKey === 'string') ? config.apiKey.trim() : ''
	};
	return Promise.resolve(storage.set({ [AI_CONFIG_KEY]: sanitized })).then(() => sanitized);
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

function callOpenAiCompatible(config, systemPrompt, userPrompt, fetchImpl) {
	const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null),
		headers = { 'Content-Type': 'application/json' };
	if (!doFetch) {
		return Promise.reject(new Error('Fetch API is unavailable'));
	}
	if (!/^https?:\/\//i.test(config.endpoint || '')) {
		return Promise.reject(new Error('AI endpoint must start with http:// or https://'));
	}
	if (config.apiKey) {
		headers.Authorization = `Bearer ${config.apiKey}`;
	}
	return doFetch(config.endpoint, {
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
	}).then((response) => {
		if (!response.ok) {
			throw new Error(`AI endpoint returned HTTP ${response.status}`);
		}
		return response.json();
	}).then((data) => {
		const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
		if (typeof content !== 'string') {
			throw new Error('Unexpected AI response format');
		}
		return content.trim();
	});
}

export function requestAiText(config, systemPrompt, userPrompt, fetchImpl) {
	const active = Object.assign({}, DEFAULT_AI_CONFIG, config || {}),
		safeUserPrompt = active.provider === 'openai-compatible' ? redactForAi(userPrompt) : userPrompt;
	if (!active.provider || active.provider === 'none') {
		return Promise.reject(new Error('AI provider is disabled'));
	}
	if (active.provider === 'chrome') {
		return callChromeBuiltInAi(systemPrompt, safeUserPrompt);
	}
	if (active.provider === 'ollama' || active.provider === 'openai-compatible') {
		return callOpenAiCompatible(active, systemPrompt, safeUserPrompt, fetchImpl);
	}
	return Promise.reject(new Error(`Unsupported AI provider: ${active.provider}`));
}

export function requestAiJson(config, systemPrompt, userPrompt, fetchImpl) {
	return requestAiText(config, systemPrompt, userPrompt, fetchImpl).then((text) => {
		const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
		return JSON.parse(cleaned);
	});
}
