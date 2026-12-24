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
| **P0.4 — Firefox manifest parity** | Open | Includes `CFG-01` (`browser_specific_settings.gecko`, background script fallback). |
| **P0.5 (rest) — CI/CD and end-to-end tests** | Open | No CI pipeline or Playwright MV3 end-to-end tests yet. |

## P1 — Datasets, generators and session evidence

| Track | Status | Evidence / open work |
| :--- | :--- | :--- |
| ~~**P1.1 — AI / LLM Red-Teaming & Safety Payload Pack**~~ ✅ | Complete | `template/ai-redteam-config.json` (32 payloads), toggleable via `skipAiRedTeam`. |
| ~~**P1.2 — Modern Web & Security Dataset Refresh**~~ ✅ | Complete | `template/config.json` (347 items / 75 submenus / 17 categories) with category toggles. |
| **P1.3 — Dynamic & Field-Aware Value Generator Engine** | Partial | Regex generator mishandles alternation, negated classes, non-capturing groups and escaped `]` (`BUG-08`); `fieldBoundary` in Copy/Paste mode cannot read the DOM. |
| **P1.4** | Open | Not yet started. |
| **P1.5 — Deterministic Session Log → Bug Report & Playwright Export** | Partial | Cypress export of `""` (`BUG-04`), `record()`/`setNote()` write race (`BUG-06`), unescaped U+2028/U+2029 (`BUG-09`), no `frameLocator` for iframe steps. |

## P2 — Opt-in AI assistance

| Track | Status | Evidence / open work |
| :--- | :--- | :--- |
| **P2.1 — Pluggable Local-First AI Provider Layer** | Partial | Fail-open confirmation when `confirmSend` is omitted (`SEC-02`), silent `storage.local` key fallback (`SEC-03`), `initAiSettings` untested (`CQ-03`). Port-qualified origins (`BUG-02`) and the missing `[::1]` permission are fixed. |
| **P2.2 — Context-Aware "Smart Edge Cases for This Field"** | Partial | Duplicate picker removal across IIFE injections (`BUG-01`), remote AI call without confirmation (`SEC-02`), case truncation (`BUG-03`), unsanitized logged field data (`SEC-04`), off-screen picker in small iframes (`BUG-10`). |
| **P2.3** | Open | Not yet started. |
| **P2.4 — AI Session Copilot: Bug Reports, Tests & Coverage Gaps** | Partial | Options page only, Playwright only, invalid `.toHaveValue()` on contenteditable (`BUG-05`), Markdown injection in Coverage Coach (`SEC-05`), swallowed errors (`CQ-04`). |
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
