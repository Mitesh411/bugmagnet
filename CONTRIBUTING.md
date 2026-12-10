# Contributing to Bug Magnet

Bug Magnet is a Manifest V3 browser extension written as ES modules. It uses:

* [esbuild](https://esbuild.github.io) (0.28) to bundle the extension and the tests
* [Jasmine](https://jasmine.github.io) (7) for tests, run in real browsers by [Testem](https://github.com/testem/testem) (3.21)
* [ESLint](https://eslint.org) (10) for linting, configured in `eslint.config.mjs` (flat config)

All the main scripts are in `package.json`. You need Node.js 22 or later.

## Project layout

| Folder | Contents |
| --- | --- |
| `src/main` | Entry points: `extension.js` (background service worker), `options.js` (options page), `inject-value.js` and `paste.js` (scripts injected into the page) |
| `src/lib` | Shared modules: context menu, Chrome API wrappers, value generators |
| `template` | `manifest.json`, `options.html`, icons and the standard menu config `config.json`; copied into `pack` when building |
| `extras` | Optional extra menu configs, such as payment test card numbers |
| `test` | Jasmine specs (`*-spec.js`) and test helpers in `test/utils` |
| `testem` | Test runner page; bundled specs are written to `testem/compiled` |
| `docker` | Dockerfile for the optional development sandbox |

## Set up a local development environment

1. (optional, if you want to run it in a sandbox) Build the development Docker image once:

```bash
make init
```

2. (optional, if you want to run it in a sandbox) Start the development shell in Docker:

```bash
make shell
```

3. Install dependencies:

```bash
npm install
```

## Package the extension

```bash
npm run pack-extension
```

This copies `template` into a fresh `pack` folder and bundles the entry points from `src/main` into it. You can zip `pack` up and distribute it as an extension, or load it into a browser as an unpacked extension (see how in [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) or [Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)).

## Lint

```bash
npm run lint
```

Lint also runs automatically before the tests.

## Run tests

```bash
npm test
```

This lints the code, bundles the specs with esbuild into `testem/compiled` and runs them in headless Chromium and Firefox (configured in `testem.json`).

The browsers must be installed. The Docker sandbox has both. Outside Docker, you can run the tests in any browsers Testem finds on your machine:

```bash
npx testem launchers                                  # list the browsers Testem can use
npx testem ci -l "Headless Chrome,Headless Firefox"   # run in the browsers you choose
```

If a previous run was interrupted and port 7357 is still in use, stop the leftover process or pass another port with `-p`, for example `-p 7358`.

### Run tests in an open browser session (for debugging)

```bash
npm run test-browser
```

This watches the source and test folders and re-runs the tests as files change. Open the URL Testem prints (http://localhost:7357 by default). To run only some specs, add `?spec=` with part of the spec name to the URL, for example `http://localhost:7357/?spec=ContextMenu`.

### Find out the actual source code from a test failure report

The tests run from bundled files, so stack traces point at `testem/compiled`. To map a location back to the original source, run:

```bash
npm run sourcemap <compiled file path>:<line>:<column>
```

For example, given this test report:

```bash
1) [Chrome 143.0] getRequestValue returns a replicated value up to size for _type=size
     TypeError: handler is not a function
         at UserContext.<anonymous> (http://localhost:7357/testem/compiled/get-request-value-spec.js:42:4)
```

you can find out the actual error line using:

```bash
npm run sourcemap testem/compiled/get-request-value-spec.js:42:4
```

## Before you send a change

* Run `npm test` and make sure lint and tests pass
* Add or update specs in `test` for any behaviour you change
* Keep to the existing code style (tabs, single quotes, semicolons); ESLint enforces it
