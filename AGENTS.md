# Agent Guide

Instructions for AI coding agents working in this repository. Read [README.md](README.md) for what the product does, [CONTRIBUTING.md](CONTRIBUTING.md) for setup, and [ROADMAP.md](ROADMAP.md) for what is done and what is open.

## Project in one paragraph

Bug Magnet is a Manifest V3 browser extension (Chrome and Firefox, version in `package.json`) that adds edge-case test values to the right-click menu of editable fields. It has no runtime dependencies and no telemetry. Source is plain ES modules in `src/`, bundled by esbuild through the Node scripts in `scripts/`. Tests are Jasmine 7 specs in `test/`, run in real browsers by Testem.

## Commands

| Task | Command |
| :--- | :--- |
| Install | `npm install` |
| Lint (`src` and `test`) | `npm run lint` |
| Full test suite (Chromium + Firefox) | `npm test` |
| Tests on Windows / with installed Chrome and Firefox | `npx testem ci -R dot -l "Headless Chrome,Headless Firefox"` |
| Build the extension into `pack/` | `npm run pack-extension` |

- If a Testem run is interrupted, it can leave a process holding port 7357. Pass another port with `-p 7391` rather than killing processes.
- `scripts/*.mjs` are not covered by `npm run lint`.

## Where things live

- `src/main/` — bundle entry points: service worker (`extension.js`), options page (`options.js`), and on-demand page scripts (`inject-value.js`, `paste.js`, `smart-edge-cases.js`).
- `src/lib/` — unit-tested modules. Browser APIs go through `chrome-browser-interface.js`; menu orchestration is `context-menu.js`; remote and AI response reading is `bounded-response.js`; AI settings and origin patterns are in `ai-provider.js`, and the Options AI form is `init-ai-settings-widget.js`. The `regex` generator lives in `regex-generator.js`; Smart picker placement is `picker-geometry.js`.
- `template/` — `manifest.json`, `options.html` and the built-in datasets (`config.json`, `ai-redteam-config.json`).
- `test/` — one spec file per module, plus `p0-3-storage-remote-spec.js` for the storage and remote-config hardening, `firefox-manifest-spec.js` for Firefox manifest parity, and `p1-p2-roadmap-fixes-spec.js` for the P1.3, P1.5, P2.1, P2.2 and P2.4 fixes.

## Rules for changes

### Browser APIs
- Call `chrome.*` APIs through `callChromeApi(chrome, target, method, args)` from `chrome-browser-interface.js`. It works with callback-style and Promise-style bindings and reads `lastError` from the injected `chrome` object. Never read the global `chrome.runtime.lastError` inside a module that receives `chrome` as a parameter.
- Optional permission removal must never reject; failed permission requests reject with an `Error`.

### Permissions and origins
- Build host permission patterns with `toOriginPattern(url)` from `ai-provider.js`. Patterns must not contain a port: Firefox rejects them.
- Any host that code accepts as allowed (for example the loopback hosts in `isLoopbackUrl`) must also be declared in `optional_host_permissions` in `template/manifest.json`.

### Manifest (Chrome and Firefox)
- `template/manifest.json` serves both browsers. Keep `background.scripts` equal to `[background.service_worker]`; `scripts/pack-assets.mjs` fails the build otherwise.
- The background bundle must stay free of top-level `import`/`export` and of APIs only one browser has, because Firefox runs it as a background script, not a service worker.
- Do not change `browser_specific_settings.gecko.id`: Firefox ties installs and updates to it. Raise `strict_min_version` only with a reason, and keep `data_collection_permissions` at `none` while the extension has no telemetry.
- Do not add required permissions or host permissions without asking the maintainer.

### Storage
- Large or unbounded data (custom menus, session log, AI config) goes in `chrome.storage.local`. Only small flags go in `chrome.storage.sync`, which has an 8 KB per-item limit.
- Every read-modify-write of the session log goes through its write queue (`enqueueWrite` in `session-log.js`); do not add a mutation that bypasses it.
- Never store a session-only API key in `storage.local` as a fallback: `saveAiConfig` rejects instead.

### Network
- Remote configs and AI responses must use HTTPS unless the host is loopback, have a timeout, and be read with `readBoundedText` so the size cap applies while the response streams in.

### Options page UI
- Change the displayed custom menu list only after `saveOptions` succeeds; on failure, keep the list and show the error in the status area.

### Privacy and safety
- Never read `element.value` when extracting field schemas or field constraints (`readFieldConstraints`), and keep AI features off by default.
- Prompts to non-loopback AI endpoints must pass through `redactForAi` and the user's send confirmation. Confirmation fails closed: pass a `confirmSend` callback (it may return a Promise) to `requestAiText`/`requestAiJson`, or the call is rejected. The service worker has no dialog, so it asks through the page (`confirmAiSend` message to the Smart picker).
- Field data that a page sends to the worker is untrusted: pass it through `sanitizeLoggedField` before logging it.
- Escape page-supplied text with `markdownInline` before putting it in Markdown, and use a replacer function with `String.prototype.replace` for user text.
- When an AI call falls back to local output, return a `fallbackReason` (`describeAiFailure`) and show it to the user.
- Never commit signing keys or build artifacts (`*.pem`, `*.crx`, `*.zip`).

### Generated tests
- Assert `toHaveValue` / `have.value` only for `input`, `textarea` and `select`; use text assertions for contenteditable.
- String literals in generated code go through `jsString`/`jsLiteral` (escapes U+2028/U+2029); comment text goes through `commentLine`.

### Page scripts
- `inject-value.js`, `paste.js` and `smart-edge-cases.js` are injected again on every click and do not share module state. Keep state that must survive across injections on `globalThis` under a `Symbol.for('bugmagnet.…')` key.

### Code style (enforced by ESLint)
- Tabs, single quotes, semicolons, `const` over `let`, and one `const` declaration per scope (`one-var`).

## Before you finish

1. `npm run lint` passes.
2. The full test suite passes in both browsers. Add or update specs for any behaviour you change.
3. `npm run pack-extension` succeeds, and `pack/inject-value.js` stays at or under 5 KB.
4. Update [ROADMAP.md](ROADMAP.md) (strike out completed tracks) and [README.md](README.md) when behaviour, permissions or file layout change.
