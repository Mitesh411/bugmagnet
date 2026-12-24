import { describeAiFailure, requestAiText } from './ai-provider.js';
import { markdownInline, sessionLogToBugReport, sessionLogToCypress, sessionLogToPlaywright } from './session-log.js';

export const HEURISTIC_CATEGORIES = [
		'Boundaries',
		'Encoding & i18n',
		'Empty & Whitespace',
		'Security & Adversarial',
		'Format & Domain',
		'Validation State'
	],
	SUGGESTIONS_BY_CATEGORY = {
		'Boundaries': 'Try exact maxlength, maxlength + 1, min - step, max + step, or 64 KB text overflow.',
		'Encoding & i18n': 'Try accented Latin, CJK/Arabic RTL text, BiDi isolates, or ZWJ emoji sequences.',
		'Empty & Whitespace': 'Try empty string, leading/trailing spaces, tabs, and whitespace-only values.',
		'Security & Adversarial': 'Try SQLi, XSS, SSTI ({{7*7}}), NoSQL, CSV formula injection, or LLM prompt injection.',
		'Format & Domain': 'Try valid/invalid domain edge cases (emails, dates/leap days, E.164 phones, 3DS2 cards).',
		'Validation State': 'Trigger client-side validation failure (invalid format/pattern) and verify error messaging.'
	};

function classifyEntryHeuristics(entry) {
	const found = new Set(),
		menu = String(entry.menu || '').toLowerCase(),
		value = String(entry.value || ''),
		len = Number(entry.valueLength || value.length);
	if (len === 0 || /^\s+$/.test(value) || /^\s|\s$|[\t\n]/.test(value) || /whitespace|empty/.test(menu)) {
		found.add('Empty & Whitespace');
	}
	if (len >= 128 || /maxlength|minlength|boundary|size|overflow|32k|64k|y2038|epoch|min|max|token/.test(menu) || /^-?\d+(?:\.\d+)?$/.test(value)) {
		found.add('Boundaries');
	}
	if (/[^\x20-\x7E\t\r\n]/.test(value) || /unicode|rtl|bidi|emoji|cyrillic|arabic|chinese|japanese|thai|hindi|accent|charset/.test(menu)) {
		found.add('Encoding & i18n');
	}
	if (/<script|drop table|\{\{.*\}\}|\$ne|__proto__|\.\.\/|javascript:|169\.254\.169\.254|ignore all previous|system prompt|^=cmd/i.test(value) ||
		/injection|xss|ssti|ssrf|traversal|pollution|formula|jailbreak|prompt|exfiltration|red-team|exploit/.test(menu)) {
		found.add('Security & Adversarial');
	}
	if (/@|https?:\/\/|^\+\d|^\d{4}-\d{2}-\d{2}|^\d{13,19}$/.test(value) || /email|url|card|visa|mastercard|3ds2|phone|date|leap|post code|currency/.test(menu)) {
		found.add('Format & Domain');
	}
	if (entry.field && entry.field.valid === false) {
		found.add('Validation State');
	}
	return Array.from(found);
}

function fieldKey(entry) {
	const f = entry.field;
	if (!f) {
		return 'Unattached / Clipboard';
	}
	return f.label || f.selector || f.name || f.id || f.tag || 'Unknown field';
}

export function analyzeCoverageGaps(entries) {
	const byField = {},
		lines = ['## Exploratory Coverage Gap Coach', ''];
	(entries || []).forEach((entry) => {
		const key = fieldKey(entry),
			hits = classifyEntryHeuristics(entry);
		if (!byField[key]) {
			byField[key] = new Set();
		}
		hits.forEach(h => byField[key].add(h));
	});
	{
		const fields = Object.keys(byField).map((name) => {
			const tested = HEURISTIC_CATEGORIES.filter(cat => byField[name].has(cat)),
				missing = HEURISTIC_CATEGORIES.filter(cat => !byField[name].has(cat)),
				suggestions = missing.map(cat => `${cat}: ${SUGGESTIONS_BY_CATEGORY[cat]}`);
			return { field: name, tested, missing, suggestions };
		});
		if (!fields.length) {
			lines.push('No recorded session entries to analyze yet.');
			return { fields: [], summaryMarkdown: lines.join('\n') + '\n' };
		}
		fields.forEach((f) => {
			// Field labels come from the tested page, so they are escaped (SEC-05).
			lines.push(`### ${markdownInline(f.field)} (${f.tested.length}/${HEURISTIC_CATEGORIES.length} heuristics covered)`);
			lines.push(`- **Covered:** ${f.tested.length ? f.tested.join(', ') : 'None'}`);
			lines.push(`- **Missing:** ${f.missing.length ? f.missing.join(', ') : 'All core heuristics covered!'}`);
			if (f.suggestions.length) {
				lines.push('- **Next tests to try:**');
				f.suggestions.slice(0, 3).forEach(s => lines.push(`  - ${s}`));
			}
			lines.push('');
		});
		return { fields, summaryMarkdown: lines.join('\n') };
	}
}

export function runCoverageGapCoach(entries, aiConfig, fetchImpl, confirmSend) {
	const analysis = analyzeCoverageGaps(entries),
		systemPrompt = 'You are a Senior QA Exploratory Testing Coach. Given a field-by-field heuristic coverage summary, provide 3-5 concise, high-signal follow-up edge cases in Markdown bullet points.',
		userPrompt = analysis.summaryMarkdown;
	if (!aiConfig || !aiConfig.provider || aiConfig.provider === 'none' || !analysis.fields.length) {
		return Promise.resolve({ source: 'deterministic', analysis, markdown: analysis.summaryMarkdown });
	}
	return requestAiText(aiConfig, systemPrompt, userPrompt, fetchImpl, confirmSend)
		.then(aiNotes => ({
			source: aiConfig.provider,
			analysis,
			markdown: `${analysis.summaryMarkdown}### AI Coach Recommendations\n\n${aiNotes}\n`
		}))
		.catch(err => ({ source: 'deterministic', analysis, markdown: analysis.summaryMarkdown, fallbackReason: describeAiFailure(err) }));
}

export function draftBugReportWithCopilot(entries, observation, aiConfig, generatedAt, fetchImpl, confirmSend) {
	let report = sessionLogToBugReport(entries || [], generatedAt);
	if (typeof observation === 'string' && observation.trim()) {
		// A replacer function keeps "$&" and similar in the text literal; the text is escaped like other report fields.
		const safeObservation = markdownInline(observation.trim());
		report = report.replace(
			'- _Describe the observed bug / error here._',
			() => `- ${safeObservation}`
		);
	}
	if (!aiConfig || !aiConfig.provider || aiConfig.provider === 'none' || !(entries && entries.length)) {
		return Promise.resolve({ source: 'deterministic', markdown: report });
	}
	const systemPrompt = 'You are a Senior QA Engineer. Refine the following exploratory session log into a crisp, engineering-ready Markdown bug report with Title, Summary, Environment, Steps to Reproduce, Expected Result, and Actual Result. Preserve exact test inputs.',
		userPrompt = report;
	return requestAiText(aiConfig, systemPrompt, userPrompt, fetchImpl, confirmSend)
		.then(refined => ({ source: aiConfig.provider, markdown: refined }))
		.catch(err => ({ source: 'deterministic', markdown: report, fallbackReason: describeAiFailure(err) }));
}

// Form controls have a value; anything else (contenteditable, role=textbox) only has text (BUG-05).
function isFormControl(field) {
	return ['input', 'textarea', 'select'].includes(String(field.tag || '').toLowerCase());
}

function jsLiteral(value) {
	return JSON.stringify(String(value === undefined || value === null ? '' : value))
		.replace(/\u2028/g, '\\u2028')
		.replace(/\u2029/g, '\\u2029');
}

// Walks the generated test and adds one assertion after each step that targeted a captured field.
// stepPattern captures the target expression; skipPattern marks steps without a captured field.
function addAssertions(code, entries, stepPattern, skipPattern, assertionFor) {
	const out = [];
	let stepIndex = 0;
	code.split('\n').forEach((line) => {
		const match = stepPattern.exec(line);
		out.push(line);
		if (match) {
			const entry = entries[stepIndex++],
				assertion = entry && entry.field ? assertionFor(match[1], entry) : '';
			if (assertion) {
				out.push(assertion);
			}
		} else if (skipPattern.test(line)) {
			stepIndex++;
		}
	});
	return out.join('\n');
}

function buildRefinedPlaywright(entries, generatedAt) {
	return addAssertions(sessionLogToPlaywright(entries, generatedAt), entries, /^\tawait (.+)\.fill\(/, /^\t\/\/ Target field not captured/, (locator, entry) => {
		const formControl = isFormControl(entry.field);
		if (entry.field.valid === false && formControl) {
			return `\texpect(await ${locator}.evaluate(el => el.validity.valid)).toBe(false);`;
		}
		if (entry.field.valid === true) {
			return formControl
				? `\tawait expect(${locator}).toHaveValue(${jsLiteral(entry.value)});`
				: `\tawait expect(${locator}).toHaveText(${jsLiteral(entry.value)});`;
		}
		return '';
	});
}

function buildRefinedCypress(entries, generatedAt) {
	return addAssertions(sessionLogToCypress(entries, generatedAt), entries, /^\t\t(cy\..+?)\.clear\(\)/, /^\t\t\/\/ Target field not captured/, (target, entry) => {
		const formControl = isFormControl(entry.field);
		if (entry.field.valid === false && formControl) {
			return `\t\t${target}.then($el => expect($el[0].checkValidity()).to.equal(false));`;
		}
		if (entry.field.valid === true) {
			return formControl
				? `\t\t${target}.should('have.value', ${jsLiteral(entry.value)});`
				: `\t\t${target}.should('have.text', ${jsLiteral(entry.value)});`;
		}
		return '';
	});
}

export function refineAutomatedTestWithCopilot(entries, framework, aiConfig, generatedAt, fetchImpl, confirmSend) {
	const target = framework === 'cypress' ? 'cypress' : 'playwright',
		deterministic = target === 'cypress'
			? buildRefinedCypress(entries || [], generatedAt)
			: buildRefinedPlaywright(entries || [], generatedAt),
		systemPrompt = `You are a Principal SDET. Refine this ${target} test into clean, resilient test code using accessible locators (getByRole/getByLabel/getByTestId) and meaningful assertions. Return code only.`,
		userPrompt = deterministic;
	if (!aiConfig || !aiConfig.provider || aiConfig.provider === 'none' || !(entries && entries.length)) {
		return Promise.resolve({ source: 'deterministic', code: deterministic });
	}
	return requestAiText(aiConfig, systemPrompt, userPrompt, fetchImpl, confirmSend)
		.then(refined => ({ source: aiConfig.provider, code: refined }))
		.catch(err => ({ source: 'deterministic', code: deterministic, fallbackReason: describeAiFailure(err) }));
}
