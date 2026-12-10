// Records the values used during an exploratory testing session.
// Everything stays in the browser's local extension storage; nothing is sent anywhere.
export const SESSION_LOG_KEY = 'sessionLog',
	SESSION_LOG_ENABLED_KEY = 'sessionLogEnabled',
	MAX_ENTRIES = 1000,
	MAX_VALUE_LENGTH = 1000;

// `storage` is a chrome.storage area (local) with promise-returning get/set/remove.
export function SessionLog(storage, now) {
	const instance = this,
		currentTime = now || (() => new Date()),
		readEntries = function () {
			return storage.get(SESSION_LOG_KEY).then(result => (result && Array.isArray(result[SESSION_LOG_KEY])) ? result[SESSION_LOG_KEY] : []);
		};
	instance.isEnabled = function () {
		return storage.get(SESSION_LOG_ENABLED_KEY).then(result => !!(result && result[SESSION_LOG_ENABLED_KEY]));
	};
	instance.setEnabled = function (enabled) {
		return storage.set({ [SESSION_LOG_ENABLED_KEY]: !!enabled });
	};
	instance.getEntries = readEntries;
	instance.clear = function () {
		return storage.remove(SESSION_LOG_KEY);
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
			return readEntries().then((entries) => {
				const updated = entries.concat([entry]).slice(-MAX_ENTRIES);
				return storage.set({ [SESSION_LOG_KEY]: updated }).then(() => true);
			});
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
