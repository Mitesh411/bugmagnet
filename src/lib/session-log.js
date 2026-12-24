// Records the values used during an exploratory testing session.
// Everything stays in the browser's local extension storage; nothing is sent anywhere.
export const SESSION_LOG_KEY = 'sessionLog',
	SESSION_LOG_ENABLED_KEY = 'sessionLogEnabled',
	MAX_ENTRIES = 1000,
	MAX_VALUE_LENGTH = 1000;

// `storage` is a chrome.storage area (local) with promise-returning get/set/remove.
export function SessionLog(storage, now) {
	let writeQueue = Promise.resolve();
	const instance = this,
		currentTime = now || (() => new Date()),
		readEntries = function () {
			return storage.get(SESSION_LOG_KEY).then(result => (result && Array.isArray(result[SESSION_LOG_KEY])) ? result[SESSION_LOG_KEY] : []);
		},
		// Runs read-modify-write operations one at a time, so two quick injections
		// (or a note edit during an injection) cannot overwrite each other.
		enqueueWrite = function (op) {
			const next = writeQueue.then(op, op);
			writeQueue = next.catch(() => {});
			return next;
		};
	instance.isEnabled = function () {
		return storage.get(SESSION_LOG_ENABLED_KEY).then(result => !!(result && result[SESSION_LOG_ENABLED_KEY]));
	};
	instance.setEnabled = function (enabled) {
		return storage.set({ [SESSION_LOG_ENABLED_KEY]: !!enabled });
	};
	instance.getEntries = readEntries;
	instance.clear = function () {
		return enqueueWrite(() => storage.remove(SESSION_LOG_KEY));
	};
	instance.setNote = function (index, note) {
		return enqueueWrite(() => readEntries().then((entries) => {
			if (index < 0 || index >= entries.length) {
				return false;
			}
			const updated = entries.slice(),
				trimmed = typeof note === 'string' ? note.trim() : '',
				entry = Object.assign({}, updated[index]);
			if (trimmed) {
				entry.note = trimmed;
			} else {
				delete entry.note;
			}
			updated[index] = entry;
			return storage.set({ [SESSION_LOG_KEY]: updated }).then(() => true);
		}));
	};
	instance.record = function (details) {
		return instance.isEnabled().then((enabled) => {
			if (!enabled) {
				return false;
			}
			const value = typeof details.value === 'string' ? details.value : '',
				entry = {
					time: currentTime().toISOString(),
					pageUrl: details.pageUrl || '',
					frameUrl: (details.frameUrl && details.frameUrl !== details.pageUrl) ? details.frameUrl : '',
					menu: details.menu || '',
					mode: details.mode || '',
					value: value.length > MAX_VALUE_LENGTH ? value.substring(0, MAX_VALUE_LENGTH) : value,
					valueLength: value.length,
					field: details.field || null
				};
			if (typeof details.note === 'string' && details.note.trim()) {
				entry.note = details.note.trim();
			}
			return enqueueWrite(() => readEntries().then((entries) => {
				const updated = entries.concat([entry]).slice(-MAX_ENTRIES);
				return storage.set({ [SESSION_LOG_KEY]: updated }).then(() => true);
			}));
		});
	};
}

function describeFieldText(field) {
	if (!field) {
		return '';
	}
	const kind = field.type ? `${field.tag}[type=${field.type}]` : field.tag,
		identity = field.label || field.name || field.id;
	return [kind, identity ? `"${identity}"` : '', field.inShadowDom ? '(shadow DOM)' : ''].filter(Boolean).join(' ');
}

// Spreadsheets run cells that start with these characters as formulas, so prefix them with a quote.
function neutraliseFormula(text) {
	return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function csvCell(value) {
	const text = neutraliseFormula(String(value === undefined || value === null ? '' : value));
	return `"${text.replace(/"/g, '""')}"`;
}

export function sessionLogToCsv(entries) {
	const header = ['Time', 'Page URL', 'Frame URL', 'Menu item', 'Mode', 'Field', 'Value', 'Value length'],
		rows = entries.map(e => [e.time, e.pageUrl, e.frameUrl, e.menu, e.mode, describeFieldText(e.field), e.value, e.valueLength]);
	return [header].concat(rows).map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function markdownCell(value, maxLength) {
	let text = String(value === undefined || value === null ? '' : value);
	if (maxLength && text.length > maxLength) {
		text = `${text.substring(0, maxLength)}…`;
	}
	return text
		.replace(/\\/g, '\\\\')
		.replace(/\|/g, '\\|')
		.replace(/`/g, '\\`')
		.replace(/</g, '&lt;')
		.replace(/\r?\n/g, '\\n')
		.replace(/\t/g, '\\t');
}

export function sessionLogToMarkdown(entries, generatedAt) {
	const lines = [
		'# Bug Magnet session log',
		'',
		`Generated ${(generatedAt || new Date()).toISOString()} · ${entries.length} value${entries.length === 1 ? '' : 's'} used`,
		''
	];
	if (!entries.length) {
		lines.push('No values recorded.');
		return lines.join('\n') + '\n';
	}
	lines.push('| Time | Page | Field | Menu item | Mode | Value |', '| --- | --- | --- | --- | --- | --- |');
	entries.forEach((e) => {
		const value = markdownCell(e.value, 120) + (e.valueLength > 120 ? ` (${e.valueLength} chars)` : '');
		lines.push(`| ${markdownCell(e.time)} | ${markdownCell(e.frameUrl || e.pageUrl)} | ${markdownCell(describeFieldText(e.field))} | ${markdownCell(e.menu)} | ${markdownCell(e.mode)} | ${value} |`);
	});
	return lines.join('\n') + '\n';
}

function describeValidation(field) {
	if (!field || field.valid === null || field.valid === undefined) {
		return '';
	}
	if (field.valid) {
		return 'valid';
	}
	return field.validationMessage ? `invalid (${field.validationMessage})` : 'invalid';
}

function stripControlChars(input) {
	let out = '';
	for (let i = 0; i < input.length; i++) {
		const code = input.charCodeAt(i);
		if (code >= 0x20 && code !== 0x7F) {
			out += input[i];
		}
	}
	return out;
}

function markdownCodeSpan(value, maxLength) {
	let text = stripControlChars(
		String(value === undefined || value === null ? '' : value)
			.replace(/\r?\n/g, '\\n')
			.replace(/\t/g, '\\t')
	);
	if (maxLength && text.length > maxLength) {
		text = `${text.substring(0, maxLength)}…`;
	}
	const runs = text.match(/`+/g),
		longest = runs ? runs.reduce((max, run) => Math.max(max, run.length), 0) : 0,
		fence = '`'.repeat(longest + 1),
		needsPad = text.startsWith('`') || text.endsWith('`');
	return needsPad ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

export function markdownInline(value) {
	return markdownCell(value)
		.replace(/\[/g, '\\[')
		.replace(/\]/g, '\\]')
		.replace(/\*/g, '\\*')
		.replace(/_/g, '\\_');
}

export function sessionLogToBugReport(entries, generatedAt) {
	const pages = Array.from(new Set(entries.map(e => e.pageUrl).filter(Boolean))),
		lines = [
			'## Bug Report (Bug Magnet Exploratory Session)',
			'',
			`- **Generated:** ${(generatedAt || new Date()).toISOString()}`,
			`- **Pages tested:** ${pages.length ? pages.map(p => markdownCodeSpan(p)).join(', ') : 'N/A'}`,
			`- **Inputs recorded:** ${entries.length}`,
			''
		];
	if (!entries.length) {
		lines.push('No exploratory inputs recorded.');
		return lines.join('\n') + '\n';
	}
	lines.push('### Steps to Reproduce', '');
	let lastPage = '';
	entries.forEach((e, index) => {
		const stepParts = [],
			fieldText = describeFieldText(e.field),
			validation = describeValidation(e.field),
			valueSpan = markdownCodeSpan(e.value, 120) + (e.valueLength > 120 ? ` (${e.valueLength} chars)` : '');
		if (e.pageUrl && e.pageUrl !== lastPage) {
			stepParts.push(`On ${markdownCodeSpan(e.pageUrl)},`);
			lastPage = e.pageUrl;
		}
		stepParts.push(`${markdownInline(e.mode || 'inject')} **${markdownInline(e.menu)}**`);
		if (fieldText) {
			stepParts.push(`into ${markdownCodeSpan(fieldText)}`);
		}
		if (e.field && e.field.selector) {
			stepParts.push(`(selector: ${markdownCodeSpan(e.field.selector)})`);
		}
		stepParts.push(`with value ${valueSpan}`);
		if (validation) {
			stepParts.push(`[validation: ${markdownInline(validation)}]`);
		}
		if (e.note) {
			stepParts.push(`— Note: ${markdownInline(e.note)}`);
		}
		lines.push(`${index + 1}. ${stepParts.join(' ')}`);
	});
	lines.push(
		'',
		'### Test Data Summary',
		'',
		'| # | Field | Selector | Menu item | Validation | Value | Note |',
		'| --- | --- | --- | --- | --- | --- | --- |'
	);
	entries.forEach((e, index) => {
		const value = markdownCell(e.value, 80) + (e.valueLength > 80 ? ` (${e.valueLength} chars)` : ''),
			selector = (e.field && e.field.selector) || '',
			validation = describeValidation(e.field);
		lines.push(`| ${index + 1} | ${markdownCell(describeFieldText(e.field))} | ${markdownCell(selector)} | ${markdownCell(e.menu)} | ${markdownCell(validation)} | ${value} | ${markdownCell(e.note || '')} |`);
	});
	lines.push(
		'',
		'### Expected Result',
		'- _Describe the expected behavior here._',
		'',
		'### Actual Result',
		'- _Describe the observed bug / error here._'
	);
	return lines.join('\n') + '\n';
}

// U+2028 and U+2029 end a line in JavaScript, so they must not appear raw inside a // comment.
function commentLine(text) {
	return String(text || '').replace(/\r\n|[\n\r\u2028\u2029]/g, ' ');
}

// JSON.stringify leaves U+2028/U+2029 raw; escape them so the literal is safe anywhere, comments included.
function jsString(value) {
	return JSON.stringify(String(value === undefined || value === null ? '' : value))
		.replace(/\u2028/g, '\\u2028')
		.replace(/\u2029/g, '\\u2029');
}

function truncationNote(entry) {
	return entry.valueLength > String(entry.value || '').length
		? `Value truncated in the session log: ${String(entry.value || '').length} of ${entry.valueLength} characters recorded`
		: '';
}

// Matches the iframe by its URL without query string or fragment, which survive less reliably.
function frameSelector(frameUrl) {
	let src;
	try {
		const parsed = new URL(frameUrl);
		src = `${parsed.origin}${parsed.pathname}`;
	} catch (e) {
		src = String(frameUrl).split(/[?#]/)[0];
	}
	return `iframe[src*="${escapeCssAttr(src)}"]`;
}

function escapeCssAttr(value) {
	return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function formatIdCssSelector(id) {
	if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) {
		return `#${id}`;
	}
	return `[id="${escapeCssAttr(id)}"]`;
}

export function playwrightLocator(field, base) {
	const scope = base || 'page';
	if (!field) {
		return null;
	}
	if (field.testId) {
		return `${scope}.getByTestId(${jsString(field.testId)})`;
	}
	if (field.label) {
		return `${scope}.getByLabel(${jsString(field.label)})`;
	}
	if (field.placeholder) {
		return `${scope}.getByPlaceholder(${jsString(field.placeholder)})`;
	}
	if (field.selector) {
		return `${scope}.locator(${jsString(field.selector)})`;
	}
	if (field.id) {
		return `${scope}.locator(${jsString(formatIdCssSelector(field.id))})`;
	}
	if (field.name) {
		return `${scope}.locator(${jsString(`${field.tag || 'input'}[name="${escapeCssAttr(field.name)}"]`)})`;
	}
	return field.tag ? `${scope}.locator(${jsString(field.tag)})` : null;
}

export function playwrightScope(entry) {
	return entry && entry.frameUrl ? `page.frameLocator(${jsString(frameSelector(entry.frameUrl))})` : 'page';
}

export function sessionLogToPlaywright(entries, generatedAt) {
	const lines = [
		`// Generated by Bug Magnet on ${(generatedAt || new Date()).toISOString()}`,
		"import { test, expect } from '@playwright/test';",
		'',
		"test('Bug Magnet exploratory session', async ({ page }) => {"
	];
	if (!entries.length) {
		lines.push('\t// No values recorded.', '});');
		return lines.join('\n') + '\n';
	}
	let currentUrl = '';
	entries.forEach((e, index) => {
		const locator = playwrightLocator(e.field, playwrightScope(e)),
			validation = describeValidation(e.field),
			truncated = truncationNote(e);
		if (e.pageUrl && e.pageUrl !== currentUrl) {
			lines.push(`\tawait page.goto(${jsString(e.pageUrl)});`);
			currentUrl = e.pageUrl;
		}
		lines.push(`\t// Step ${index + 1}: ${commentLine(e.menu)} (${commentLine(e.mode || 'inject')})${validation ? ` [${commentLine(validation)}]` : ''}`);
		if (e.note) {
			lines.push(`\t// Note: ${commentLine(e.note)}`);
		}
		if (e.frameUrl) {
			lines.push(`\t// In iframe: ${commentLine(e.frameUrl)}`);
		}
		if (truncated) {
			lines.push(`\t// TODO: ${truncated}; replace the value below with the full payload.`);
		}
		if (locator) {
			lines.push(`\tawait ${locator}.fill(${jsString(e.value)});`);
		} else {
			lines.push(`\t// Target field not captured (${commentLine(e.mode || 'unknown')} mode); value: ${jsString(e.value)}`);
		}
	});
	lines.push('\t// Add assertions for expected application behavior below:', '\tawait expect(page).toHaveURL(/.*/);', '});');
	return lines.join('\n') + '\n';
}

function cypressSelector(field) {
	if (!field) {
		return null;
	}
	if (field.selector) {
		return field.selector;
	}
	if (field.testId) {
		return `[data-testid="${escapeCssAttr(field.testId)}"]`;
	}
	if (field.id) {
		return formatIdCssSelector(field.id);
	}
	if (field.name) {
		return `${field.tag || 'input'}[name="${escapeCssAttr(field.name)}"]`;
	}
	return field.tag || null;
}

export function sessionLogToCypress(entries, generatedAt) {
	const lines = [
		`// Generated by Bug Magnet on ${(generatedAt || new Date()).toISOString()}`,
		"describe('Bug Magnet exploratory session', () => {",
		"\tit('replays recorded exploratory inputs', () => {"
	];
	if (!entries.length) {
		lines.push('\t\t// No values recorded.', '\t});', '});');
		return lines.join('\n') + '\n';
	}
	let currentUrl = '';
	entries.forEach((e, index) => {
		const selector = cypressSelector(e.field),
			validation = describeValidation(e.field),
			truncated = truncationNote(e),
			target = selector && (e.frameUrl
				? `cy.get(${jsString(frameSelector(e.frameUrl))}).its('0.contentDocument.body').should('not.be.empty').then(cy.wrap).find(${jsString(selector)})`
				: `cy.get(${jsString(selector)})`);
		if (e.pageUrl && e.pageUrl !== currentUrl) {
			lines.push(`\t\tcy.visit(${jsString(e.pageUrl)});`);
			currentUrl = e.pageUrl;
		}
		lines.push(`\t\t// Step ${index + 1}: ${commentLine(e.menu)} (${commentLine(e.mode || 'inject')})${validation ? ` [${commentLine(validation)}]` : ''}`);
		if (e.note) {
			lines.push(`\t\t// Note: ${commentLine(e.note)}`);
		}
		if (e.frameUrl) {
			lines.push(`\t\t// In iframe: ${commentLine(e.frameUrl)} (cross-origin iframes need chromeWebSecurity: false)`);
		}
		if (truncated) {
			lines.push(`\t\t// TODO: ${truncated}; replace the value below with the full payload.`);
		}
		if (target && e.value === '') {
			// cy.type() throws on an empty string, so an empty value is just a clear.
			lines.push(`\t\t${target}.clear();`);
		} else if (target) {
			lines.push(`\t\t${target}.clear().type(${jsString(e.value)}, { parseSpecialCharSequences: false });`);
		} else {
			lines.push(`\t\t// Target field not captured (${commentLine(e.mode || 'unknown')} mode); value: ${jsString(e.value)}`);
		}
	});
	lines.push('\t});', '});');
	return lines.join('\n') + '\n';
}
