import {
	sessionLogToBugReport,
	sessionLogToCsv,
	sessionLogToCypress,
	sessionLogToMarkdown,
	sessionLogToPlaywright
} from './session-log.js';
import {
	draftBugReportWithCopilot,
	refineAutomatedTestWithCopilot,
	runCoverageGapCoach
} from './session-copilot.js';

export const SESSION_LOG_PAGE_SIZE = 50;

// Wires the session log section of the options page.
// `download(fileName, mimeType, text)` saves a file for the user.
// `copyText(text)` copies text to the clipboard (optional; falls back to download).
// `getAiConfig()` returns the opt-in AI provider config (optional).
export function initSessionLogWidget(domElement, sessionLog, download, now, copyText, getAiConfig) {
	let visibleLimit = SESSION_LOG_PAGE_SIZE;
	const currentTime = now || (() => new Date()),
		checkbox = domElement.querySelector('[role=session-log-enabled]'),
		countElement = domElement.querySelector('[role=session-log-count]'),
		statusElement = domElement.querySelector('[role=session-log-status]'),
		entriesList = domElement.querySelector('[role=session-log-entries]'),
		observationInput = domElement.querySelector('[role=session-log-observation]'),
		copilotOutput = domElement.querySelector('[role=session-log-copilot-output]'),
		copilotCopyButton = domElement.querySelector('[role=session-log-copilot-copy]'),
		exportButtons = Array.from(domElement.querySelectorAll(
			'[role=session-log-export-md], [role=session-log-export-csv], [role=session-log-copy-bug-report], [role=session-log-export-playwright], [role=session-log-export-cypress], [role=session-log-copilot-bug], [role=session-log-copilot-test], [role=session-log-copilot-gaps], [role=session-log-clear]'
		)),
		bugReportButton = domElement.querySelector('[role=session-log-copy-bug-report]'),
		playwrightButton = domElement.querySelector('[role=session-log-export-playwright]'),
		cypressButton = domElement.querySelector('[role=session-log-export-cypress]'),
		copilotBugButton = domElement.querySelector('[role=session-log-copilot-bug]'),
		copilotTestButton = domElement.querySelector('[role=session-log-copilot-test]'),
		copilotFrameworkSelect = domElement.querySelector('[role=session-log-copilot-framework]'),
		copilotGapsButton = domElement.querySelector('[role=session-log-copilot-gaps]'),
		stamp = function () {
			return currentTime().toISOString().replace(/[:.]/g, '-');
		},
		showStatus = function (message) {
			if (!statusElement) {
				return;
			}
			statusElement.textContent = message;
		},
		setCopilotOutput = function (text, label) {
			if (copilotOutput) {
				copilotOutput.textContent = text;
			}
			if (copilotCopyButton) {
				copilotCopyButton.disabled = !text;
			}
			showStatus(label);
		},
		resolveAiConfig = function () {
			return typeof getAiConfig === 'function' ? Promise.resolve(getAiConfig()) : Promise.resolve(null);
		},
		// Fail closed: with no way to ask, nothing goes to a remote AI endpoint (SEC-02).
		confirmExternalSend = function (message) {
			return typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(message) === true : false;
		},
		sourceLabel = function (res) {
			return res.fallbackReason ? `${res.source}; AI not used: ${res.fallbackReason}` : res.source;
		},
		runCopilot = function (action) {
			return Promise.all([sessionLog.getEntries(), resolveAiConfig()]).then(([entries, aiConfig]) => {
				if (action === 'bug') {
					const obs = observationInput ? observationInput.value : '';
					return draftBugReportWithCopilot(entries, obs, aiConfig, currentTime(), null, confirmExternalSend)
						.then(res => setCopilotOutput(res.markdown, `Bug report drafted (${sourceLabel(res)}).`));
				}
				if (action === 'test') {
					const framework = copilotFrameworkSelect && copilotFrameworkSelect.value === 'cypress' ? 'cypress' : 'playwright',
						name = framework === 'cypress' ? 'Cypress' : 'Playwright';
					return refineAutomatedTestWithCopilot(entries, framework, aiConfig, currentTime(), null, confirmExternalSend)
						.then(res => setCopilotOutput(res.code, `${name} test refined (${sourceLabel(res)}).`));
				}
				if (action === 'gaps') {
					return runCoverageGapCoach(entries, aiConfig, null, confirmExternalSend)
						.then(res => setCopilotOutput(res.markdown, `Coverage gap analysis ready (${sourceLabel(res)}).`));
				}
			}).catch(e => showStatus(`Copilot failed: ${(e && e.message) || e}`));
		},
		renderEntries = function (entries) {
			if (!entriesList) {
				return;
			}
			const total = entries.length,
				startIndex = Math.max(0, total - visibleLimit),
				slice = entries.slice(startIndex);
			entriesList.innerHTML = '';
			slice.forEach((entry, offset) => {
				const index = startIndex + offset,
					row = document.createElement('div'),
					summary = document.createElement('div'),
					noteInput = document.createElement('input'),
					fieldLabel = entry.field && (entry.field.label || entry.field.selector || entry.field.name || entry.field.id || entry.field.tag);
				row.className = 'session-log-entry';
				summary.textContent = `${index + 1}. ${entry.menu || '(item)'}${fieldLabel ? ` → ${fieldLabel}` : ''} (${entry.mode || 'inject'})`;
				noteInput.type = 'text';
				noteInput.placeholder = 'Optional step note...';
				noteInput.value = entry.note || '';
				noteInput.setAttribute('role', 'session-log-note');
				noteInput.addEventListener('change', () => {
					if (typeof sessionLog.setNote === 'function') {
						sessionLog.setNote(index, noteInput.value);
					}
				});
				row.appendChild(summary);
				row.appendChild(noteInput);
				entriesList.appendChild(row);
			});
			if (startIndex > 0) {
				const moreBtn = document.createElement('button');
				moreBtn.type = 'button';
				moreBtn.setAttribute('role', 'session-log-show-more');
				moreBtn.textContent = `Show older entries (${startIndex} remaining)`;
				moreBtn.addEventListener('click', () => {
					visibleLimit += SESSION_LOG_PAGE_SIZE;
					renderEntries(entries);
				});
				entriesList.appendChild(moreBtn);
			}
		},
		refresh = function () {
			return sessionLog.getEntries().then((entries) => {
				countElement.textContent = entries.length === 1 ? '1 value recorded.' : `${entries.length} values recorded.`;
				exportButtons.forEach(button => button.disabled = !entries.length);
				renderEntries(entries);
				return entries;
			});
		},
		exportAs = function (format) {
			return sessionLog.getEntries().then((entries) => {
				if (format === 'csv') {
					download(`bugmagnet-session-${stamp()}.csv`, 'text/csv', sessionLogToCsv(entries));
				} else if (format === 'playwright') {
					download(`bugmagnet-session-${stamp()}.spec.js`, 'text/javascript', sessionLogToPlaywright(entries, currentTime()));
				} else if (format === 'cypress') {
					download(`bugmagnet-session-${stamp()}.cy.js`, 'text/javascript', sessionLogToCypress(entries, currentTime()));
				} else if (format === 'bug-report') {
					const report = sessionLogToBugReport(entries, currentTime());
					if (typeof copyText === 'function') {
						return Promise.resolve(copyText(report))
							.then(() => showStatus('Bug report copied to clipboard.'))
							.catch(() => {
								download(`bugmagnet-bug-report-${stamp()}.md`, 'text/markdown', report);
								showStatus('Clipboard unavailable; downloaded bug report instead.');
							});
					}
					download(`bugmagnet-bug-report-${stamp()}.md`, 'text/markdown', report);
				} else {
					download(`bugmagnet-session-${stamp()}.md`, 'text/markdown', sessionLogToMarkdown(entries, currentTime()));
				}
			});
		};
	Array.from(domElement.querySelectorAll('form')).forEach(el => el.addEventListener('submit', e => e.preventDefault()));
	checkbox.addEventListener('change', () => sessionLog.setEnabled(checkbox.checked));
	domElement.querySelector('[role=session-log-export-md]').addEventListener('click', () => exportAs('md'));
	domElement.querySelector('[role=session-log-export-csv]').addEventListener('click', () => exportAs('csv'));
	if (bugReportButton) {
		bugReportButton.addEventListener('click', () => exportAs('bug-report'));
	}
	if (playwrightButton) {
		playwrightButton.addEventListener('click', () => exportAs('playwright'));
	}
	if (cypressButton) {
		cypressButton.addEventListener('click', () => exportAs('cypress'));
	}
	if (copilotBugButton) {
		copilotBugButton.addEventListener('click', () => runCopilot('bug'));
	}
	if (copilotTestButton) {
		copilotTestButton.addEventListener('click', () => runCopilot('test'));
	}
	if (copilotGapsButton) {
		copilotGapsButton.addEventListener('click', () => runCopilot('gaps'));
	}
	if (copilotCopyButton && copilotOutput) {
		copilotCopyButton.disabled = true;
		copilotCopyButton.addEventListener('click', () => {
			const text = copilotOutput.textContent || '';
			if (!text) {
				return;
			}
			if (typeof copyText === 'function') {
				Promise.resolve(copyText(text))
					.then(() => showStatus('Copilot output copied to clipboard.'))
					.catch(() => showStatus('Clipboard unavailable; select the output and copy it manually.'));
			}
		});
	}
	domElement.querySelector('[role=session-log-clear]').addEventListener('click', () => sessionLog.clear().then(refresh));
	return sessionLog.isEnabled().then((enabled) => {
		checkbox.checked = enabled;
		return refresh();
	});
}
