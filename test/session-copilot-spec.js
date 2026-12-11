import {
	analyzeCoverageGaps,
	draftBugReportWithCopilot,
	refineAutomatedTestWithCopilot,
	runCoverageGapCoach
} from '../src/lib/session-copilot.js';

describe('AI Session Copilot (P2.4)', () => {
	const fixedTime = () => new Date('2027-01-15T10:30:00.000Z'),
		sampleEntries = [
			{
				time: '2027-01-15T10:29:00.000Z',
				pageUrl: 'https://example.com/register',
				menu: 'SQL Injection',
				mode: 'inject',
				value: "Robert'); DROP TABLE Students;--",
				valueLength: 31,
				field: { tag: 'input', type: 'text', label: 'Username', selector: '#user', valid: true }
			},
			{
				time: '2027-01-15T10:29:30.000Z',
				pageUrl: 'https://example.com/register',
				menu: 'Invalid email',
				mode: 'inject',
				value: 'plainaddress',
				valueLength: 12,
				field: { tag: 'input', type: 'email', label: 'Email', selector: '#email', valid: false, validationMessage: 'Enter an email' }
			}
		];

	it('identifies covered and missing exploratory heuristics per field', () => {
		const result = analyzeCoverageGaps(sampleEntries);
		expect(result.fields.length).toBe(2);
		const username = result.fields.find(f => f.field === 'Username');
		const email = result.fields.find(f => f.field === 'Email');
		expect(username.tested).toContain('Security & Adversarial');
		expect(username.missing).toContain('Encoding & i18n');
		expect(username.missing).toContain('Empty & Whitespace');
		expect(email.tested).toContain('Validation State');
		expect(result.summaryMarkdown).toContain('## Exploratory Coverage Gap Coach');
	});
	it('drafts a bug report incorporating tester observations in deterministic mode', async () => {
		const res = await draftBugReportWithCopilot(sampleEntries, 'Server returned HTTP 500 on submit', { provider: 'none' }, fixedTime());
		expect(res.source).toBe('deterministic');
		expect(res.markdown).toContain('Server returned HTTP 500 on submit');
		expect(res.markdown).toContain('### Steps to Reproduce');
	});
	it('refines Playwright tests with validation and value assertions', async () => {
		const res = await refineAutomatedTestWithCopilot(sampleEntries, 'playwright', { provider: 'none' }, fixedTime());
		expect(res.source).toBe('deterministic');
		expect(res.code).toContain('await expect(page.getByLabel("Username")).toHaveValue("Robert\'); DROP TABLE Students;--");');
		expect(res.code).toContain('await expect(page.getByLabel("Email")).toHaveJSProperty(\'validity.valid\', false);');
	});
	it('enriches Coverage Gap Coach output when an AI provider is enabled', async () => {
		const fakeFetch = () => Promise.resolve({
			ok: true,
			json: () => Promise.resolve({
				choices: [{ message: { content: '- Try RTL override on Username' } }]
			})
		});
		const res = await runCoverageGapCoach(
			sampleEntries,
			{ provider: 'ollama', endpoint: 'http://localhost:11434/v1/chat/completions', model: 'llama3.2' },
			fakeFetch
		);
		expect(res.source).toBe('ollama');
		expect(res.markdown).toContain('### AI Coach Recommendations');
		expect(res.markdown).toContain('Try RTL override on Username');
	});
});
