import { injectValueRequestHandler } from './inject-value-request-handler.js';
import { pasteRequestHandler } from './paste-request-handler.js';
import { copyRequestHandler } from './copy-request-handler.js';
import { getRequestValue } from './get-request-value.js';
import { generateFieldEdgeCases } from './smart-field-edge-cases.js';

const modeNames = {
	injectValue: 'inject',
	paste: 'paste',
	copy: 'copy'
};

export function ContextMenu(standardConfig, browserInterface, menuBuilder, processMenuObject, pasteSupported, sessionLog, aiRedTeamConfig) {
	let handlerType = 'injectValue',
		storageListenerWired = false;
	const instance = this,
		handlerMenus = {},
		handlers = {
			injectValue: injectValueRequestHandler,
			paste: pasteRequestHandler,
			copy: copyRequestHandler
		},
		persistMode = function (mode) {
			if (typeof browserInterface.saveMode === 'function') {
				return browserInterface.saveMode(mode);
			}
			return Promise.resolve();
		},
		restoreMode = function () {
			if (typeof browserInterface.getModeAsync !== 'function') {
				return Promise.resolve();
			}
			return Promise.resolve(browserInterface.getModeAsync()).then((savedMode) => {
				if (savedMode && handlers[savedMode] && (savedMode !== 'paste' || pasteSupported)) {
					handlerType = savedMode;
				}
			});
		},
		trackReady = function (promise) {
			if (typeof menuBuilder.whenReady === 'function') {
				return menuBuilder.whenReady(promise);
			}
			return promise;
		},
		recordInSessionLog = function (requestValue, clickInfo, mode, field) {
			if (!sessionLog) {
				return;
			}
			return sessionLog.record({
				menu: clickInfo && clickInfo.title,
				pageUrl: clickInfo && clickInfo.pageUrl,
				frameUrl: clickInfo && clickInfo.frameUrl,
				mode: modeNames[mode],
				value: getRequestValue(requestValue),
				field: mode === 'injectValue' ? field : null
			}).catch((e) => console.warn('Bug Magnet could not update the session log', e));
		},
		onClick = function (tabId, itemMenuValue, clickInfo) {
			const falsyButNotEmpty = function (v) {
					return !v && typeof (v) !== 'string';
				},
				toValue = function (value) {
					if (typeof (value) === 'string') {
						return { '_type': 'literal', 'value': value};
					}
					return value;
				},
				requestValue = toValue(itemMenuValue),
				mode = handlerType,
				frameId = clickInfo && typeof clickInfo.frameId === 'number' ? clickInfo.frameId : undefined;
			if (falsyButNotEmpty(requestValue)) {
				return;
			}
			return Promise.resolve(
				frameId !== undefined
					? handlers[mode](browserInterface, tabId, requestValue, frameId)
					: handlers[mode](browserInterface, tabId, requestValue)
			).then(result => recordInSessionLog(requestValue, clickInfo, mode, result));
		},
		turnOnPasting = function () {
			return browserInterface.requestPermissions(['clipboardRead', 'clipboardWrite'])
				.then(() => {
					handlerType = 'paste';
					return persistMode('paste');
				})
				.catch(() => {
					browserInterface.showMessage('Could not access clipboard');
					menuBuilder.selectChoice(handlerMenus.injectValue);
				});
		},
		turnOffPasting = function () {
			handlerType = 'injectValue';
			return Promise.resolve(persistMode('injectValue'))
				.then(() => browserInterface.removePermissions(['clipboardRead', 'clipboardWrite']));
		},
		turnOnCopy = function () {
			if (typeof browserInterface.requestPermissions === 'function') {
				return browserInterface.requestPermissions(['clipboardWrite'])
					.then(() => {
						handlerType = 'copy';
						return persistMode('copy');
					})
					.catch(() => {
						browserInterface.showMessage('Could not access clipboard');
						menuBuilder.selectChoice(handlerMenus.injectValue);
					});
			}
			handlerType = 'copy';
			return persistMode('copy');
		},
		loadAdditionalMenus = function (additionalMenus, rootMenu) {
			if (additionalMenus && Array.isArray(additionalMenus) && additionalMenus.length) {
				additionalMenus.forEach((configItem) => {
					const object = {};
					object[configItem.name] = configItem.config;
					processMenuObject(object, menuBuilder, rootMenu, onClick);
				});
			}
		},
		onSmartEdgeCasesClick = function (tabId, value, clickInfo) {
			const frameId = clickInfo && typeof clickInfo.frameId === 'number' ? clickInfo.frameId : undefined,
				exec = frameId !== undefined
					? browserInterface.executeScript(tabId, 'smart-edge-cases.js', frameId)
					: browserInterface.executeScript(tabId, 'smart-edge-cases.js'),
				send = msg => (frameId !== undefined
					? browserInterface.sendMessage(tabId, msg, frameId)
					: browserInterface.sendMessage(tabId, msg)),
				loadAi = typeof browserInterface.getAiConfigAsync === 'function'
					? browserInterface.getAiConfigAsync()
					: Promise.resolve(null);
			return Promise.resolve(exec)
				.then(() => Promise.all([send({ action: 'extractSchema' }), loadAi]))
				.then(([schema, aiConfig]) => {
					if (!schema) {
						return;
					}
					return generateFieldEdgeCases(schema, aiConfig)
						.then(result => send({ action: 'showPicker', schema, cases: result.cases, source: result.source }));
				});
		},
		addGenericMenus = function (rootMenu) {
			menuBuilder.separator(rootMenu);
			menuBuilder.menuItem('Smart Edge Cases for This Field', rootMenu, onSmartEdgeCasesClick);
			const modeMenu = menuBuilder.subMenu('Operational mode', rootMenu);
			handlerMenus.injectValue = menuBuilder.choice('Inject value', modeMenu, turnOffPasting, handlerType === 'injectValue');
			if (pasteSupported) {
				handlerMenus.paste = menuBuilder.choice('Simulate pasting', modeMenu, turnOnPasting, handlerType === 'paste');
			}
			handlerMenus.copy = menuBuilder.choice('Copy to clipboard', modeMenu, turnOnCopy, handlerType === 'copy');
			menuBuilder.menuItem('Customise menus', rootMenu, browserInterface.openSettings);
			menuBuilder.menuItem('Help/Support', rootMenu, () => browserInterface.openUrl('https://bugmagnet.org/contributing.html'));
		},
		filterCategories = function (config, hiddenCategories) {
			if (!config || !Array.isArray(hiddenCategories) || !hiddenCategories.length) {
				return config;
			}
			const hidden = new Set(hiddenCategories),
				filtered = {};
			Object.keys(config).forEach((key) => {
				if (!hidden.has(key)) {
					filtered[key] = config[key];
				}
			});
			return filtered;
		},
		rebuildMenu = function (options) {
			const rootMenu = menuBuilder.rootMenu('Bug Magnet'),
				additionalMenus = options && options.additionalMenus,
				skipStandard = options && options.skipStandard,
				skipAiRedTeam = options && options.skipAiRedTeam,
				hiddenCategories = options && options.hiddenCategories;
			if (!skipStandard) {
				processMenuObject(filterCategories(standardConfig, hiddenCategories), menuBuilder, rootMenu, onClick);
			}
			if (aiRedTeamConfig && !skipAiRedTeam) {
				processMenuObject(aiRedTeamConfig, menuBuilder, rootMenu, onClick);
			}
			if (additionalMenus) {
				loadAdditionalMenus(additionalMenus, rootMenu);
			}
			addGenericMenus(rootMenu);
		},
		wireStorageListener = function () {
			if (storageListenerWired) {
				return;
			}
			storageListenerWired = true;
			browserInterface.addStorageListener(() => {
				return trackReady(
					menuBuilder.removeAll()
						.then(() => Promise.all([browserInterface.getOptionsAsync(), restoreMode()]))
						.then(([options]) => rebuildMenu(options))
				);
			});
		};
	// Hydrates in-memory click handlers and persisted mode on MV3 service worker wake
	// without tearing down Chrome's persisted context menus.
	instance.hydrate = function () {
		const hydration = Promise.all([browserInterface.getOptionsAsync(), restoreMode()])
			.then(([options]) => {
				if (typeof menuBuilder.resetState === 'function') {
					menuBuilder.resetState();
				}
				if (typeof menuBuilder.setCreateMenus === 'function') {
					menuBuilder.setCreateMenus(false);
				}
				try {
					rebuildMenu(options);
				} finally {
					if (typeof menuBuilder.setCreateMenus === 'function') {
						menuBuilder.setCreateMenus(true);
					}
				}
				wireStorageListener();
			});
		return trackReady(hydration);
	};
	instance.init = function () {
		// Context menus persist across MV3 service worker restarts, so clear them first
		// to avoid "duplicate id" errors when rebuilding menus on install/startup.
		const initialization = menuBuilder.removeAll()
			.then(() => Promise.all([browserInterface.getOptionsAsync(), restoreMode()]))
			.then(([options]) => rebuildMenu(options))
			.then(wireStorageListener);
		return trackReady(initialization);
	};
};

