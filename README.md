![](screenshots/chrome-medium-tile.png)

Exploratory testing assistant for Chrome and Firefox. Adds common problematic values and edge cases to the context menu (right-click) for editable elements, so you can keep them handy and access them easily during exploratory testing sessions.

## Features

* Convenient access to common boundaries and edge cases for exploratory testing
* Extend it with your own config files easily (local file, pasted JSON or a remote URL)
* Three operational modes: inject the value directly, simulate pasting, or copy to the clipboard
* Works on input fields, text areas, content editable DIVs
* Works on multi-frame pages, but only if they are from the same domain
* Works in Chrome and Firefox
* Small per-page footprint (about 2 KB, injected only when you pick a menu item), no 3rd party runtime dependencies, completely passive, so it does not interfere with your web app execution in any way

## Usage

The easiest way to install the extension is from the [Chrome Web store](https://chrome.google.com/webstore/detail/efhedldbjahpgjcneebmbolkalbhckfi) or [Mozilla Add-ons](https://addons.mozilla.org/en-US/firefox/addon/bug-magnet/).

After installation, just right-click on any editable item on the page and you'll see a Bug Magnet submenu. Click an item there, and it will be inserted into the editable field.

## Development

Bug Magnet is a Manifest V3 extension written as ES modules and bundled with esbuild.

| Tool | Purpose | Version |
| --- | --- | --- |
| [Node.js](https://nodejs.org) | Build tooling | 22 or later |
| [esbuild](https://esbuild.github.io) | Bundling | 0.28 |
| [ESLint](https://eslint.org) | Linting (flat config, `eslint.config.mjs`) | 10 |
| [Jasmine](https://jasmine.github.io) | Unit tests | 7 |
| [Testem](https://github.com/testem/testem) | Runs the tests in real browsers | 3.21 |

Quick start:

```bash
npm install             # install dependencies
npm run lint            # lint src and test
npm test                # lint, then run the tests in headless Chromium and Firefox
npm run pack-extension  # build the unpacked extension into ./pack
```

Load the `pack` folder as an unpacked extension in [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) or as a [temporary add-on in Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).

`npm test` expects Chromium and Firefox to be installed. If you don't have them locally, use the Docker sandbox (`make init`, then `make shell`) or pick other installed browsers, for example `npx testem ci -l "Headless Chrome,Headless Firefox"`.

Project layout:

* `src/main` – entry points: background service worker, options page and injected content scripts
* `src/lib` – shared modules (menu building, browser interface, value generators)
* `template` – manifest, options page, icons and the standard menu config (`config.json`)
* `extras` – optional extra menu configs (e.g. payment test cards)
* `test` – Jasmine specs

See the [Developer Guide](CONTRIBUTING.md) for more details.

## More information

* [What's new in the latest version?](https://bugmagnet.org/v3.html)
* [How to install and use BugMagnet?](https://bugmagnet.org/using.html)
* [How to contribute or support development?](https://bugmagnet.org/contributing.html)
* [How to customise menus?](https://bugmagnet.org/customising.html)
* [Developer Guide](CONTRIBUTING.md)
* [Resources about edge cases in BugMagnet menus](https://bugmagnet.org/resources.html).

## Authors

* [Gojko Adzic](https://gojko.net)
* [@bbbco](http://twitter.com/bbbco) (old Firefox Addon)

----

## Icon credit

Magnet icon from [Woothemes Ultimate Icon Set by Nishan Sothilingam](http://iconfindr.com/1vSsaKB)
