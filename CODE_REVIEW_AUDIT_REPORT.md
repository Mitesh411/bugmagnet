# Bug Magnet — Comprehensive End-to-End Code Review, Security Audit & Production-Readiness Report

**Audit Date:** December 14, 2026  
**Audited Revision:** `master` @ `e2c3209` (rewritten from `6655fe8` after `SEC-01` history scrub) + uncommitted working tree (15 modified files, 2 untracked files: `scripts/build-extension.mjs`, `src/lib/smart-picker-listener.js`)  
**Primary Reference Document:** `bugmagnet_ai_product_roadmap.md`  
**Audit Scope:** Full static code review of all 5 entry points (`src/main/*`), 22 library modules (`src/lib/*`), 3 Node build scripts (`scripts/*`), templates/datasets (`template/*`, `extras/*`), 13 Jasmine spec suites (`test/*`), Docker/Makefile/config/docs, plus live execution of ESLint 10, `npm audit`, isolated esbuild production bundling, and Headless Chrome + Headless Firefox Testem runs.  
**Audit Policy:** Strictly read-only inspection — no application code, tests, scripts, or configuration files were modified during this audit.

---

## A. Executive Summary

### Overall Project Health
Bug Magnet has matured substantially since the prior December 11 baseline. The repository now ships a clean Manifest V3 architecture with **zero runtime dependencies**, **0 `npm audit` vulnerabilities**, **0 ESLint errors**, **350/350 passing cross-browser unit checks** (175 specs × Headless Chrome & Headless Firefox with zero deprecation warnings), and a **3.93 KB minified** core injection script (`inject-value.js`, comfortably under the ≤ 5 KB budget). Major prior blockers—MV3 service worker cold-wake race (`menuOpQueue`), IIFE content script isolation, `paste.js` `ClipboardEvent` ordering, `storage.sync` 8 KB quota overflow, `SEC-02` `saveCustomPack` auth/schema validation, `SEC-05` closed Shadow DOM, `SEC-06` Bug Report Markdown escaping, `BUG-04` listener leak, `BUG-06` React `useId()` selector escaping, `BUG-07` Smart Edge Case logging, and version single-sourcing (`4.1.0`)—were independently verified as implemented and regression-tested.

However, **several concrete high-impact defects remain**—including **new regressions introduced during the remediation wave** (notably IIFE closure isolation breaking duplicate Smart Picker cleanup in `smart-edge-cases.js`, a fail-open bypass of the remote AI pre-send confirmation toggle in `Smart Edge Cases`, and Firefox match-pattern breakage on port-qualified origins like `http://localhost:11434/*`). *(Note: `SEC-01` historical `pack.pem` exposure has been scrubbed from local and `origin` Git history and verified clean.)*

| Dimension | Rating | Summary Assessment |
| :--- | :---: | :--- |
| **Overall Codebase Health** | **8.1 / 10** | Clean modular ES codebase with strong determinism, scrubbed Git history (`SEC-01` ✅), and privacy-first defaults; a few targeted reliability, security, and cross-browser edge cases remain. |
| **Code Quality & Linting** | **8.2 / 10** | ESLint 10 passes cleanly on `src` and `test`, but `scripts/*.mjs` are excluded from linting, `storageCall` still references global `chrome`, and `options.js` AI UI logic lacks unit tests. |
| **Security Posture** | **8.0 / 10** | Strong zero-telemetry defaults, schema validation, closed Shadow DOM, ephemeral session keys, and scrubbed Git history (`SEC-01` ✅); remaining blockers are a fail-open confirmation bypass in Smart Edge Cases (`SEC-02`) and silent local-storage API key fallback (`SEC-03`). |
| **Performance & Footprint** | **8.8 / 10** | All primary bundle budgets pass (`inject-value.js` 3.93 KB, `paste.js` 1.86 KB, `pack/` total 125.1 KB); `size` is O(N); Session Log is paginated; minor `smart-edge-cases.js` regression (+38% to 6.76 KB min) and chunked-response buffering remain. |
| **Testing & Reliability** | **7.6 / 10** | 350/350 unit checks pass cleanly across Chrome & Firefox in 14.4s; missing CI/CD pipeline, code coverage reporting, Playwright MV3 E2E tests, and tests for `options.js` AI settings & `paste.js`. |
| **Production Readiness** | **CONDITIONAL NO-GO** | **Near-ready.** `SEC-01` Critical residual is resolved (0 Critical blockers). Resolve the 5 High blockers (`SEC-02`, `BUG-01`, `BUG-02`, `CQ-01`, `CFG-01`) and commit the dirty working tree before Chrome Web Store / AMO release. |

---

## B. Project Overview

### Technology Stack
- **Extension Platform:** Browser Extension Manifest V3 (`manifest_version: 3`, ES module service worker + IIFE content/options scripts), version `4.1.0`.
- **Language & Runtime:** Vanilla JavaScript (ES2020 build target, ESLint `ecmaVersion: 2024`), **0 runtime dependencies**.
- **Build & Tooling:** Node.js (`v24.20.0` verified locally; `>= 22` required), `esbuild` `^0.28.2`, `eslint` `^10.16.0` (flat config), `jasmine` `^7.0.0`, `testem` `^3.21.5`, `sourcemap-lookup` `^0.0.5`.
- **Sandbox / Container:** `docker/Dockerfile` (`node:22.24.0-trixie-slim`, Chromium, Firefox ESR) + `makefile`.

### Architecture Overview

```mermaid
flowchart LR
    SW["MV3 Service Worker\nsrc/main/extension.js (ESM, 56.15 KB)"]
    OPT["Options Page\nsrc/main/options.js (IIFE, 35.34 KB)"]
    INJ["Inject Script\nsrc/main/inject-value.js (IIFE, 3.93 KB)"]
    PST["Paste Script\nsrc/main/paste.js (IIFE, 1.86 KB)"]
    SMT["Smart Picker\nsrc/main/smart-edge-cases.js (IIFE, 6.76 KB)"]
    STOR[("chrome.storage\nsync / local / session")]
    AI["Optional AI Providers\nChrome AI / Local Ollama / BYOK HTTPS"]

    SW <--> STOR
    OPT <--> STOR
    SW -->|"executeScript + sendMessage (frameId)"| INJ
    SW -->|"copyToClipboard + executeScript"| PST
    SW <-->|"extractSchema / showPicker"| SMT
    SMT -->|"saveCustomPack / recordSmartInjection"| SW
    SW -.->|"opt-in"| AI
    OPT -.->|"opt-in (confirmExternalSend)"| AI
```

### Major Application Modules
| Layer | Files | Responsibility |
| :--- | :--- | :--- |
| **Entry Points (`src/main/`)** | `extension.js`, `inject-value.js`, `paste.js`, `smart-edge-cases.js`, `options.js` | MV3 service worker bootstrap, on-demand page injection/paste/picker scripts, and Options UI wiring. |
| **Menu & Browser Bridge (`src/lib/`)** | `context-menu.js`, `chrome-menu-builder.js`, `chrome-browser-interface.js`, `process-menu-object.js`, `validate-menu-config.js`, `inject-value-request-handler.js`, `paste-request-handler.js`, `copy-request-handler.js` | Serialized MV3 menu lifecycle (`menuOpQueue`), `frameId` forwarding, split `sync`/`local` storage, remote config fetching, and schema/sender validation. |
| **DOM Injection & Generators (`src/lib/`)** | `dom-injection.js`, `trigger-events.js`, `inject-value-to-active-element.js`, `resolve-page-value.js`, `get-request-value.js`, `standard-categories.js` | Deep focus traversal (open Shadow DOM + same-origin frames), React-safe native setter, composed `InputEvent`, and 10 `_type` value generators. |
| **Smart Picker & AI (`src/lib/`)** | `field-schema.js`, `smart-field-edge-cases.js`, `smart-picker-listener.js`, `ai-provider.js` | Zero-PII structural schema extraction, deterministic + AI edge-case generation, one-shot listener lifecycle, PII redaction, and AI provider routing. |
| **Session Log & Copilot (`src/lib/`)** | `session-log.js`, `session-copilot.js`, `init-session-log-widget.js`, `init-config-widget.js` | Local session log storage, CSV/Markdown/Bug Report/Playwright/Cypress exporters, heuristic Coverage Gap Coach, and Options widgets. |
| **Datasets & Build (`template/`, `scripts/`)** | `manifest.json`, `options.html`, `config.json` (347 items / 75 submenus / 17 categories), `ai-redteam-config.json` (32 items / 9 submenus), `build-extension.mjs`, `build-tests.mjs`, `pack-assets.mjs` | Manifest V3 metadata, static UI, built-in test catalogs, and cross-platform Node build scripts. |

### Important Dependencies
- **Runtime Dependencies:** None (`dependencies` omitted in `package.json`).
- **Dev Dependencies (7 direct, 255 total in `package-lock.json`):** `@eslint/js`, `esbuild`, `eslint`, `globals`, `jasmine`, `sourcemap-lookup`, `testem`, with `overrides` pinning `consolidate: ^1.0.4`, `glob: ^15.0.2`, `minimatch: ^11.0.11`.

---

## C. Roadmap Completion Verification

Every task marked completed (`~~...~~ ✅`) in `bugmagnet_ai_product_roadmap.md` was independently verified against the live codebase and test execution.

| Roadmap Task | Implementation Status | Evidence | Issues Identified | Assessment |
| :--- | :--- | :--- | :--- | :--- |
| ~~**Committed Private Signing Key & Artifacts** (`pack.pem`, `pack.crx`, `pack.zip`)~~ ✅ | **Verified Complete** | `pack.crx` & `pack.zip` deleted; `pack.pem` moved outside repo (`d:\New folder\bugmagnet-key-backup\pack.pem`); `.gitignore:9-12` ignores `*.pem`/`*.crx`/`*.zip`; `master` history scrubbed & force-pushed to `origin/master` (`e2c3209`); stale `origin/main_v1` & `origin/snyk-fix-*` branches deleted/pruned; `git gc --prune=now --aggressive` & `git rev-list --all --objects` verified 0 matches. | None in repo or Git history. *(Operational reminder: rotate signing key before any future store/enterprise signing if previously distributed.)* | Fully purged from workspace, `HEAD`, local `.git` objects, and `origin` remote history. |
| **P0.1 — MV3 Stateless Lifecycle & Menu Persistence** | **Verified Complete** | `src/main/extension.js:25-32`; `src/lib/context-menu.js:17,25-45,215-241` (`menuOpQueue`, `hydrate()`, `restoreMode()`); `src/lib/chrome-menu-builder.js:26-48,83-89` (`whenReady`, click queuing). Verified by `test/context-menu-spec.js:221-275` & `test/chrome-menu-builder-spec.js:92-106`. | Sequential `menu-N` IDs assume deterministic parity with browser menus; no Playwright real-worker sleep/wake E2E test yet (tracked in unstruck P0.5). | Eliminates MV3 cold-wake click loss, concurrent rebuild interleaving, and operational mode resets. |
| **P0.2 — Cross-Origin Iframe Targeting** | **Verified Complete** | `src/lib/chrome-menu-builder.js:20-22` captures `info.frameId`; forwarded through `context-menu.js:88-95,139-145`, `inject-value-request-handler.js`, `paste-request-handler.js`, `copy-request-handler.js`, `chrome-browser-interface.js:163-177,218-246`. Tested in `test/chrome-browser-interface-spec.js:97-116`. | Exported Playwright/Cypress tests do not yet emit `frameLocator` for recorded `frameUrl`; tiny iframes can clamp picker off-screen (`BUG-10`). | Core cross-origin iframe injection, copy, paste, and Smart Edge Cases targeting works as specified. |
| **P0.3 — `storage.sync` 8 KB Quota Cliff & Safe Remote Configs** | **Partially Implemented** | `src/lib/chrome-browser-interface.js:38-72,108-145,195-214` moves `additionalMenus` to `storage.local`, migrates legacy sync menus, enforces HTTPS/256 KB/15s timeout & origin permissions. `init-config-widget.js:20-41,97-115,139-148` adds schema validation, safe links, and Refresh. | `storageCall` checks global `chrome.runtime.lastError` (`CQ-01`); port-qualified origins break Firefox match patterns (`BUG-02`); optimistic DOM/state mutation, uncancelled timer, and cancelled file-dialog `TypeError` (`BUG-07`); chunked-response buffering (`SEC-06`). | Core quota cliff and scheme hardening are solved; reliability and Firefox permission edge cases remain. |
| **Deprecated APIs & Intrusive Alerts** | **Verified Complete** | `src/main/paste.js:8-38` (`ClipboardEvent` with `setData` before construction + `applyTextToElement`); `chrome-browser-interface.js:218-271` (Clipboard API + closed Shadow DOM toast replacing `alert()`); `context-menu.js:114-128` (`clipboardWrite` permission check). | Page-context `execCommand('copy')` fallback triggers page-observable `copy` event (`SEC-07`, Low); `removePermissions` lacks error guard (`CQ-01`). | Primary APIs modernized and blocking `alert()` calls fully eliminated. |
| **Functional, UI & Dataset Bugs** (Row 7 baseline) | **Verified Complete** | Empty-string injection fixed (`inject-value-to-active-element.js:92`, tested `L68-73`); `options.html:7` CSS fixed; `addLink` scheme/rel hardened (`init-config-widget.js:27-41`); `config.json:165` (`902`) and `config.json:450` (`\u20DD`) fixed and tested (`datasets-spec.js:40-43`). | All 5 named baseline bugs are resolved. (Other UI issues such as `#main` height overflow are tracked under `BUG-07`.) | Complete and regression-tested. |
| **P0.5 (Struck Subset) — Cross-Platform Build & Version Sync** | **Verified Complete** | `package.json:3` & `template/manifest.json:4` synchronized at `4.1.0` (`datasets-spec.js:47-49`); `scripts/pack-assets.mjs`, `scripts/build-extension.mjs`, `scripts/build-tests.mjs` replace POSIX `rm -rf`/`cp -R`; `testem/jasmine2runner.html` eliminates Mustache deprecation. | `scripts/*.mjs` not linted by `npm run lint` (`CQ-02`); `README.md` still documents old ESM/POSIX commands (`CQ-06`); CI/CD & E2E properly remain unstruck. | Cross-platform build, version single-sourcing, asset trimming, and Testem HTML migration verified working. |
| **P1.1 — AI / LLM Red-Teaming & Safety Payload Pack** | **Verified Complete** | `template/ai-redteam-config.json` (32 payloads, 8 OWASP LLM categories including invisible tag chars, BiDi, exfiltration, 4K–128K token overflow, synthetic PII); toggleable via `skipAiRedTeam` (`options.html:102`, `context-menu.js:193-195`). Verified in `test/datasets-spec.js:9-29`. | None blocking; all synthetic keys/domains use safe dummy values. | Complete, safe, toggleable, and well-tested. |
| **P1.2 — Modern Web & Security Dataset Refresh** | **Verified Complete** | `template/config.json` expanded to 347 items / 75 submenus across 17 categories (Dates & Timezones, Phone Numbers, Modern Security, Stripe/Adyen 3DS2); category checkboxes via `STANDARD_CATEGORIES` (`standard-categories.js`, `init-config-widget.js:56-82`, `context-menu.js:171-192`). | Expanding `<details>` category list overflows `#main { height: 400px; }` in `options.html:16-19` (`BUG-07`). | Dataset additions and category filtering are complete and parity-tested (`datasets-spec.js:30-46`). |
| **P1.3 — Dynamic & Field-Aware Value Generator Engine** | **Partially Implemented** | `get-request-value.js` & `resolve-page-value.js` support all 10 `_type` generators (`literal`, `size`, `uuid`, `ulid`, `timestamp`, `relativeDate`, `uniqueEmail`, `luhn`, `regex`, `fieldBoundary`). Dynamic values resolve once in SW (`context-menu.js:78-83`) and `fieldBoundary` returns `{ field, value }` for accurate logging. | `generateFromRegex` (`get-request-value.js:51-129`) mishandles `|`, `[^...]`, `(?:...)`, and `\]` (`BUG-08`); `fieldBoundary` in Copy/Paste mode falls back to default constants without reading DOM. | Strong engine with accurate logging, but regex generator breaks on common HTML5 `pattern` expressions. |
| **P1.5 — Deterministic Session Log → Bug Report & Playwright Export** | **Partially Implemented** | `inject-value-to-active-element.js:58-76` captures enriched metadata + React `useId()` safe CSS selectors (`formatIdSelector`); `session-log.js` provides `setNote`, Markdown-safe `sessionLogToBugReport`, Playwright & Cypress exporters; `init-session-log-widget.js` adds 50-entry pagination; `recordSmartInjection` logs Smart Picker clicks. | Cypress export crashes on `""` (`cy.type("")`, `BUG-04`); `SessionLog.record()`/`setNote()` have write race (`BUG-06`); U+2028/U+2029 unescaped in JS comments (`BUG-09`); truncated >1,000-char payloads & iframe `frameUrl` not reflected in test exports; no live storage refresh in Options (`CQ-08`). | Core reporting & Playwright exports work well; Cypress empty-string crash and write race need remediation. |
| **P2.1 — Pluggable Local-First AI Provider Layer** | **Partially Implemented** | `src/lib/ai-provider.js` defaults to `'none'`, supports Chrome Built-in AI / Ollama / BYOK OpenAI-compatible, redacts non-loopback prompts (`redactForAi`), enforces HTTPS, defaults API key to `storage.session`, applies 30s timeout & 256 KB cap; `manifest.json:7` declares `optional_host_permissions`. | **Fail-open confirmation bypass** when `confirmSend` is omitted (`SEC-02`); silent fallback to `storage.local` plaintext key when `storage.session` unavailable (`SEC-03`); Firefox rejects port-qualified origins (`BUG-02`); `http://[::1]/*` missing in manifest (`CFG-01`); `initAiSettings` untested (`CQ-03`). | Solid privacy-first design, but `SEC-02` and `SEC-03` violate stated zero-trust guarantees. |
| **P2.2 — Context-Aware "Smart Edge Cases for This Field"** | **Partially Implemented** | `field-schema.js` extracts zero-PII structural schema; `smart-field-edge-cases.js` generates deterministic/AI cases; `smart-edge-cases.js` uses closed Shadow DOM picker, logs clicks (`recordSmartInjection`), and saves validated packs (`saveCustomPack`); `smart-picker-listener.js` cleans up listeners on null schema, render, or 30s timeout. | **IIFE closure breaks duplicate picker removal** (`BUG-01`); calls remote AI without `confirmSend` (`SEC-02`); `cases.slice(0, 8)` drops `maxlength + 1` & ignores `minLength`/`required` (`BUG-03`); unsanitized `message.field` in `recordSmartInjection` & uncapped saved packs (`SEC-04`); negative coords in small iframes (`BUG-10`). | Functional end-to-end with listener leak & logging fixed, but `BUG-01` and `SEC-02` are release blockers. |
| **P2.4 — AI Session Copilot: Bug Reports, Tests & Coverage Gaps** | **Partially Implemented** | `session-copilot.js` implements Bug Report drafting, Playwright assertion refinement, and 6-heuristic Coverage Gap Coach; wired in `options.html:186-196` and `init-session-log-widget.js:63-79,166-186`. Tested in `test/session-copilot-spec.js`. | Options page only (no Side Panel); no entry selection; UI hardcodes Playwright only (no Cypress refinement); `buildRefinedPlaywright` emits invalid `.toHaveValue()` on `contenteditable` (`BUG-05`); Markdown injection in Coverage Coach heading & observation (`SEC-05`); silent error/cancellation swallowing (`CQ-04`); missing `.catch()` (`BUG-10`). | Useful deterministic + AI foundation, but several roadmap specs and escaping/error paths remain incomplete. |
| **Section 6 Targets: Bundle Size & Permissions** | **Verified Complete** | `inject-value.js` measured at **3.93 KB** min (4,029 B ≤ 5 KB target; roadmap text cites earlier 3.8 KB); `template/manifest.json:5-7` declares 4 required permissions, 2 `optional_permissions`, 3 `optional_host_permissions`. | Minor text drift in roadmap (`3.8 KB` vs current `3.93 KB`). | Both guardrails verified satisfied. |

**Verification Summary (14 Completed Tracks + 2 Metric Targets):** **8 Verified Complete (57%)**, **6 Partially Implemented (43%)**, **0 Incorrectly Implemented**, **0 Not Implemented**, **0 Unable to Verify**. *(Unstruck roadmap items — P0.4 Firefox manifest parity, P0.5 CI/E2E, P1.4, P2.3, P2.5, P3.1–P3.4 — are appropriately marked open.)*

---

## D. Code Quality & Linting Findings

### Automated Linting Results
- **Executed:** `node ./node_modules/eslint/bin/eslint.js src test` → **Exit 0** (0 errors, 0 warnings).
- **Executed:** `node ./node_modules/eslint/bin/eslint.js scripts/build-extension.mjs scripts/build-tests.mjs scripts/pack-assets.mjs` → **Exit 0**, **but** `--print-config` confirms none of the repository's formatting/style rules (`semi`, `indent`, `quotes`, `one-var`, `globals.node`) apply to `scripts/*.mjs`.

### Code Quality Findings

| Issue ID | Severity | File & Line | Description | Technical Impact | Recommended Solution |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **CQ-01** | **High** | [chrome-browser-interface.js](file:///d:/New%20folder/bugmagnet/src/lib/chrome-browser-interface.js#L7-L35), [L189-L193](file:///d:/New%20folder/bugmagnet/src/lib/chrome-browser-interface.js#L189-L193), [L215-L217](file:///d:/New%20folder/bugmagnet/src/lib/chrome-browser-interface.js#L215-L217) | `storageCall` (L11) inspects global `chrome.runtime.lastError` instead of the constructor-injected `chrome` parameter. `resolveTargetTab` (L33-34) assumes `chrome.tabs.query` returns a Promise (no callback fallback for Firefox `chrome.*`). `requestPermissions` logs raw errors via `console.log(e)` (L190), and `removePermissions` (L216) lacks `try/catch` and `lastError` handling. | Storage quota/runtime errors are missed when using injected/mocked `chrome` instances or wrapped APIs; `chrome.tabs.query` can throw on callback-only `chrome.*` bindings in Firefox; unhandled rejections in `removePermissions`. | Move `storageCall` inside `ChromeBrowserInterface(chrome)` (or pass `chrome` into it), support callback + Promise in `resolveTargetTab`, guard `removePermissions` with `try/catch` + `lastError`, and remove `console.log(e)`. |
| **CQ-02** | **Medium** | [package.json](file:///d:/New%20folder/bugmagnet/package.json#L6), [eslint.config.mjs](file:///d:/New%20folder/bugmagnet/eslint.config.mjs#L1-L68) | `"lint": "eslint src test"` excludes `scripts/*.mjs`, and `eslint.config.mjs` defines no Node config block for `scripts/**/*.mjs`. Both `scripts/pack-assets.mjs:19` and `scripts/build-tests.mjs:24` use multiple `const` declarations inconsistent with the repo's `one-var` rule. | Build script regressions, undefined Node globals, or style drift can enter `scripts/` undetected by `npm run lint`. | Add a `files: ['scripts/**/*.mjs']` block with `globals.node` in `eslint.config.mjs` and change `"lint"` to `"eslint src test scripts"`. |
| **CQ-03** | **Medium** | [options.js](file:///d:/New%20folder/bugmagnet/src/main/options.js#L24-L100) | `initAiSettings` and a duplicate `requestOriginPermission` helper (duplicating `chrome-browser-interface.js:195-214`) live inline inside the unexported `src/main/options.js` entry point. | Zero unit test coverage for AI Settings form loading, validation error display, host permission prompt, and session vs. persistent key messaging; logic duplication risks divergence. | Extract `initAiSettings` to `src/lib/init-ai-settings-widget.js`, reuse `ChromeBrowserInterface.requestOriginPermission`, and add Jasmine specs. |
| **CQ-04** | **Medium** | [session-copilot.js](file:///d:/New%20folder/bugmagnet/src/lib/session-copilot.js#L105), [L123](file:///d:/New%20folder/bugmagnet/src/lib/session-copilot.js#L123), [L163](file:///d:/New%20folder/bugmagnet/src/lib/session-copilot.js#L163); [smart-field-edge-cases.js](file:///d:/New%20folder/bugmagnet/src/lib/smart-field-edge-cases.js#L155) | All AI callers use `.catch(() => ({ source: 'deterministic', ... }))`, discarding HTTP 401/429/CORS errors, timeouts, invalid JSON, and explicit user cancellation of `confirmExternalSend`. | Users configuring Ollama/BYOK receive silent local fallback labeled `(deterministic)` with no diagnostic clue why their AI endpoint failed or that they cancelled a send. | Return an optional `fallbackReason` (e.g., `'cancelled'`, `'HTTP 401'`, `'timeout'`) and display it in the Options status line / picker title without breaking offline fallback. |
| **CQ-05** | **Medium** | [inject-value-to-active-element.js](file:///d:/New%20folder/bugmagnet/src/lib/inject-value-to-active-element.js#L13-L22), [session-log.js](file:///d:/New%20folder/bugmagnet/src/lib/session-log.js#L241-L250) | `escapeAttrValue`/`formatIdSelector` and `escapeCssAttr`/`formatIdCssSelector` are duplicated identically across two modules; similarly `parseNum` in `field-schema.js:3-9` parallels `parseNumberAttr` in `inject-value-to-active-element.js:44-56`. | Risk of behavioral divergence when escaping edge-case CSS identifiers or parsing numeric attributes. | Extract a tiny zero-dependency `src/lib/dom-selector.js` shared by `inject-value-to-active-element.js`, `field-schema.js`, and `session-log.js`. |
| **CQ-06** | **Low** | [README.md](file:///d:/New%20folder/bugmagnet/README.md#L94-L142), [L178-L194](file:///d:/New%20folder/bugmagnet/README.md#L178-L194); [CONTRIBUTING.md](file:///d:/New%20folder/bugmagnet/CONTRIBUTING.md#L15-L21) | `README.md` omits 9 added modules/scripts from its tree, lists `152 specs` instead of `175`, instructs Windows users to run `esbuild ... --format=esm` for content scripts (which causes re-injection `SyntaxError`), claims `package.json` still uses `rm -rf`/`cp -R`, and lists already-fixed items as open pre-release blockers. `CONTRIBUTING.md` omits `smart-edge-cases.js` and `scripts/`, and still says `config.json` is copied into `pack/`. | Contributors following README Windows instructions will build broken ESM content scripts and get misleading architecture guidance. | Update `README.md` and `CONTRIBUTING.md` to reference `node scripts/pack-assets.mjs` + `node scripts/build-extension.mjs`, accurate file trees, and 175 specs / 350 checks. |
| **CQ-07** | **Low** | [package.json](file:///d:/New%20folder/bugmagnet/package.json#L7), [docker/Dockerfile](file:///d:/New%20folder/bugmagnet/docker/Dockerfile#L24-L27), [makefile](file:///d:/New%20folder/bugmagnet/makefile#L22) | `npm run build` runs only `build-extension.mjs` (emitting JS into `pack/` without `manifest.json`/`options.html`/icons). `docker/Dockerfile` uses legacy space-separated `ENV PUPPETEER_ARGS "..."` and shell-form `ENTRYPOINT /bin/bash`, while `makefile:22` runs the container as `-u 0` (root) despite setting `PATH=/builder/.local/bin`. | Developers running `npm run build` get an unloadable `pack/` folder; Docker emits build warnings and runs unnecessarily as root. | Make `build` invoke `pack-assets.mjs` or document `pack-extension` clearly; modernize `Dockerfile` to `ENV KEY=val` and exec-form `ENTRYPOINT ["/bin/bash"]`. |
| **CQ-08** | **Low** | [smart-edge-cases.js](file:///d:/New%20folder/bugmagnet/src/main/smart-edge-cases.js#L2), [init-session-log-widget.js](file:///d:/New%20folder/bugmagnet/src/lib/init-session-log-widget.js#L188-L192) | Importing `describeField` from `inject-value-to-active-element.js` pulled extra DOM/selector helpers into `smart-edge-cases.js` (+38% size: 4.9 KB → 6.76 KB min). `initSessionLogWidget` does not subscribe to `chrome.storage.onChanged`, so keeping Options open while testing requires manual page reload to see new entries. | Slightly larger on-demand script bundle and stale Options Session Log view during active exploratory testing. | Share lightweight field-description utilities in `field-schema.js` and add an optional `storage.onChanged` listener in `options.js` to refresh the Session Log widget live. |

---

## E. Security Audit Findings

Reviewed against OWASP Top 10, browser extension MV3 threat models (untrusted web page → isolated content script → privileged service worker → remote AI/config endpoints), secret management, XSS/Markdown injection, SSRF, and resource exhaustion. **No secret or key contents were read or included in this report.**

### Verified Security Remediations (Previously Open, Confirmed Fixed)
- **`saveCustomPack` Auth & Schema Validation:** `src/lib/validate-menu-config.js:110-140` enforces `sender.id === runtimeId`, rejects `__proto__`/`constructor`/`prototype`, rejects `null` leaves, bounds depth (≤ 6), items (≤ 500), size (≤ 256 KB), and pack name (≤ 100 chars). `process-menu-object.js:1,14-25` safely skips unsafe keys and `null` leaves.
- **Closed Shadow DOM UI:** Both `smart-edge-cases.js:19` and `chrome-browser-interface.js:257` use `attachShadow({ mode: 'closed' })` with no predictable host ID, preventing untrusted page scripts from reading/tampering with picker buttons or toast contents.
- **Bug Report Markdown Injection (`sessionLogToBugReport`):** `session-log.js:137-225` uses adaptive CommonMark backtick fencing (`markdownCodeSpan`), control-character stripping, and `markdownInline` escaping (`\`, `|`, `` ` ``, `<`, `[`, `]`, `*`, `_`).
- **HTTPS Enforcement & Redaction on Remote `ollama`:** `ai-provider.js:30-50,207-208` and `chrome-browser-interface.js:113-115` reject plaintext `http://` for non-loopback hosts and apply `redactForAi` to all non-loopback endpoints (including remote `ollama`).

### Active Security Findings

| Issue ID | Severity | CWE / OWASP | Affected Component | Vulnerability Description & Impact | Recommended Remediation |
| :--- | :---: | :--- | :--- | :--- | :--- |
| ~~**SEC-01**~~ ✅ | ~~**Critical** *(Residual)*~~ | ~~CWE-798 / CWE-312 (A02)~~ | ~~Git commit `9e50959` (`pack.pem`), local workspace `pack.pem`~~ | ~~Although `pack.pem`, `pack.crx`, and `pack.zip` were untracked from `HEAD` (`8578e5f`, `599625b`) and added to `.gitignore`, the 28-line private signing key remains permanently retrievable from Git history (`git log --all -- pack.pem` → commit `9e50959`) and still resides untracked on local disk.~~ | **Resolved (2026-12-14):** Deleted `pack.crx`/`pack.zip`, moved `pack.pem` outside the repo (`d:\New folder\bugmagnet-key-backup\pack.pem`), scrubbed `ea4790a..HEAD` via `git filter-branch`, force-pushed `origin/master` (`e2c3209`), deleted/pruned stale `origin` branches (`main_v1`, `snyk-fix-*`), purged reflogs + `git gc --prune=now --aggressive`, and verified `git rev-list --all --objects` + `git cat-file -e 9e50959` return 0 matches. *(Treat historical key as rotated/retired for any store signing.)* |
| **SEC-02** | **High** | CWE-862 / CWE-359 (A01 / A04) | [ai-provider.js](file:///d:/New%20folder/bugmagnet/src/lib/ai-provider.js#L212-L217), [smart-field-edge-cases.js](file:///d:/New%20folder/bugmagnet/src/lib/smart-field-edge-cases.js#L139-L146), [context-menu.js](file:///d:/New%20folder/bugmagnet/src/lib/context-menu.js#L155) | **Fail-open bypass of pre-send remote AI confirmation.** `requestAiText` checks `if (isRemote && active.confirmExternalSend && typeof confirmSend === 'function')`. Because `generateFieldEdgeCases` runs in the MV3 service worker (where `window.confirm` does not exist) and passes no `confirmSend` callback, the `typeof confirmSend === 'function'` guard evaluates to `false` and **silently skips confirmation**. Even when the user explicitly enables *"Preview & confirm redacted payload before remote AI calls"* (`confirmExternalSend: true`, the default), clicking **Smart Edge Cases for This Field** immediately transmits page field metadata (`label`, `placeholder`, `describedByText`, `name`, `id`, `pattern`) to the remote BYOK/Ollama endpoint without asking. | Make `requestAiText` **fail-closed**: when `isRemote && active.confirmExternalSend` is true and `typeof confirmSend !== 'function'`, reject with an explicit error (falling back to local deterministic edge cases or showing an inline confirmation step inside the closed Shadow DOM picker in `smart-edge-cases.js` before calling the remote endpoint). |
| **SEC-03** | **Medium** | CWE-312 (A02) | [ai-provider.js](file:///d:/New%20folder/bugmagnet/src/lib/ai-provider.js#L98-L106), [options.js](file:///d:/New%20folder/bugmagnet/src/main/options.js#L89-L91) | **Silent plaintext API key persistence when `storage.session` is unavailable.** `saveAiConfig` computes `apiKey: (persistApiKey || !hasSession) ? apiKey : ''`. If `chrome.storage.session` is absent (e.g., older Firefox MV3 runtimes or restricted contexts) and the user left *"Remember API key across browser restarts"* **unchecked** (`persistApiKey: false`), the plaintext API key is silently persisted to disk in `chrome.storage.local` while `options.js:91` still reports `"AI settings saved (API key kept for this browser session only)."` | If `!hasSession && !persistApiKey && apiKey`, do NOT silently persist to `chrome.storage.local`; reject with a clear message asking the user to either check persistent storage explicitly or upgrade their browser. |
| **SEC-04** | **Medium** | CWE-20 / CWE-400 (A03 / A04) | [validate-menu-config.js](file:///d:/New%20folder/bugmagnet/src/lib/validate-menu-config.js#L130-L136), [L156-L171](file:///d:/New%20folder/bugmagnet/src/lib/validate-menu-config.js#L156-L171) | (1) `handleRecordSmartInjectionMessage` accepts any `message.field` object without allowlisting keys, rejecting arrays/deep nesting, or capping string lengths (`label`, `validationMessage`, `selector` come from untrusted page DOM attributes and are persisted straight into `chrome.storage.local`). (2) `handleSaveCustomPackMessage` appends packs to `additionalMenus` without capping total pack count (each up to 256 KB), allowing repeated clicks/automation to exhaust the 10 MB `chrome.storage.local` quota, and performs an unserialized read-modify-write. | Allowlist and length-cap `field` properties (`tag`, `type`, `name`, `id`, `label`, `placeholder`, `role`, `testId`, `selector`, `maxLength`, `pattern`, `valid`, `validationMessage`, `inShadowDom`) in `handleRecordSmartInjectionMessage`. Cap total saved custom packs (e.g., `MAX_CUSTOM_PACKS = 50`) or deduplicate by name in `handleSaveCustomPackMessage`. |
| **SEC-05** | **Medium** | CWE-116 / CWE-79 (A03) | [session-copilot.js](file:///d:/New%20folder/bugmagnet/src/lib/session-copilot.js#L78-L87), [L110-L115](file:///d:/New%20folder/bugmagnet/src/lib/session-copilot.js#L110-L115) | **Markdown injection & `String.replace` substitution hazard in Session Copilot.** `analyzeCoverageGaps` (L79) writes ``### ${f.field}`` directly into Markdown without escaping; `f.field` originates from untrusted AUT DOM labels/selectors, allowing a malicious page to inject arbitrary Markdown links, tracking images (`![](https://...)`), or raw HTML into copied Coverage Gap reports pasted into Jira/GitHub. Additionally, `draftBugReportWithCopilot` (L111-114) uses `report.replace(..., '- ' + observation.trim())` without escaping Markdown/newlines and without a replacer function, so `$&` / `` $` `` / `$'` in tester notes corrupts the report output. | Escape `f.field` via shared `markdownInline` (stripping newlines/control chars) in `analyzeCoverageGaps`; escape `observation` and use a callback `() => ...` in `String.prototype.replace` inside `draftBugReportWithCopilot`. |
| **SEC-06** | **Low** | CWE-400 / CWE-359 | [chrome-browser-interface.js](file:///d:/New%20folder/bugmagnet/src/lib/chrome-browser-interface.js#L127-L138), [ai-provider.js](file:///d:/New%20folder/bugmagnet/src/lib/ai-provider.js#L52-L68), [L135-L149](file:///d:/New%20folder/bugmagnet/src/lib/ai-provider.js#L135-L149) | (1) When a remote server uses `Transfer-Encoding: chunked` (omitting `Content-Length`), both `getRemoteFile` and `readBoundedResponseText` await full `response.text()` into memory before checking `text.length > maxBytes`, allowing a malicious/misconfigured server to allocate tens of MB before rejection. (2) `redactForAi` does not redact URL fragment secrets (`#access_token=...`), `Basic <base64>` auth headers, or `session`/`cookie`/`jwt` query keys. | Stream response chunks via `response.body.getReader()` with a running `TextDecoder`/byte counter that aborts via `AbortController` as soon as `bytes > maxBytes`. Expand `redactForAi` patterns to cover `#access_token=`, `Basic `, and `session`/`jwt` query parameters. |
| **SEC-07** | **Low** | CWE-200 | [chrome-browser-interface.js](file:///d:/New%20folder/bugmagnet/src/lib/chrome-browser-interface.js#L218-L246) | `copyToClipboard` executes inside the active tab's page context; if `navigator.clipboard.writeText` rejects (e.g., unfocused/iframe policy), the fallback `document.execCommand('copy')` fires a DOM `copy` event observable by untrusted page scripts. | Acceptable low-risk fallback for non-sensitive test payloads; for Chrome MV3, consider an offscreen document (`chrome.offscreen`) for fully isolated clipboard writes in a future release. |

---

## F. Performance & Scalability Findings

### Verified Production Bundle Sizes (Measured Isolated via `esbuild --bundle --minify --platform=browser --target=es2020`)

| Bundle | Format | Minified Size | Unminified Size | Budget / Baseline | Status | Notes |
| :--- | :---: | :---: | :---: | :--- | :---: | :--- |
| `inject-value.js` | IIFE | **3.93 KB** (4,029 B) | 8.05 KB (8,248 B) | ≤ 5 KB (prior 14.1 KB unmin) | **PASS** | Under 5 KB budget; grew +130 B from 3.8 KB after `formatIdSelector` (`BUG-06`). |
| `paste.js` | IIFE | **1.86 KB** (1,900 B) | 3.92 KB (4,012 B) | ~2 KB (prior 14.9 KB unmin) | **PASS** | Uses `dom-injection.js` directly; zero generator code bundled. |
| `smart-edge-cases.js` | IIFE | **6.76 KB** (6,921 B) | 12.51 KB (12,813 B) | Lazy on-demand (prior 19.4 KB unmin / 4.9 KB min) | **WARN** | Grew +38% (4.9 → 6.76 KB min) when `BUG-07` imported `describeField` from `inject-value-to-active-element.js`. |
| `options.js` | IIFE | **35.34 KB** (36,191 B) | 66.10 KB (67,689 B) | Options page only (prior 73.5 KB unmin) | **PASS** | `STANDARD_CATEGORIES` avoids bundling 22.9 KB `config.json`. |
| `extension.js` | ESM | **56.15 KB** (57,495 B) | 86.82 KB (88,906 B) | Service worker | **OK** | Inlines `config.json` (22.9 KB) + `ai-redteam-config.json` (4.2 KB) + all SW logic. |
| **Total `pack/` Output** | 9 files | **125.1 KB** (128,140 B) | — | No duplicate JSON assets | **PASS** | `scripts/pack-assets.mjs` excludes redundant raw `config.json` & `ai-redteam-config.json` (~27 KB saved). |

### Verified Performance Improvements & Remaining Bottlenecks
- **Verified Fixed:**
  - `menuOpQueue` (`context-menu.js:17,25-29`) serializes `hydrate()`, `init()`, and `storage.onChanged` rebuilds.
  - `resolveSizeValue` (`resolve-page-value.js:3-9`) uses O(N) `String.prototype.repeat()` (eliminating quadratic 512 KB string allocation).
  - Dynamic values (`uuid`, `ulid`, `timestamp`, `relativeDate`, `uniqueEmail`, `luhn`, `regex`) resolve once in the service worker (`context-menu.js:12,78-83`).
  - Session Log UI renders 50 entries at a time with on-demand *"Show older entries"* pagination (`init-session-log-widget.js:14,80-120`).
- **Remaining Optimization Opportunities:**
  1. **Category Checkbox Rebuild Burst (`init-config-widget.js:68-77`):** Each checkbox toggle immediately calls `saveOptions()`, triggering `storage.onChanged` → `menuBuilder.removeAll()` → ~460 sequential `chrome.contextMenus.create()` IPC calls. Rapidly toggling 5 categories triggers 5 full ~460-item menu teardown/rebuild cycles back-to-back. Debouncing `storage.onChanged` rebuilds by ~150–250 ms in `context-menu.js` eliminates redundant IPC storms.
  2. **`smart-edge-cases.js` Shared Metadata Deduplication (`CQ-08`):** Extracting `describeField` / `formatIdSelector` cleanly removes redundant attribute-parsing overlap between `field-schema.js` and `inject-value-to-active-element.js`, shrinking `smart-edge-cases.js` back toward ~4.5 KB minified.
  3. **Streaming Response Size Cap (`SEC-06`):** Enforcing `maxBytes` incrementally via `response.body.getReader()` avoids worst-case heap spikes on chunked remote responses.

---

## G. Bug & Functional Defect Report

| Bug ID | Severity | File & Line | Reproducible Scenario | Expected Behavior | Actual Behavior & Impact |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **BUG-01** | **High** | [smart-edge-cases.js](file:///d:/New%20folder/bugmagnet/src/main/smart-edge-cases.js#L6-L14), [L30](file:///d:/New%20folder/bugmagnet/src/main/smart-edge-cases.js#L30); [build-extension.mjs](file:///d:/New%20folder/bugmagnet/scripts/build-extension.mjs#L22-L31) | Right-click Field A → **Smart Edge Cases for This Field** (picker #1 opens). Without closing picker #1, right-click Field B → **Smart Edge Cases for This Field**. | Picker #1 is cleanly removed before picker #2 opens. | Because `smart-edge-cases.js` is bundled as an IIFE, each `executeScript` call creates a brand-new closure where `let activeHost = null`. `removeExistingPicker()` sees `null` and does nothing, **leaving orphaned duplicate closed Shadow DOM pickers stacked on the page** (regression introduced when removing fixed host ID in `SEC-05` + switching to IIFE). Store the active host on an isolated-world `Symbol.for('bugmagnet.smartPickerHost')` on `globalThis` (100% invisible to page JS). |
| **BUG-02** | **High** | [ai-provider.js](file:///d:/New%20folder/bugmagnet/src/lib/ai-provider.js#L24), [L46](file:///d:/New%20folder/bugmagnet/src/lib/ai-provider.js#L46); [chrome-browser-interface.js](file:///d:/New%20folder/bugmagnet/src/lib/chrome-browser-interface.js#L198-L209); [options.js](file:///d:/New%20folder/bugmagnet/src/main/options.js#L24-L31); [manifest.json](file:///d:/New%20folder/bugmagnet/template/manifest.json#L7) | 1) On Firefox, open Options → AI Settings → select **Local Ollama** (default `http://localhost:11434/v1/chat/completions`) → Save. 2) Or on Chrome/Firefox, enter `http://[::1]:11434/v1/chat/completions` → Save. | Host permission prompt succeeds for `http://localhost/*` (covering all ports) and IPv6 loopback is handled consistently. | `validateAiEndpoint` and `requestOriginPermission` construct `${parsed.origin}/*` = `http://localhost:11434/*`. **Firefox WebExtensions match patterns do not allow explicit ports**, causing permission request failure. Additionally, `isLoopbackUrl` allows `::1`/`[::1]` even though `manifest.json` omits `http://[::1]/*`, and both permission callbacks fail to read `chrome.runtime.lastError`. Fix by stripping port (`${parsed.protocol}//${parsed.hostname}/*`) and checking `chrome.runtime.lastError`. |
| **BUG-03** | **Medium** | [smart-field-edge-cases.js](file:///d:/New%20folder/bugmagnet/src/lib/smart-field-edge-cases.js#L124-L136), [field-schema.js](file:///d:/New%20folder/bugmagnet/src/lib/field-schema.js#L42-L44) | Focus `<input type="text" maxlength="20">` (7 base text cases + 2 maxlength cases = 9) or `<input type="email" maxlength="30" pattern=".+@.+">` (6 + 2 + 1 = 9) and run Smart Edge Cases. | Both `Exact maxlength` and `maxlength + 1` overflow cases are included in the 8 suggestions. | `return cases.slice(0, 8)` silently truncates the 9th item — **dropping `maxlength + 1`**, one of the highest-signal boundary tests. Also `minLength` and `required` extracted by `field-schema.js` are never used by `generateDeterministicFieldEdgeCases`. |
| **BUG-04** | **Medium** | [session-log.js](file:///d:/New%20folder/bugmagnet/src/lib/session-log.js#L290-L356) | Inject an empty string (`""`, e.g., `minLengthMinusOne` or Smart Edge Case `Empty string`) with Session Log enabled, then click **Export Cypress** and run the exported `.cy.js`. | Exported Cypress test clears the input cleanly (`cy.get(...).clear();`). | Line 352 emits `cy.get(...).clear().type("", { parseSpecialCharSequences: false });`, which **throws an immediate runtime error in Cypress** (`cy.type() cannot accept an empty string`). Additionally, values truncated at 1,000 chars (`MAX_VALUE_LENGTH`) and cross-origin iframe `frameUrl` entries export without truncation notices or `frameLocator` wrappers. |
| **BUG-05** | **Medium** | [session-copilot.js](file:///d:/New%20folder/bugmagnet/src/lib/session-copilot.js#L126-L155), [init-session-log-widget.js](file:///d:/New%20folder/bugmagnet/src/lib/init-session-log-widget.js#L70-L73) | Inject into a `contenteditable` div with `valid: true` (or any entry list where `sessionLogToPlaywright` format changes), then run **Copilot: Refine Playwright Test**. | Valid assertion emitted (e.g., `toContainText` for `contenteditable`, `toHaveValue` only for `input`/`textarea`/`select`); Cypress refinement accessible. | `buildRefinedPlaywright` regex-parses its own output string and emits `expect(locator).toHaveValue(...)` for any `field.valid === true` regardless of tag (failing on `contenteditable`). Also `init-session-log-widget.js:71` hardcodes `'playwright'`, making Cypress refinement unreachable in the UI (and `refineAutomatedTestWithCopilot` adds no assertions for Cypress). |
| **BUG-06** | **Medium** | [session-log.js](file:///d:/New%20folder/bugmagnet/src/lib/session-log.js#L25-L66) | Trigger two rapid injections (or edit a note in Options concurrently with an injection). | Both entries/notes are preserved deterministically in `chrome.storage.local`. | `record()` and `setNote()` perform unserialized `readEntries()` → `storage.set()` cycles; concurrent calls read the same snapshot and the last write silently overwrites/drops the earlier entry. Serialize mutations via an internal Promise queue (matching `ContextMenu`'s `menuOpQueue`). |
| **BUG-07** | **Medium** | [options.html](file:///d:/New%20folder/bugmagnet/template/options.html#L16-L19), [init-config-widget.js](file:///d:/New%20folder/bugmagnet/src/lib/init-config-widget.js#L13-L19), [L107-L121](file:///d:/New%20folder/bugmagnet/src/lib/init-config-widget.js#L107-L121), [L144-L147](file:///d:/New%20folder/bugmagnet/src/lib/init-config-widget.js#L144-L147), [L199-L200](file:///d:/New%20folder/bugmagnet/src/lib/init-config-widget.js#L199-L200) | 1) Open Options and expand **Select standard category packs** (`<details>`). 2) Trigger a file chooser `change` event with empty `files` (cancel dialog). 3) Trigger two error messages 1s apart, or fail `saveOptions()`. | `#main` expands naturally without overlapping `#session-log`; empty file selection returns safely; latest status stays visible 1.5s; failed saves do not corrupt UI list. | `#main { height: 400px; }` causes expanded `<details>` content to overlap `#session-log`. Line 200 accesses `this.files[0].name` without checking `if (!fileInfo) return;` (`TypeError`). `showErrorMsg` does not cancel prior `setTimeout`. `additionalMenus` is mutated and re-rendered optimistically before `saveOptions()` resolves. |
| **BUG-08** | **Medium** | [get-request-value.js](file:///d:/New%20folder/bugmagnet/src/lib/get-request-value.js#L51-L129) | Use `{ _type: 'regex', pattern: '^(USD|EUR)-[0-9]{3}$' }`, `^[^0-9]{4}$`, or `^(?:AB|CD)\d{2}$` (also triggered automatically by Smart Edge Cases from HTML `pattern` attributes). | Generates a string matching the regular expression. | `generateFromRegex` ignores `|` (emitting literal `|`), ignores `^` negation in `[^0-9]` (generating `^` or digits!), emits literal `?:` for `(?:...)`, and splits early on escaped `\]` inside `[...]`. |
| **BUG-09** | **Low** | [session-log.js](file:///d:/New%20folder/bugmagnet/src/lib/session-log.js#L237-L239) | Record an entry whose note, menu name, or validation message contains Unicode U+2028 (Line Separator) or U+2029 (Paragraph Separator), then export Playwright or Cypress. | Valid, single-line JS comment. | `commentLine` replaces only `\r?\n`, leaving `\u2028`/`\u2029` unescaped; JavaScript parsers treat them as line terminators inside `//` comments, producing invalid JS syntax. |
| **BUG-10** | **Low** | [smart-edge-cases.js](file:///d:/New%20folder/bugmagnet/src/main/smart-edge-cases.js#L31), [L51-L57](file:///d:/New%20folder/bugmagnet/src/main/smart-edge-cases.js#L51-L57); [init-session-log-widget.js](file:///d:/New%20folder/bugmagnet/src/lib/init-session-log-widget.js#L167-L185) | 1) Invoke Smart Edge Cases inside an iframe shorter than 260px or narrower than 340px. 2) Click **Copy Output** in Copilot when clipboard permissions reject, or trigger an error in `runCopilot`. | Picker clamps to `>= 12px` (`Math.max(12, Math.min(...))`); rejected clipboard/messaging promises are caught cleanly. | `Math.min(Math.max(rect.bottom + 6, 12), window.innerHeight - 260)` evaluates to a negative pixel offset when `window.innerHeight < 260`, pushing the picker off-screen. `sendMessage` (`smart-edge-cases.js:51`), `copyText` (`init-session-log-widget.js:183`), and `runCopilot` (`L167-173`) lack `.catch()` handlers. |

---

## H. Testing & Coverage Assessment

### Executed Commands & Verified Results (December 14, 2026)

| Check | Exact Command Executed | Result | Observations |
| :--- | :--- | :---: | :--- |
| **ESLint (`src`, `test`)** | `node ./node_modules/eslint/bin/eslint.js src test` | **PASS (Exit 0)** | 0 errors, 0 warnings across 27 source + 14 test files. |
| **ESLint (`scripts`)** | `node ./node_modules/eslint/bin/eslint.js scripts/*.mjs` | **PASS (No style rules)** | Confirmed via `--print-config` that repo style rules (`semi`, `indent`, `one-var`) do not cover `scripts/`. |
| **Cross-Browser Unit Tests** | `node ./node_modules/testem/testem.js ci -l "Headless Chrome,Headless Firefox" -R dot` | **PASS (350/350, 0 fail, 0 skip)** | `175 specs × 2 browsers` in `14,403 ms`; **0 Testem Mustache deprecation warnings**. |
| **Production Bundle Check** | Isolated esbuild mirror of `scripts/build-extension.mjs` to scratch directory | **PASS (Exit 0)** | Exact byte-for-byte match with `pack/`: `inject-value.js` 3.93 KB, `paste.js` 1.86 KB, `smart-edge-cases.js` 6.76 KB, `options.js` 35.34 KB, `extension.js` 56.15 KB. |
| **Dependency Security Audit** | `cmd /c npm audit --json` | **PASS (0 vulnerabilities)** | 0 info / 0 low / 0 moderate / 0 high / 0 critical across 255 total dev packages. |

### Test Suite Inventory (13 Spec Files, 175 `it()` Specs → 350 Multi-Browser Checks)
| Spec File | Specs (`it`) | Primary Modules Covered |
| :--- | :---: | :--- |
| `init-config-widget-spec.js` | 31 | `init-config-widget.js` (custom files, remote URLs, pack toggles, validation) |
| `context-menu-spec.js` | 29 | `context-menu.js` (init, hydrate, `menuOpQueue`, `frameId`, dynamic single-resolution, Session Log) |
| `session-log-spec.js` | 27 | `session-log.js`, `init-session-log-widget.js` (recording, notes, CSV/MD/Bug Report/Playwright/Cypress, pagination) |
| `inject-value-to-active-element-spec.js` | 26 | `inject-value-to-active-element.js`, `dom-injection.js`, `trigger-events.js`, `resolve-page-value.js` |
| `security-hardening-spec.js` | 11 | `validate-menu-config.js`, `ai-provider.js`, `session-log.js`, `process-menu-object.js`, `manifest.json` |
| `get-request-value-spec.js` | 10 | `get-request-value.js` (all 10 `_type` generators) |
| `chrome-browser-interface-spec.js` | 9 | `chrome-browser-interface.js` (split storage, `frameId`, closed Shadow DOM toast, HTTPS/size limits, origin permissions) |
| `chrome-menu-builder-spec.js` | 9 | `chrome-menu-builder.js` (menu creation, `frameId`, cold-wake `whenReady` queue) |
| `smart-field-edge-cases-spec.js` | 7 | `smart-field-edge-cases.js`, `field-schema.js`, `smart-picker-listener.js`, `ai-provider.js` |
| `datasets-spec.js` | 6 | `config.json`, `ai-redteam-config.json`, `standard-categories.js`, `package.json` ↔ `manifest.json` version sync |
| `process-menu-object-spec.js` | 4 | `process-menu-object.js` |
| `session-copilot-spec.js` | 4 | `session-copilot.js` |
| `paste-request-handler-spec.js` | 2 | `paste-request-handler.js` |

### Critical Missing Test Coverage & Verification Gaps
1. **No Automated Code Coverage Metric:** Neither `c8` nor V8 browser coverage is configured, so exact line/branch coverage percentages cannot be reported.
2. **Untested Entry Points & Critical Flows:**
   - `src/main/options.js` (`initAiSettings` UI, `requestOriginPermission`, session-only vs. persistent key messaging) — **0 tests**.
   - `src/main/smart-edge-cases.js` (closed Shadow DOM picker DOM, repeated invocation stacking `BUG-01`, `Save as Custom Pack` button flow, click → `recordSmartInjection` message) — **0 tests**.
   - `src/main/paste.js` (`ClipboardEvent` + `DataTransfer` ordering and `applyTextToElement` fallback) — **0 tests**.
   - `src/main/extension.js` (`onInstalled` + `onStartup` + `onMessage` routing) — **0 tests**.
3. **Missing Negative / Edge-Case Scenarios:**
   - `requestAiText` with `confirmExternalSend: true` and omitted `confirmSend` (`SEC-02`).
   - `saveAiConfig` with `persistApiKey: false` and `sessionStorage: null` (`SEC-03`).
   - `sessionLogToCypress` with `value: ''` (`BUG-04`) and `analyzeCoverageGaps` with adversarial HTML/Markdown field labels (`SEC-05`).
   - `generateDeterministicFieldEdgeCases` verifying `maxlength + 1` survival on `text` + `pattern` fields (`BUG-03`).
   - Concurrent `SessionLog.record()` calls (`BUG-06`).
4. **No Real Extension E2E Suite:** Real MV3 service worker suspension/wake, real cross-origin iframe injection (`Stripe`/`PayPal` style sandbox frames), and real `chrome.permissions.request` browser prompts are not yet covered by Playwright MV3 E2E tests.

---

## I. Architecture & Maintainability Review

### Architectural Strengths
- **Clean Boundary Between Entry Points & Pure Libraries:** Almost all business logic is isolated in testable ES modules under `src/lib/`, with dependency injection for `chrome`, `storage`, `fetch`, `now`, and `random`.
- **Passive, Minimal-Footprint Design:** Zero persistent content scripts; heavy datasets and AI logic stay strictly inside the service worker or Options page, keeping `inject-value.js` at 3.93 KB and `paste.js` at 1.86 KB.
- **Deterministic-First AI Layering:** Every AI workflow (`Smart Edge Cases`, `Draft Bug Report`, `Refine Playwright Test`, `Coverage Gap Coach`) functions 100% offline with zero network traffic when `provider: 'none'`.

### Architectural Weaknesses & Recommendations
1. **Cross-Invocation State in IIFE Content Scripts (`BUG-01`):** Switching page scripts to IIFE cleanly prevents top-level `const`/`let` collisions across `executeScript` calls, but makes module-scoped singleton references (`activeHost` in `smart-edge-cases.js`) ephemeral per injection. Establish an explicit isolated-world state pattern (`globalThis[Symbol.for('bugmagnet.<key>')]`) for any UI overlay that must replace a prior instance.
2. **Service Worker vs. Interactive Confirmation Boundary (`SEC-02`):** Because MV3 service workers have no modal UI API (`window.confirm`), calling remote AI from a context-menu click (`context-menu.js:155`) cannot confirm with the user unless confirmation is either performed in the page's closed Shadow DOM picker BEFORE dispatching the remote AI call, or remote AI calls from Smart Edge Cases require explicit confirmation-free opt-in. Moving the remote-send preview/confirm step into `smart-edge-cases.js` (or failing closed to local deterministic cases with a *"Generate with AI (preview payload)"* button inside the closed Shadow DOM picker!) solves `SEC-02` cleanly and improves UX.
3. **Dual-Browser (Chrome + Firefox) Manifest Strategy (`CFG-01`):** `template/manifest.json` targets Chrome MV3 (`background.service_worker`) only. Adding Firefox MV3 support cleanly (`browser_specific_settings.gecko`, optional build target or dual `background.scripts` fallback, and portless origin patterns) will unlock true Chrome + Firefox store parity.
4. **Storage Concurrency Discipline:** `ContextMenu` correctly adopted `menuOpQueue` for serialized menu operations; `SessionLog` (`BUG-06`) and `handleSaveCustomPackMessage` (`SEC-04`) should adopt the same serialization pattern for `chrome.storage.local` read-modify-write sequences.

---

## J. Dependency & Configuration Review

| ID | Severity | File / Area | Finding | Impact | Recommendation |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **CFG-01** | **High** | [template/manifest.json](file:///d:/New%20folder/bugmagnet/template/manifest.json#L7-L11) | Missing `browser_specific_settings.gecko` (required by AMO for MV3 `storage.sync`/Add-on ID persistence), missing Firefox `background.scripts` compatibility fallback for older Firefox ESR releases, and `optional_host_permissions` omits `http://[::1]/*` despite `isLoopbackUrl()` permitting `::1`/`[::1]`. | Firefox packaging/AMO submission and IPv6 loopback Ollama setups fail or degrade. | Add `browser_specific_settings.gecko` (or emit Chrome/Firefox manifests from `scripts/pack-assets.mjs`), align `isLoopbackUrl` with declared `optional_host_permissions`, and strip ports from requested origin patterns (`BUG-02`). |
| **CFG-02** | **Medium** | Repository root (`.github/` absent) | No CI/CD workflow (`.github/workflows/ci.yml`), no automated Playwright MV3 E2E test suite, and no code coverage or bundle-size regression gate in CI. | Regressions (such as `BUG-01` or `smart-edge-cases.js` +38% bundle growth) are only caught during manual audits. | Add GitHub Actions running `npm run lint`, `npm test`, `npm run pack-extension`, bundle-size assertions (`inject-value.js ≤ 5 KB`), and Playwright MV3 E2E smoke tests. |
| **CFG-03** | **Informational** | Git working tree & [testem.json](file:///d:/New%20folder/bugmagnet/testem.json#L11-L12) | 15 modified files and 2 untracked files (`scripts/build-extension.mjs`, `src/lib/smart-picker-listener.js`) are uncommitted on top of `e2c3209`. `testem.json` defaults `launch_in_ci` to `["Chromium", "Firefox"]` (Linux/Docker launcher names; Windows local runs require `-l "Headless Chrome,Headless Firefox"`). | Uncommitted fixes can be lost or omitted from releases; Windows contributors must pass `-l` override. | Commit and review the pending changes in logical commits; document the Windows `-l` flag clearly in `README.md` alongside the updated Node build commands. |
| — | **Verified OK** | `package.json` / `package-lock.json` / `docker/Dockerfile` / `testem.json` | Live `npm audit --json` reports **0 vulnerabilities** (255 dev packages, 0 runtime deps). `docker/Dockerfile` upgraded to `node:22.24.0-trixie-slim` via Snyk PR `7513a62`. `testem/jasmine2runner.html` eliminates the Testem Mustache deprecation warning. `package.json` and `template/manifest.json` versions match (`4.1.0`). | Clean dependency supply chain and modern test runner baseline. | Maintain automated Dependabot/Snyk PRs and keep `overrides` under periodic review when `testem` updates upstream deps. |

---

## K. Production Readiness Checklist

| Category | Gate | Status | Notes |
| :--- | :--- | :---: | :--- |
| **Security** | No secrets/signing keys in `HEAD` or Git history | **PASS** | `SEC-01` resolved (2026-12-14): `pack.pem`/`pack.crx`/`pack.zip` purged from workspace, local `.git` objects, and `origin` branches (`e2c3209`). |
| **Security** | Remote AI pre-send confirmation enforced everywhere | **FAIL** | Bypassed in Smart Edge Cases SW path (`SEC-02`). |
| **Security** | Ephemeral API key guarantee honored when `persistApiKey: false` | **FAIL** | Silently persists to `storage.local` if `storage.session` missing (`SEC-03`). |
| **Security** | Custom pack & message handlers authenticated and validated | **PARTIAL** | `saveCustomPack` strong; `recordSmartInjection` needs `field` allowlist (`SEC-04`). |
| **Security** | Markdown & CSV exports sanitized against injection | **PARTIAL** | Bug Report & CSV hardened; Coverage Gap Coach & observation need escaping (`SEC-05`). |
| **Security** | Zero vulnerable npm dependencies | **PASS** | `npm audit --json` verified **0 vulnerabilities**; 0 runtime dependencies. |
| **Reliability** | MV3 cold-wake click handling & mode persistence | **PASS** | `hydrate()`, `whenReady`, `menuOpQueue` verified by unit tests. |
| **Reliability** | Smart Edge Cases repeated invocation & listener cleanup | **FAIL** | Listener cleanup passes (`BUG-04` fixed), but IIFE breaks picker deduplication (`BUG-01`). |
| **Reliability** | Cross-browser host permission requests (Chrome + Firefox) | **FAIL** | Port-qualified origin patterns fail Firefox match patterns (`BUG-02`). |
| **Reliability** | Exported Playwright/Cypress tests syntactically & functionally valid | **FAIL** | Cypress crashes on `""` (`BUG-04`); Copilot emits `.toHaveValue()` on `contenteditable` (`BUG-05`). |
| **Performance** | `inject-value.js` ≤ 5 KB minified & no duplicate pack JSON | **PASS** | `inject-value.js` = **3.93 KB** min; `pack/` = **125.1 KB** total. |
| **Testing** | Lint & cross-browser unit test suite passing | **PASS** | ESLint 0 errors; Testem **350/350** passing (Headless Chrome + Headless Firefox). |
| **Deployment** | Clean committed tree, Firefox manifest parity & CI pipeline | **FAIL** | 17 dirty/untracked files uncommitted; Firefox manifest metadata & GitHub Actions missing (`CFG-01`, `CFG-02`). |

---

## L. Prioritized Remediation Roadmap

### P0 – Critical (Must Fix Immediately)
| Priority | ID | Action | Complexity | Affected Modules |
| :---: | :--- | :--- | :---: | :--- |
| ~~**P0**~~ | ~~**SEC-01**~~ ✅ | ~~Scrub `pack.pem`, `pack.crx`, and `pack.zip` from Git history (`git filter-repo` if pushed to remote), delete local untracked `pack.pem` from the repo folder, and rotate signing keys if ever used for store/enterprise builds.~~ *(Completed 2026-12-14: history scrubbed & force-pushed to `origin/master` @ `e2c3209`, stale remote branches pruned, `pack.crx`/`pack.zip` deleted, `pack.pem` moved outside repo, 0 matching Git objects verified.)* | **Low** | Git history (purged), local workspace |

### P1 – High (Must Fix Before Production Release)
| Priority | ID | Action | Complexity | Affected Modules |
| :---: | :--- | :--- | :---: | :--- |
| **P1** | **SEC-02** | Make `requestAiText` fail-closed when `isRemote && active.confirmExternalSend && typeof confirmSend !== 'function'`. In Smart Edge Cases, render deterministic cases immediately and offer an explicit *"Enhance with Remote AI (Preview Payload)"* button inside the closed Shadow DOM picker when remote confirmation is enabled. | **Medium** | `src/lib/ai-provider.js`, `src/lib/smart-field-edge-cases.js`, `src/lib/context-menu.js`, `src/main/smart-edge-cases.js` |
| **P1** | **BUG-01** | Store the active Smart Picker host element on `globalThis[Symbol.for('bugmagnet.smartPickerHost')]` so repeated IIFE invocations cleanly remove any previously open picker before rendering a new one. | **Low** | `src/main/smart-edge-cases.js` |
| **P1** | **BUG-02** + **CFG-01** | Construct portless origin match patterns (`${parsed.protocol}//${parsed.hostname}/*`), check `chrome.runtime.lastError` in `chrome.permissions.request`, align IPv6 loopback handling with `manifest.json`, and add Firefox MV3 `browser_specific_settings.gecko` (+ `background.scripts` compatibility if targeting older ESR). | **Low–Medium** | `src/lib/ai-provider.js`, `src/lib/chrome-browser-interface.js`, `src/main/options.js`, `template/manifest.json`, `scripts/pack-assets.mjs` |
| **P1** | **CQ-01** | Pass injected `chrome` into `storageCall` (no global `chrome.runtime.lastError`), support callback fallback in `resolveTargetTab`, guard `removePermissions`, and remove `console.log(e)`. | **Low** | `src/lib/chrome-browser-interface.js` |

### P2 – Medium (Next Development Cycle / Release Hardening)
| Priority | ID | Action | Complexity | Affected Modules |
| :---: | :--- | :--- | :---: | :--- |
| **P2** | **SEC-03** | Refuse silent `storage.local` fallback when `persistApiKey: false` and `chrome.storage.session` is unavailable; surface a clear user error. | **Low** | `src/lib/ai-provider.js`, `src/main/options.js` |
| **P2** | **SEC-04** | Allowlist and length-cap `message.field` in `handleRecordSmartInjectionMessage`; cap/deduplicate saved packs in `handleSaveCustomPackMessage`. | **Low** | `src/lib/validate-menu-config.js` |
| **P2** | **SEC-05** | Escape `f.field` in `analyzeCoverageGaps` and `observation` in `draftBugReportWithCopilot` (using callback replacer). | **Low** | `src/lib/session-copilot.js`, `src/lib/session-log.js` |
| **P2** | **BUG-03** | Prioritize `maxLength` / `maxLengthPlusOne` / `minLengthMinusOne` / `pattern` cases before slicing to 8 in `generateDeterministicFieldEdgeCases`. | **Low** | `src/lib/smart-field-edge-cases.js` |
| **P2** | **BUG-04** + **BUG-09** | Emit `cy.get(...).clear();` (no `.type("")`) for empty strings in `sessionLogToCypress`, escape `\u2028`/`\u2029` in `commentLine`, and annotate truncated (>1,000-char) or iframe values in test exports. | **Low** | `src/lib/session-log.js` |
| **P2** | **BUG-05** | Generate refined Playwright assertions directly from structured entries (not regex self-parsing), use `toContainText` for `contenteditable` elements, and wire Cypress framework selector in Copilot UI. | **Medium** | `src/lib/session-copilot.js`, `src/lib/init-session-log-widget.js`, `template/options.html` |
| **P2** | **BUG-06** | Serialize `SessionLog.record()` and `setNote()` mutations through an internal Promise queue to eliminate lost updates. | **Low** | `src/lib/session-log.js` |
| **P2** | **BUG-07** | Replace `#main { height: 400px; }` with `min-height: 300px; height: auto;`, guard `this.files[0]` on file cancel, cancel prior `showErrorMsg` timer, and commit UI mutations only after `saveOptions()` succeeds. | **Low** | `template/options.html`, `src/lib/init-config-widget.js` |
| **P2** | **BUG-08** | Upgrade `generateFromRegex` to handle alternation `|`, negated classes `[^...]`, non-capturing groups `(?:...)`, and escaped brackets `\]`. | **Medium** | `src/lib/get-request-value.js` |
| **P2** | **CQ-02** + **CQ-03** + **CQ-04** + **CQ-05** | Lint `scripts/*.mjs`, extract & unit-test `initAiSettings`, surface AI fallback/cancellation reasons, and deduplicate CSS selector escaping helpers. | **Medium** | `eslint.config.mjs`, `package.json`, `src/main/options.js`, `src/lib/*` |
| **P2** | **CFG-02** | Add GitHub Actions CI (`lint`, `test`, `pack-extension`, bundle-size budget check, coverage reporting, and Playwright MV3 E2E tests). | **Medium–High** | `.github/workflows/ci.yml`, `test/` |

### P3 – Low (Long-Term Improvements)
| Priority | ID | Action | Complexity | Affected Modules |
| :---: | :--- | :--- | :---: | :--- |
| **P3** | **SEC-06** + **SEC-07** | Stream-bound remote/AI fetch responses via `response.body.getReader()`, expand `redactForAi` to `#access_token=` / `Basic` auth, and evaluate Chrome `offscreen` clipboard copy. | **Medium** | `src/lib/chrome-browser-interface.js`, `src/lib/ai-provider.js` |
| **P3** | **BUG-10** + **CQ-08** | Clamp Smart Picker coordinates with `Math.max(12, Math.min(...))`, catch rejected promises in `smart-edge-cases.js` & `init-session-log-widget.js`, deduplicate field metadata helpers to shrink `smart-edge-cases.js`, add live `storage.onChanged` Session Log refresh, and debounce Options menu rebuilds. | **Low** | `src/main/smart-edge-cases.js`, `src/lib/init-session-log-widget.js`, `src/lib/context-menu.js` |
| **P3** | **CQ-06** + **CQ-07** | Refresh `README.md` and `CONTRIBUTING.md` to match current scripts/files/tests, align `npm run build` with `pack-assets.mjs`, and modernize `docker/Dockerfile` directives. | **Low** | `README.md`, `CONTRIBUTING.md`, `package.json`, `docker/Dockerfile` |

---

## M. Final Assessment

- **Overall Codebase Health Rating:** **8.1 / 10** *(up from 7.9 / 10 after resolving `SEC-01`)*
- **Roadmap Implementation Accuracy:** **8 of 14 struck-through initiatives Verified Complete (57%)**, **6 of 14 Partially Implemented (43%)**, **0 Incorrectly Implemented**, **0 Not Implemented**. *(Both struck-through Section 6 targets — ≤ 5 KB `inject-value.js` and ≤ 4 required permissions — are Verified Complete.)*

### Summary of Active Findings by Severity

| Severity | Security (`SEC`) | Bugs (`BUG`) | Code Quality (`CQ`) | Config / DevOps (`CFG`) | Total |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Critical** | 0 *(SEC-01 ✅)* | 0 | 0 | 0 | **0** |
| **High** | 1 (`SEC-02`) | 2 (`BUG-01`, `BUG-02`) | 1 (`CQ-01`) | 1 (`CFG-01`) | **5** |
| **Medium** | 3 (`SEC-03`–`05`) | 6 (`BUG-03`–`08`) | 4 (`CQ-02`–`05`) | 1 (`CFG-02`) | **14** |
| **Low** | 2 (`SEC-06`–`07`) | 2 (`BUG-09`–`10`) | 3 (`CQ-06`–`08`) | 0 | **7** |
| **Informational** | 0 | 0 | 0 | 1 (`CFG-03`) | **1** |
| **Total** | **6** | **10** | **8** | **3** | **27** |

### Critical & High Release Blockers
1. ~~**`SEC-01` (Critical Residual):** Historical `pack.pem` blob in commit `9e50959` + untracked local file~~ ✅ *(Resolved 2026-12-14: purged from local & `origin` Git history @ `e2c3209`, stale branches deleted, `pack.pem` moved outside repo, `pack.crx`/`pack.zip` deleted.)*
2. **`SEC-02` (High):** Fail-open bypass of `confirmExternalSend` in Smart Edge Cases sends page metadata to remote AI endpoints without user confirmation.
3. **`BUG-01` (High):** IIFE closure isolation breaks Smart Picker cleanup, stacking duplicate floating Shadow DOM panels on repeated invocations.
4. **`BUG-02` + `CFG-01` (High):** Port-qualified origin match patterns (`http://localhost:11434/*`) break Firefox `permissions.request`; manifest lacks Firefox MV3 `browser_specific_settings.gecko` and IPv6 loopback alignment.
5. **`CQ-01` (High):** `storageCall` inspects global `chrome.runtime.lastError` instead of the injected `chrome` parameter.

### Production Readiness Verdict
**CONDITIONAL NO-GO** — `SEC-01` (the sole Critical blocker) is resolved, and the core extension is clean, fast, dependency-free, and passes 350/350 unit checks across Chrome and Firefox; however, it should **not** be published to the Chrome Web Store or Mozilla Add-ons until the 4 remaining High blocker groups (`SEC-02`, `BUG-01`, `BUG-02`/`CFG-01`, `CQ-01`) are resolved and the 17 uncommitted working-tree files are cleanly committed and re-verified.

### Recommended Next Steps
1. **Commit current verified work** on a clean feature/fix commit (or commit right after fixing P1 blockers) so `scripts/build-extension.mjs` and `src/lib/smart-picker-listener.js` are tracked in Git.
2. **Execute P1 fixes** (`SEC-02` fail-closed confirmation, `BUG-01` `Symbol.for` picker dedup, `BUG-02`/`CFG-01` portless origin patterns + Firefox manifest metadata, `CQ-01` `storageCall` fix) with dedicated unit regressions.
3. **Execute P2 hardening sprint** (`SEC-03`–`05`, `BUG-03`–`08`, `CQ-02`–`05`) and establish a GitHub Actions CI workflow (`CFG-02`) running ESLint (`src test scripts`), multi-browser Testem, bundle-size checks, and Playwright MV3 E2E smoke tests.
