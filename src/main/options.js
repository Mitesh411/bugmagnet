import { ChromeBrowserInterface } from '../lib/chrome-browser-interface.js';
import { initConfigWidget } from '../lib/init-config-widget.js';
import { initSessionLogWidget } from '../lib/init-session-log-widget.js';
import { SessionLog } from '../lib/session-log.js';

const download = function (fileName, mimeType, text) {
	const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` })),
		link = document.createElement('a');
	link.href = url;
	link.download = fileName;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
};

document.addEventListener('DOMContentLoaded', () => {
	initConfigWidget(document.getElementById('main'), new ChromeBrowserInterface(chrome));
	initSessionLogWidget(document.getElementById('session-log'), new SessionLog(chrome.storage.local), download);
});
