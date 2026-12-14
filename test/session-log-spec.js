import {
	SessionLog,
	sessionLogToBugReport,
	sessionLogToCsv,
	sessionLogToCypress,
	sessionLogToMarkdown,
	sessionLogToPlaywright,
	MAX_ENTRIES,
	MAX_VALUE_LENGTH
} from '../src/lib/session-log.js';
import { initSessionLogWidget, SESSION_LOG_PAGE_SIZE } from '../src/lib/init-session-log-widget.js';

const fakeStorageArea = function () {
	const data = {};
	return {
		data,
		get: key => Promise.resolve(key in data ? { [key]: data[key] } : {}),
		set: values => {
			Object.assign(data, JSON.parse(JSON.stringify(values)));
			return Promise.resolve();
		},
		remove: key => {
			delete data[key];
			return Promise.resolve();
		}
	};
};
const fixedTime = () => new Date('2027-01-15T10:30:00.000Z');

describe('SessionLog', () => {
	let storage, underTest;
	const details = {
		menu: 'Welsh',
		pageUrl: 'https://example.com/form',
		frameUrl: 'https://example.com/form',
		mode: 'inject',
		value: 'Llanfair',
		field: { tag: 'input', type: 'text', name: 'city', id: '', label: 'City', inShadowDom: false }
	};
	beforeEach(() => {
		storage = fakeStorageArea();
		underTest = new SessionLog(storage, fixedTime);
	});
	it('is disabled by default and records nothing', async () => {
		expect(await underTest.isEnabled()).toBe(false);
		expect(await underTest.record(details)).toBe(false);
		expect(await underTest.getEntries()).toEqual([]);
	});
	it('records entries when enabled', async () => {
		await underTest.setEnabled(true);
		await underTest.record(details);
		expect(await underTest.getEntries()).toEqual([{
			time: '2027-01-15T10:30:00.000Z',
			pageUrl: 'https://example.com/form',
			frameUrl: '',
			menu: 'Welsh',
			mode: 'inject',
			value: 'Llanfair',
			valueLength: 8,
			field: details.field
		}]);
	});
	it('keeps the frame URL when the value went into a different frame', async () => {
		await underTest.setEnabled(true);
		await underTest.record(Object.assign({}, details, { frameUrl: 'https://example.com/frame' }));
		expect((await underTest.getEntries())[0].frameUrl).toBe('https://example.com/frame');
	});
	it('stops recording when disabled again', async () => {
		await underTest.setEnabled(true);
		await underTest.record(details);
		await underTest.setEnabled(false);
		await underTest.record(details);
		expect((await underTest.getEntries()).length).toBe(1);
	});
	it('truncates long values but keeps their real length', async () => {
		await underTest.setEnabled(true);
		await underTest.record(Object.assign({}, details, { value: 'a'.repeat(MAX_VALUE_LENGTH + 500) }));
		const entry = (await underTest.getEntries())[0];
		expect(entry.value.length).toBe(MAX_VALUE_LENGTH);
		expect(entry.valueLength).toBe(MAX_VALUE_LENGTH + 500);
	});
	it('keeps only the most recent entries', async () => {
		await underTest.setEnabled(true);
		storage.data.sessionLog = Array.from({ length: MAX_ENTRIES }, (_, i) => ({ value: String(i) }));
		await underTest.record(details);
		const entries = await underTest.getEntries();
		expect(entries.length).toBe(MAX_ENTRIES);
		expect(entries[0].value).toBe('1');
		expect(entries.at(-1).value).toBe('Llanfair');
	});
	it('clears all entries', async () => {
		await underTest.setEnabled(true);
		await underTest.record(details);
		await underTest.clear();
		expect(await underTest.getEntries()).toEqual([]);
	});
	it('updates and clears optional step notes', async () => {
		await underTest.setEnabled(true);
		await underTest.record(details);
		await underTest.setNote(0, 'Triggered 500 error');
		expect((await underTest.getEntries())[0].note).toBe('Triggered 500 error');
		await underTest.setNote(0, '   ');
		expect((await underTest.getEntries())[0].note).toBeUndefined();
	});
});

describe('sessionLogToCsv', () => {
	const entry = {
		time: '2027-01-15T10:30:00.000Z', pageUrl: 'https://example.com/form', frameUrl: '', menu: 'SQL Injection', mode: 'inject',
		value: 'Robert\'); DROP TABLE "Students";--', valueLength: 33,
		field: { tag: 'input', type: 'text', name: 'name', id: '', label: '', inShadowDom: true }
	};
	it('writes a header and one quoted row per entry', () => {
		const lines = sessionLogToCsv([entry]).split('\r\n');
		expect(lines[0]).toBe('"Time","Page URL","Frame URL","Menu item","Mode","Field","Value","Value length"');
		expect(lines[1]).toBe('"2027-01-15T10:30:00.000Z","https://example.com/form","","SQL Injection","inject","input[type=text] ""name"" (shadow DOM)","Robert\'); DROP TABLE ""Students"";--","33"');
	});
	it('neutralises values a spreadsheet would run as formulas', () => {
		const csv = sessionLogToCsv([Object.assign({}, entry, { value: '=HYPERLINK("http://x")', menu: '+cmd', field: null })]);
		expect(csv).toContain('"\'=HYPERLINK(""http://x"")"');
		expect(csv).toContain('"\'+cmd"');
	});
	it('keeps newlines inside quoted cells', () => {
		const csv = sessionLogToCsv([Object.assign({}, entry, { value: 'a\nb' })]);
		expect(csv).toContain('"a\nb"');
	});
});

describe('sessionLogToMarkdown', () => {
	const entry = {
		time: '2027-01-15T10:30:00.000Z', pageUrl: 'https://example.com/form', frameUrl: '', menu: 'Tabs | newlines', mode: 'paste',
		value: 'Contains\tTabs\nAnd <b>`code`</b>', valueLength: 30, field: null
	};
	it('writes a table with one escaped row per entry', () => {
		const md = sessionLogToMarkdown([entry], fixedTime());
		expect(md).toContain('Generated 2027-01-15T10:30:00.000Z · 1 value used');
		expect(md).toContain('| Time | Page | Field | Menu item | Mode | Value |');
		expect(md).toContain('| 2027-01-15T10:30:00.000Z | https://example.com/form |  | Tabs \\| newlines | paste | Contains\\tTabs\\nAnd &lt;b>\\`code\\`&lt;/b> |');
	});
	it('shortens long values and states their length', () => {
		const md = sessionLogToMarkdown([Object.assign({}, entry, { value: 'x'.repeat(200), valueLength: 65537 })], fixedTime());
		expect(md).toContain(`${'x'.repeat(120)}… (65537 chars)`);
	});
	it('says when nothing was recorded', () => {
		expect(sessionLogToMarkdown([], fixedTime())).toContain('No values recorded.');
	});
});

describe('initSessionLogWidget', () => {
	let container, storage, sessionLog, download;
	beforeEach(async () => {
		container = document.createElement('div');
		container.innerHTML = '<form><input type="checkbox" role="session-log-enabled"><p role="session-log-count"></p>' +
			'<button role="session-log-export-md">md</button><button role="session-log-export-csv">csv</button><button role="session-log-clear">clear</button></form>';
		document.body.appendChild(container);
		storage = fakeStorageArea();
		sessionLog = new SessionLog(storage, fixedTime);
		await sessionLog.setEnabled(true);
		await sessionLog.record({ menu: 'Welsh', pageUrl: 'https://example.com', mode: 'inject', value: 'Llan' });
		download = jasmine.createSpy('download');
		await initSessionLogWidget(container, sessionLog, download, fixedTime);
	});
	afterEach(() => container.remove());
	const button = role => container.querySelector(`[role=${role}]`);
	const settle = () => new Promise(resolve => setTimeout(resolve, 10));
	it('shows whether logging is on and how many values are recorded', () => {
		expect(button('session-log-enabled').checked).toBe(true);
		expect(button('session-log-count').textContent).toBe('1 value recorded.');
	});
	it('turns logging off from the checkbox', async () => {
		button('session-log-enabled').click();
		await settle();
		expect(await sessionLog.isEnabled()).toBe(false);
	});
	it('exports Markdown', async () => {
		button('session-log-export-md').click();
		await settle();
		expect(download).toHaveBeenCalledWith('bugmagnet-session-2027-01-15T10-30-00-000Z.md', 'text/markdown', jasmine.stringContaining('| Welsh | inject | Llan |'));
	});
	it('exports CSV', async () => {
		button('session-log-export-csv').click();
		await settle();
		expect(download).toHaveBeenCalledWith('bugmagnet-session-2027-01-15T10-30-00-000Z.csv', 'text/csv', jasmine.stringContaining('"Welsh","inject","","Llan","4"'));
	});
	it('clears the log and disables the export buttons', async () => {
		button('session-log-clear').click();
		await settle();
		expect(await sessionLog.getEntries()).toEqual([]);
		expect(button('session-log-count').textContent).toBe('0 values recorded.');
		expect(button('session-log-export-md').disabled).toBe(true);
	});
});

describe('sessionLogToBugReport', () => {
	const entry = {
		time: '2027-01-15T10:30:00.000Z',
		pageUrl: 'https://example.com/signup',
		frameUrl: '',
		menu: 'SSTI (Jinja2/Twig)',
		mode: 'inject',
		value: '{{7*7}}',
		valueLength: 7,
		note: 'Returned 49 in toast',
		field: {
			tag: 'input', type: 'text', name: 'username', id: 'user',
			label: 'Username', selector: '#user', valid: false, validationMessage: 'Please match the requested format.'
		}
	};
	it('formats a Markdown bug report with steps, selector, validation state and note', () => {
		const report = sessionLogToBugReport([entry], fixedTime());
		expect(report).toContain('## Bug Report (Bug Magnet Exploratory Session)');
		expect(report).toContain('https://example.com/signup');
		expect(report).toContain('1. On `https://example.com/signup`, inject **SSTI (Jinja2/Twig)**');
		expect(report).toContain('(selector: `#user`)');
		expect(report).toContain('[validation: invalid (Please match the requested format.)]');
		expect(report).toContain('Note: Returned 49 in toast');
		expect(report).toContain('### Expected Result');
		expect(report).toContain('### Actual Result');
	});
});

describe('sessionLogToPlaywright', () => {
	it('generates Playwright steps using testId, label, placeholder, and selector priority', () => {
		const code = sessionLogToPlaywright([
			{
				pageUrl: 'https://example.com/form',
				menu: 'SQL Injection',
				mode: 'inject',
				value: "Robert'); DROP TABLE Students;--",
				note: 'Check API response',
				field: { tag: 'input', testId: 'name-field', label: 'Name', selector: '[data-testid="name-field"]', valid: true }
			},
			{
				pageUrl: 'https://example.com/form',
				menu: 'Valid email',
				mode: 'inject',
				value: 'email@domain.com',
				field: { tag: 'input', label: 'Email address', selector: '#email' }
			},
			{
				pageUrl: 'https://example.com/form',
				menu: 'Copy item',
				mode: 'copy',
				value: 'copied-val',
				field: null
			}
		], fixedTime());
		expect(code).toContain("import { test, expect } from '@playwright/test';");
		expect(code).toContain('await page.goto("https://example.com/form");');
		expect(code).toContain('await page.getByTestId("name-field").fill("Robert\'); DROP TABLE Students;--");');
		expect(code).toContain('// Note: Check API response');
		expect(code).toContain('await page.getByLabel("Email address").fill("email@domain.com");');
		expect(code).toContain('Target field not captured (copy mode)');
	});
});

describe('sessionLogToCypress', () => {
	it('generates Cypress steps with parseSpecialCharSequences disabled for special payloads', () => {
		const code = sessionLogToCypress([
			{
				pageUrl: 'https://example.com/form',
				menu: 'SSTI (Jinja2/Twig)',
				mode: 'inject',
				value: '{{7*7}}',
				field: { tag: 'input', selector: '#bio' }
			}
		], fixedTime());
		expect(code).toContain("describe('Bug Magnet exploratory session'");
		expect(code).toContain('cy.visit("https://example.com/form");');
		expect(code).toContain('cy.get("#bio").clear().type("{{7*7}}", { parseSpecialCharSequences: false });');
	});
	it('escapes special React useId() IDs in Playwright and Cypress fallback selectors (BUG-06)', () => {
		const entry = [{ pageUrl: 'https://example.com', menu: 'Test', mode: 'inject', value: 'v', field: { tag: 'input', id: ':r1:' } }];
		expect(sessionLogToPlaywright(entry, fixedTime())).toContain('page.locator("[id=\\":r1:\\"]")');
		expect(sessionLogToCypress(entry, fixedTime())).toContain('cy.get("[id=\\":r1:\\"]")');
	});
});

describe('initSessionLogWidget extended exports', () => {
	let container, storage, sessionLog, download, copyText;
	beforeEach(async () => {
		container = document.createElement('div');
		container.innerHTML = '<form><input type="checkbox" role="session-log-enabled"><p role="session-log-count"></p>' +
			'<p role="session-log-status"></p>' +
			'<button role="session-log-copy-bug-report">bug</button>' +
			'<button role="session-log-export-playwright">pw</button>' +
			'<button role="session-log-export-cypress">cy</button>' +
			'<button role="session-log-export-md">md</button><button role="session-log-export-csv">csv</button><button role="session-log-clear">clear</button>' +
			'<div role="session-log-entries"></div></form>';
		document.body.appendChild(container);
		storage = fakeStorageArea();
		sessionLog = new SessionLog(storage, fixedTime);
		await sessionLog.setEnabled(true);
		await sessionLog.record({
			menu: 'SSTI', pageUrl: 'https://example.com', mode: 'inject', value: '{{7*7}}',
			field: { tag: 'input', label: 'Bio', selector: '#bio' }
		});
		download = jasmine.createSpy('download');
		copyText = jasmine.createSpy('copyText').and.returnValue(Promise.resolve());
		await initSessionLogWidget(container, sessionLog, download, fixedTime, copyText);
	});
	afterEach(() => container.remove());
	const button = role => container.querySelector(`[role=${role}]`);
	const settle = () => new Promise(resolve => setTimeout(resolve, 10));
	it('copies bug report to clipboard and updates status', async () => {
		button('session-log-copy-bug-report').click();
		await settle();
		expect(copyText).toHaveBeenCalledWith(jasmine.stringContaining('## Bug Report (Bug Magnet Exploratory Session)'));
		expect(button('session-log-status').textContent).toBe('Bug report copied to clipboard.');
	});
	it('exports Playwright and Cypress snippets', async () => {
		button('session-log-export-playwright').click();
		button('session-log-export-cypress').click();
		await settle();
		expect(download).toHaveBeenCalledWith('bugmagnet-session-2027-01-15T10-30-00-000Z.spec.js', 'text/javascript', jasmine.stringContaining('page.getByLabel("Bio")'));
		expect(download).toHaveBeenCalledWith('bugmagnet-session-2027-01-15T10-30-00-000Z.cy.js', 'text/javascript', jasmine.stringContaining('cy.get("#bio")'));
	});
	it('persists optional notes edited in the entries list', async () => {
		const noteInput = container.querySelector('[role=session-log-note]');
		noteInput.value = 'Observed 500';
		noteInput.dispatchEvent(new Event('change'));
		await settle();
		expect((await sessionLog.getEntries())[0].note).toBe('Observed 500');
	});
	it('paginates large session logs and loads older entries on Show more', async () => {
		const many = Array.from({ length: SESSION_LOG_PAGE_SIZE + 15 }, (_, i) => ({
			time: '2027-01-15T10:30:00.000Z',
			pageUrl: 'https://example.com',
			frameUrl: '',
			menu: `Item ${i + 1}`,
			mode: 'inject',
			value: `v${i + 1}`,
			valueLength: 2,
			field: null
		}));
		storage.data.sessionLog = many;
		await initSessionLogWidget(container, sessionLog, download, fixedTime, copyText);
		expect(container.querySelectorAll('.session-log-entry').length).toBe(SESSION_LOG_PAGE_SIZE);
		const showMore = container.querySelector('[role=session-log-show-more]');
		expect(showMore).not.toBeNull();
		showMore.click();
		expect(container.querySelectorAll('.session-log-entry').length).toBe(SESSION_LOG_PAGE_SIZE + 15);
		expect(container.querySelector('[role=session-log-show-more]')).toBeNull();
	});
});
