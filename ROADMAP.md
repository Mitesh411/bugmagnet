# Bug Magnet Roadmap

Status of the roadmap tracks verified in [CODE_REVIEW_AUDIT_REPORT.md](CODE_REVIEW_AUDIT_REPORT.md) (audit of December 14, 2026), updated December 24, 2026. Completed tracks are struck through and marked ✅.

The full product roadmap (`bugmagnet_ai_product_roadmap.md`) is not stored in this repository; open tracks that the audit names only by ID are listed by ID below.

## P0 — Reliability and platform foundations

| Track | Status | Evidence |
| :--- | :--- | :--- |
| ~~**P0.1 — MV3 Stateless Lifecycle & Menu Persistence**~~ ✅ | Complete | `src/main/extension.js`; `src/lib/context-menu.js` (`menuOpQueue`, `hydrate()`, `restoreMode()`); `src/lib/chrome-menu-builder.js` (`whenReady`, click queuing). Tested in `test/context-menu-spec.js` and `test/chrome-menu-builder-spec.js`. |
| ~~**P0.2 — Cross-Origin Iframe Targeting**~~ ✅ | Complete | `info.frameId` captured in `chrome-menu-builder.js` and forwarded through `context-menu.js`, the inject, paste and copy request handlers, and `chrome-browser-interface.js`. Tested in `test/chrome-browser-interface-spec.js`. |
| ~~**P0.3 — `storage.sync` 8 KB Quota Cliff & Safe Remote Configs**~~ ✅ | Complete | Custom menus live in `storage.local` with legacy sync migration; remote configs require HTTPS or loopback, a 15 s timeout and a 256 KB cap. Residual audit defects fixed: `CQ-01` (`callChromeApi` reads the injected `lastError`, supports callback and Promise APIs, guards `removePermissions`), `BUG-02` (portless origin patterns, `lastError` checks, `http://[::1]/*` declared), `BUG-07` (save-then-render, file-dialog cancel, status timer, `#main` height) and the streaming part of `SEC-06` (`bounded-response.js`). Tested in `test/p0-3-storage-remote-spec.js` and `test/init-config-widget-spec.js`. |
| ~~**Deprecated APIs & Intrusive Alerts**~~ ✅ | Complete | `src/main/paste.js` (`ClipboardEvent` with data set before construction); Clipboard API and closed Shadow DOM toast instead of `alert()` in `chrome-browser-interface.js`; `clipboardWrite` permission check in `context-menu.js`. |
| ~~**Functional, UI & Dataset Bugs** (Row 7 baseline)~~ ✅ | Complete | Empty-string injection, `options.html` CSS, hardened `addLink`, and `config.json` dataset fixes, all regression-tested (`datasets-spec.js`). |
| ~~**Committed Private Signing Key & Artifacts**~~ ✅ | Complete | Key and build artifacts removed from the repository and Git history; `.gitignore` covers `*.pem`, `*.crx`, `*.zip`. |
| ~~**P0.5 (subset) — Cross-Platform Build & Version Sync**~~ ✅ | Complete | Node build scripts in `scripts/`, version single-sourced at `4.1.0`, static HTML Testem runner. |
| ~~**P0.4 — Firefox manifest parity**~~ ✅ | Complete | `CFG-01`: `template/manifest.json` declares `browser_specific_settings.gecko` (add-on ID `bugmagnet@bugmagnet.org`, `strict_min_version` 128.0, `data_collection_permissions: none`) and `background.scripts` next to `service_worker`, so one bundle runs as a Chrome service worker and a Firefox background script. `scripts/pack-assets.mjs` fails the build if the two background keys diverge or the gecko ID is missing. The `[::1]` loopback permission and portless origins were fixed in P0.3. Tested in `test/firefox-manifest-spec.js`. |
| **P0.5 (rest) — CI/CD and end-to-end tests** | Open | No CI pipeline or Playwright MV3 end-to-end tests yet. |

## P1 — Datasets, generators and session evidence

| Track | Status | Evidence / open work |
| :--- | :--- | :--- |
| ~~**P1.1 — AI / LLM Red-Teaming & Safety Payload Pack**~~ ✅ | Complete | `template/ai-redteam-config.json` (32 payloads), toggleable via `skipAiRedTeam`. |
| ~~**P1.2 — Modern Web & Security Dataset Refresh**~~ ✅ | Complete | `template/config.json` (347 items / 75 submenus / 17 categories) with category toggles. |
| ~~**P1.3 — Dynamic & Field-Aware Value Generator Engine**~~ ✅ | Complete | `BUG-08`: new `src/lib/regex-generator.js` (recursive-descent parser: alternation, capturing/non-capturing/named groups, backreferences, negated classes, escaped `]`, lookarounds skipped); every value is checked against the real `RegExp`; patterns over 256 characters or that do not compile are refused. Copy/Paste `fieldBoundary`: `readFieldConstraints()` in `chrome-browser-interface.js` reads the focused field's constraints (never its value) and `copy-request-handler.js` resolves the value from them. Tested in `test/p1-p2-roadmap-fixes-spec.js` and `test/paste-request-handler-spec.js`. |
| **P1.4** | Open | Not yet started. |
| ~~**P1.5 — Deterministic Session Log → Bug Report & Playwright Export**~~ ✅ | Complete | `src/lib/session-log.js`: `BUG-04` (an empty value exports as `cy.get(sel).clear()`), `BUG-06` (`record`, `setNote` and `clear` run through one write queue), `BUG-09` (U+2028/U+2029 escaped in comments and string literals); iframe steps use `page.frameLocator(...)` in Playwright and an iframe `contentDocument` chain in Cypress; truncated values get a `TODO` comment. Tested in `test/p1-p2-roadmap-fixes-spec.js`. |

## P2 — Opt-in AI assistance

| Track | Status | Evidence / open work |
| :--- | :--- | :--- |
| ~~**P2.1 — Pluggable Local-First AI Provider Layer**~~ ✅ | Complete | `src/lib/ai-provider.js`: `SEC-02` (`requestAiText` fails closed when confirmation is on and no `confirmSend` is given; accepts async confirmation; anything but `true` cancels), `SEC-03` (`saveAiConfig` rejects a session-only key when session storage is missing instead of persisting it). `CQ-03`: settings UI moved to `src/lib/init-ai-settings-widget.js`, using `ChromeBrowserInterface.requestOriginPermission`, with specs. Port-qualified origins (`BUG-02`) and the `[::1]` permission were fixed earlier. Tested in `test/p1-p2-roadmap-fixes-spec.js` and `test/security-hardening-spec.js`. |
| ~~**P2.2 — Context-Aware "Smart Edge Cases for This Field"**~~ ✅ | Complete | `BUG-01`: the open picker is tracked on `globalThis[Symbol.for('bugmagnet.smartPickerHost')]`. `SEC-02`: the picker asks in the page (`confirmAiSend` message) before a remote AI call; no answer means no. `BUG-03`: pattern, maxlength, maxlength + 1, minlength − 1 and required-empty cases come first, cap raised to 10. `SEC-04`: `sanitizeLoggedField()` allowlists and caps logged field data; Smart packs are deduplicated by name and capped at 50 custom menus. `BUG-10`: `src/lib/picker-geometry.js` keeps the panel inside small iframes; runtime messages handle errors. The picker shows why AI was not used. Tested in `test/p1-p2-roadmap-fixes-spec.js`. |
| **P2.3** | Open | Not yet started. |
| ~~**P2.4 — AI Session Copilot: Bug Reports, Tests & Coverage Gaps**~~ ✅ | Complete | `src/lib/session-copilot.js`: Playwright or Cypress refinement (framework picker in Options); `BUG-05` (`toHaveValue` / `have.value` only for `input`, `textarea`, `select`; text assertions otherwise; validity checked through `evaluate`/`checkValidity`); `SEC-05` (field labels and the observation escaped, observation inserted with a replacer function); `CQ-04` (every fallback carries a `fallbackReason` shown in the status line). The Options page confirmation now fails closed. Tested in `test/session-copilot-spec.js` and `test/p1-p2-roadmap-fixes-spec.js`. |
| **P2.4 follow-up — Copilot outside the Options page** | Open | A side panel needs the `sidePanel` permission; waiting for a maintainer decision (see [AGENTS.md](AGENTS.md)). |
| **P2.5** | Open | Not yet started. |

## P3

| Track | Status |
| :--- | :--- |
| **P3.1 – P3.4** | Open |

## Release guardrails

| Target | Status |
| :--- | :--- |
| ~~`inject-value.js` ≤ 5 KB minified~~ ✅ | Met: 4,029 bytes (3.93 KB) |
| ~~Minimal permissions~~ ✅ | Met: 4 required, 2 optional permissions, 4 optional host permissions |
