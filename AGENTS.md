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
- `src/lib/` — unit-tested modules. Browser APIs go through `chrome-browser-interface.js`; menu orchestration is `context-menu.js`; remote and AI response reading is `bounded-response.js`; AI settings and origin patterns are in `ai-provider.js`.
- `template/` — `manifest.json`, `options.html` and the built-in datasets (`config.json`, `ai-redteam-config.json`).
- `test/` — one spec file per module, plus `p0-3-storage-remote-spec.js` for the storage and remote-config hardening.

## Rules for changes

### Browser APIs
- Call `chrome.*` APIs through `callChromeApi(chrome, target, method, args)` from `chrome-browser-interface.js`. It works with callback-style and Promise-style bindings and reads `lastError` from the injected `chrome` object. Never read the global `chrome.runtime.lastError` inside a module that receives `chrome` as a parameter.
- Optional permission removal must never reject; failed permission requests reject with an `Error`.

### Permissions and origins
- Build host permission patterns with `toOriginPattern(url)` from `ai-provider.js`. Patterns must not contain a port: Firefox rejects them.
- Any host that code accepts as allowed (for example the loopback hosts in `isLoopbackUrl`) must also be declared in `optional_host_permissions` in `template/manifest.json`.
- Do not add required permissions or host permissions without asking the maintainer.

### Storage
- Large or unbounded data (custom menus, session log, AI config) goes in `chrome.storage.local`. Only small flags go in `chrome.storage.sync`, which has an 8 KB per-item limit.

### Network
- Remote configs and AI responses must use HTTPS unless the host is loopback, have a timeout, and be read with `readBoundedText` so the size cap applies while the response streams in.

### Options page UI
- Change the displayed custom menu list only after `saveOptions` succeeds; on failure, keep the list and show the error in the status area.

### Privacy and safety
- Never read `element.value` when extracting field schemas, and keep AI features off by default.
- Prompts to non-loopback AI endpoints must pass through `redactForAi` and the user's send confirmation.
- Never commit signing keys or build artifacts (`*.pem`, `*.crx`, `*.zip`).

### Code style (enforced by ESLint)
- Tabs, single quotes, semicolons, `const` over `let`, and one `const` declaration per scope (`one-var`).

## Before you finish

1. `npm run lint` passes.
2. The full test suite passes in both browsers. Add or update specs for any behaviour you change.
3. `npm run pack-extension` succeeds, and `pack/inject-value.js` stays at or under 5 KB.
4. Update [ROADMAP.md](ROADMAP.md) (strike out completed tracks) and [README.md](README.md) when behaviour, permissions or file layout change.
