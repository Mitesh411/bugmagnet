import { sessionLogToCsv, sessionLogToMarkdown } from './session-log.js';

// Wires the session log section of the options page.
// `download(fileName, mimeType, text)` saves a file for the user.
export function initSessionLogWidget(domElement, sessionLog, download, now) {
	const currentTime = now || (() => new Date()),
		checkbox = domElement.querySelector('[role=session-log-enabled]'),
		countElement = domElement.querySelector('[role=session-log-count]'),
		exportButtons = Array.from(domElement.querySelectorAll('[role=session-log-export-md], [role=session-log-export-csv], [role=session-log-clear]')),
		stamp = function () {
			return currentTime().toISOString().replace(/[:.]/g, '-');
		},
		refresh = function () {
			return sessionLog.getEntries().then((entries) => {
				countElement.textContent = entries.length === 1 ? '1 value recorded.' : `${entries.length} values recorded.`;
				exportButtons.forEach(button => button.disabled = !entries.length);
				return entries;
			});
		},
		exportAs = function (format) {
			return sessionLog.getEntries().then((entries) => {
				if (format === 'csv') {
					download(`bugmagnet-session-${stamp()}.csv`, 'text/csv', sessionLogToCsv(entries));
				} else {
					download(`bugmagnet-session-${stamp()}.md`, 'text/markdown', sessionLogToMarkdown(entries, currentTime()));
				}
			});
		};
	Array.from(domElement.querySelectorAll('form')).forEach(el => el.addEventListener('submit', e => e.preventDefault()));
	checkbox.addEventListener('change', () => sessionLog.setEnabled(checkbox.checked));
	domElement.querySelector('[role=session-log-export-md]').addEventListener('click', () => exportAs('md'));
	domElement.querySelector('[role=session-log-export-csv]').addEventListener('click', () => exportAs('csv'));
	domElement.querySelector('[role=session-log-clear]').addEventListener('click', () => sessionLog.clear().then(refresh));
	return sessionLog.isEnabled().then((enabled) => {
		checkbox.checked = enabled;
		return refresh();
	});
}
