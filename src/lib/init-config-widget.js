import { isLoopbackUrl } from './ai-provider.js';
import { validateMenuConfig } from './validate-menu-config.js';

export function initConfigWidget(domElement, browserInterface, standardCategories) {
	let template,
		list,
		skipStandard,
		skipAiRedTeam,
		hiddenCategories = [],
		additionalMenus = [],
		aiRedTeamCheckbox,
		categoryPackList,
		statusTimer;
	const showErrorMsg = function (text) {
			const statusElement = domElement.querySelector('[role=status]');
			statusElement.textContent = (text instanceof Error && text.name === 'Error') ? text.message : String(text);
			// Restart the timer so the latest message stays visible for the full 1.5s.
			clearTimeout(statusTimer);
			statusTimer = setTimeout(() => {
				statusElement.textContent = '';
			}, 1500);
		},
		fetchRemoteWithPermission = function (url) {
			if (typeof browserInterface.requestOriginPermission === 'function') {
				return Promise.resolve(browserInterface.requestOriginPermission(url))
					.then(() => browserInterface.getRemoteFile(url));
			}
			return browserInterface.getRemoteFile(url);
		},
		isSafeRemoteUrl = function (url) {
			return typeof url === 'string' && (/^https:\/\//i.test(url.trim()) || isLoopbackUrl(url));
		},
		addLink = function (parentElement, url) {
			if (!isSafeRemoteUrl(url)) {
				parentElement.textContent = url || '';
				return;
			}
			const link = document.createElement('a');
			link.setAttribute('href', url);
			link.setAttribute('target', '_blank');
			link.setAttribute('rel', 'noopener noreferrer');
			link.textContent = url.replace(/.*\//g, '');
			parentElement.appendChild(link);
		},
		// Rejects when storage fails, so callers can keep the UI unchanged.
		persistOptions = function (menus) {
			const options = {
				additionalMenus: menus,
				skipStandard: skipStandard
			};
			if (aiRedTeamCheckbox) {
				options.skipAiRedTeam = !!skipAiRedTeam;
			}
			if (categoryPackList && Array.isArray(standardCategories) && standardCategories.length) {
				options.hiddenCategories = hiddenCategories.slice();
			}
			return Promise.resolve(browserInterface.saveOptions(options));
		},
		saveOptions = function () {
			return persistOptions(additionalMenus).catch(showErrorMsg);
		},
		// Custom menu list changes are applied to the UI only after they are saved.
		commitMenus = function (nextMenus) {
			return persistOptions(nextMenus).then(() => {
				additionalMenus = nextMenus;
				rebuildMenu();
			});
		},
		renderCategoryPacks = function () {
			if (!categoryPackList || !Array.isArray(standardCategories) || !standardCategories.length) {
				return;
			}
			const hidden = new Set(hiddenCategories);
			categoryPackList.innerHTML = '';
			standardCategories.forEach((category) => {
				const label = document.createElement('label'),
					checkbox = document.createElement('input');
				checkbox.type = 'checkbox';
				checkbox.value = category;
				checkbox.checked = !hidden.has(category);
				checkbox.addEventListener('change', () => {
					const nextHidden = new Set(hiddenCategories);
					if (checkbox.checked) {
						nextHidden.delete(category);
					} else {
						nextHidden.add(category);
					}
					hiddenCategories = Array.from(nextHidden);
					saveOptions();
				});
				label.appendChild(checkbox);
				label.appendChild(document.createTextNode(` ${category}`));
				categoryPackList.appendChild(label);
			});
		},
		rebuildMenu = function () {
			list.innerHTML = '';
			if (additionalMenus && additionalMenus.length) {
				additionalMenus.forEach((configItem, index) => {
					const clone = template.cloneNode(true),
						refreshButton = clone.querySelector('[role=refresh]');
					list.appendChild(clone);
					clone.querySelector('[role=name]').textContent = configItem.name;
					if (configItem.remote) {
						addLink(clone.querySelector('[role=source]'), configItem.source);
					} else {
						clone.querySelector('[role=source]').textContent = configItem.source || '';
					}

					if (refreshButton) {
						if (configItem.remote && isSafeRemoteUrl(configItem.source)) {
							refreshButton.style.display = '';
							refreshButton.addEventListener('click', () => {
								fetchRemoteWithPermission(configItem.source)
									.then((result) => {
										const checked = validateMenuConfig(JSON.parse(result)),
											nextMenus = additionalMenus.slice();
										if (!checked.valid) {
											throw new Error(checked.error);
										}
										nextMenus[index] = Object.assign({}, configItem, { config: checked.sanitized });
										return commitMenus(nextMenus);
									}).catch(showErrorMsg);
							});
						} else {
							refreshButton.style.display = 'none';
						}
					}

					clone.querySelector('[role=remove]').addEventListener('click', () => {
						commitMenus(additionalMenus.filter((item, i) => i !== index)).catch(showErrorMsg);
					});
				});
				domElement.querySelector('[role=no-custom]').style.display = 'none';
				domElement.querySelector('[role=yes-custom]').style.display = '';
			} else {
				domElement.querySelector('[role=yes-custom]').style.display = 'none';
				domElement.querySelector('[role=no-custom]').style.display = '';
			}
			domElement.querySelector('[role=option-skipStandard]').checked = (!!skipStandard);
			if (aiRedTeamCheckbox) {
				aiRedTeamCheckbox.checked = !skipAiRedTeam;
			}
			renderCategoryPacks();
		},
		showMainScreen = function () {
			domElement.querySelector('[role=main-screen]').style.display = '';
			domElement.querySelector('[role=file-loader]').style.display = 'none';
		},
		addSubMenu = function (textContent, props) {
			const checked = validateMenuConfig(JSON.parse(textContent));
			if (!checked.valid) {
				throw new Error(checked.error);
			}
			return commitMenus(additionalMenus.concat([Object.assign({}, props, {config: checked.sanitized})]))
				.then(showMainScreen);
		},
		restoreOptions = function () {
			return browserInterface.getOptionsAsync().then((opts) => {
				if (opts && Array.isArray(opts.additionalMenus)) {
					additionalMenus = opts.additionalMenus;
				}	else {
					additionalMenus = [];
				}
				skipStandard = opts && opts.skipStandard;
				skipAiRedTeam = !!(opts && opts.skipAiRedTeam);
				hiddenCategories = (opts && Array.isArray(opts.hiddenCategories)) ? opts.hiddenCategories.slice() : [];
				rebuildMenu();
			});
		},
		showFileSelector = function () {
			const submenuField =  domElement.querySelector('[role=submenu-name]'),
				configTextArea = domElement.querySelector('[role=custom-config-text]');
			submenuField.value = '';
			configTextArea.value = '';
			domElement.querySelector('[role=main-screen]').style.display = 'none';
			domElement.querySelector('[role=file-loader]').style.display = '';
		},
		initScreen = function () {
			const submenuField =  domElement.querySelector('[role=submenu-name]'),
				skipStandardCheckbox = domElement.querySelector('[role=option-skipStandard]');
			Array.from(domElement.querySelectorAll('form')).map(el => el.addEventListener('submit', e => e.preventDefault()));
			domElement.querySelector('[role=close]').addEventListener('click', browserInterface.closeWindow);
			domElement.querySelector('[role=add]').addEventListener('click', showFileSelector);
			Array.from(domElement.querySelectorAll('[role=back]')).map(el => el.addEventListener('click', showMainScreen));
			domElement.querySelector('[role=select-file-cover]').addEventListener('click', () => {
				const clickEvent = new MouseEvent('click', {
					view: window,
					bubbles: true,
					cancelable: true
				});
				domElement.querySelector('[role=file-selector]').dispatchEvent(clickEvent);
			});
			skipStandardCheckbox.addEventListener('change', () => {
				skipStandard = !!skipStandardCheckbox.checked;
				saveOptions();
			});
			aiRedTeamCheckbox = domElement.querySelector('[role=option-skipAiRedTeam]');
			if (aiRedTeamCheckbox) {
				aiRedTeamCheckbox.addEventListener('change', () => {
					skipAiRedTeam = !aiRedTeamCheckbox.checked;
					saveOptions();
				});
			}
			categoryPackList = domElement.querySelector('[role=category-pack-list]');
			domElement.querySelector('[role=file-selector]').addEventListener('change', function () {
				const element = this,
					fileInfo = this.files && this.files[0],
					submenuName = submenuField.value && submenuField.value.trim();
				if (!fileInfo) {
					// The file dialog was cancelled.
					return;
				}
				if (!submenuName) {
					showErrorMsg('Please provide submenu name!');
					submenuField.value = '';
				} else {
					browserInterface.readFile(fileInfo)
						.then(result => addSubMenu(result, {name: submenuName, source: fileInfo.name}))
						.catch(showErrorMsg);
				}
				element.value = '';
			});
			domElement.querySelector('[role=add-custom-config]').addEventListener('click', () => {
				const submenuName = submenuField.value && submenuField.value.trim(),
					customConfigText = 	domElement.querySelector('[role=custom-config-text]').value;
				if (!submenuName) {
					submenuField.value = '';
					return showErrorMsg('Please provide submenu name!');
				}
				if (!customConfigText) {
					return showErrorMsg('Please provide the configuration');
				}
				try {
					addSubMenu(customConfigText, {name: submenuName}).catch(showErrorMsg);
				} catch (e) {
					showErrorMsg(e);
				}
			});
			domElement.querySelector('[role=add-remote-config]').addEventListener('click', () => {
				const submenuName = submenuField.value && submenuField.value.trim(),
					urlField = domElement.querySelector('[role="remote-config-url"]'),
					url = urlField.value;
				if (!submenuName) {
					showErrorMsg('Please provide submenu name!');
					submenuField.value = '';
				} else if (!url) {
					return showErrorMsg('Please provide the url');
				} else if (!isSafeRemoteUrl(url)) {
					return showErrorMsg('Remote URL must use https:// (or http://localhost)');
				} else {
					fetchRemoteWithPermission(url)
						.then(result => addSubMenu(result, {name: submenuName, source: url, remote: true}))
						.then(() => {
							submenuField.value = '';
							urlField.value = '';
						}).catch(showErrorMsg);
				}
			});

			template = domElement.querySelector('[role=template]');
			list = template.parentElement;
			list.removeChild(template);
			showMainScreen();
			return restoreOptions();
		};
	return initScreen();
};

