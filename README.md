![](screenshots/chrome-medium-tile.png)

# Bug Magnet

Exploratory testing assistant for Chrome and Firefox (Manifest V3, **v4.1.0**). Adds curated edge cases, OWASP AI/LLM red-teaming payloads, dynamic and field-aware value generators, a context-aware Smart Edge Cases picker, and an opt-in local Session Log + Copilot directly to the right-click context menu for editable elements—with **zero runtime dependencies** and **zero telemetry**.

---

## Key Features

### 1. Curated Edge-Case & Security Datasets
- **Standard Web & Internationalization (`template/config.json` — 347 items / 75 submenus across 17 toggleable categories):**
  - Lorems (Latin, Cyrillic, Arabic RTL, Chinese, Czech, Thai, Hindi, mixed charsets, Unicode symbols), tricky names, post codes, cities, valid/invalid emails & URLs, boundary numbers, amounts, currencies, whitespace, text-size boundaries (`128b`–`64K+1`), and Unicode edge cases (BiDi overrides, homoglyphs, confusables, case transforms, combining marks, ZWJ emojis, variation selectors).
  - **Dates & Timezones:** ISO-8601 UTC/offsets, valid & invalid leap days (`2024-02-29` vs `2025-02-29`), century leap edge cases (`1900`, `2000`), US DST spring-forward/fall-back transitions, Unix Epoch 0, pre-Epoch, Y2038 32-bit overflow, Y10K, and year zero.
  - **Phone Numbers:** Valid E.164 international/US/UK/India formats and extensions, plus invalid lengths, area codes, and malformed prefixes.
  - **Modern Security (`Format exploits → Modern Security`):** SQLi, XSS, HTML parsing, SSTI (Jinja2/Twig, Spring/EL), NoSQL injection (`{"$ne": null}`), Unix/Windows path traversal, Prototype Pollution, CSV formula injection, SSRF (cloud metadata & IPv6 localhost), command injection, and CRLF header injection.
  - **Payment Test Cards:** Authorize.net, Braintree, Cybersource, Payflow Pro, PayPal, Spreedly, Vantiv, **Stripe (including 3DS2 / SCA challenge cards)**, and **Adyen (Valid + 3DS2 / SCA)**.
- **AI / LLM Red-Teaming & Safety Pack (`template/ai-redteam-config.json` — 32 items / 9 submenus, toggleable in Options):**
  - 8 OWASP LLM exploratory categories: Direct & Indirect Prompt Injection, System Prompt Extraction, Role & Persona Jailbreaks, Invisible Unicode Tag Characters (`U+E0001–U+E007F`) & Trojan Source BiDi isolates, Markdown & Output Exfiltration, Token/Context Overflow generators (`~4K`, `~16K`, `~128K`, high-entropy), and synthetic PII & Secret Leakage probes.

### 2. Dynamic & Field-Aware Value Generators
Declarative `_type` generators in `src/lib/get-request-value.js` and `src/lib/resolve-page-value.js` (usable in built-in menus and custom JSON packs):
- `literal` – exact string value (including empty string `""`).
- `size` – O(N) template repetition (`String.prototype.repeat`) to an exact character length.
- `uuid` / `ulid` – RFC 4122 v4 UUIDs (`crypto.randomUUID()` when available) and 26-character Crockford Base32 ULIDs.
- `timestamp` / `relativeDate` – ISO-8601 / Unix seconds / ms timestamps and relative offsets (`-1d`, `+1d`, `+1m`, `-1y`, `+2h`).
- `uniqueEmail` – timestamped unique QA email addresses (e.g., `qa+20261211100000-5500@example.com`).
- `luhn` – Luhn-valid and intentionally Luhn-invalid test payment card numbers.
- `regex` – generates a string that matches the pattern (`src/lib/regex-generator.js`): alternation, capturing, non-capturing and named groups, backreferences, negated classes, escapes and quantifiers. Each value is checked against the real `RegExp`; patterns over 256 characters or that do not compile produce no value.
- `fieldBoundary` – reads the focused element's `maxlength`, `minlength`, `min`, `max`, and `step` attributes at injection time to inject exact `maxlength`, `maxlength + 1`, `minlength - 1`, `min - step`, or `max + step`. In Copy and Paste modes the service worker reads the same attributes (never the field's value) before copying.

Non-DOM dynamic generators resolve once in the service worker so the injected value and the Session Log entry always match verbatim; `fieldBoundary` and `size` resolve page-side via the lightweight `resolve-page-value.js` helper and return `{ field, value }` to the service worker.

### 3. Modern DOM, Framework, Shadow DOM & Cross-Origin Iframe Injection
- **Framework-Safe Injection (`dom-injection.js`, `trigger-events.js`):** Sets `input` and `textarea` values via the native prototype setter and dispatches bubbling, composed `InputEvent` + `change` events across frame realms so React and other controlled-input frameworks register changes reliably.
- **Rich Text & Contenteditable:** Uses `insertText` editing insertion (preserving `beforeinput`/`input` events and undo history) with an `innerText` fallback.
- **Shadow DOM & Cross-Origin Iframes:** Traverses open shadow roots (including nested shadow roots) and same-origin frames via `findDeepActiveElement`, and targets cross-origin iframes (such as Stripe Elements or PayPal frames) via `info.frameId` (`frameIds` / `{ frameId }`).
- **MV3 Cold-Wake Resilience & Operational Modes:** Serializes `hydrate()`, `init()`, and `storage.onChanged` menu rebuilds via `menuOpQueue`, queues early cold-wake clicks via `whenReady`, persists Operational Mode (`Inject value`, `Simulate pasting` on Chrome via Clipboard API + `ClipboardEvent`, and `Copy to clipboard` on Chrome & Firefox) in `chrome.storage.local`, and renders non-intrusive **closed** Shadow DOM toast notifications instead of `alert()`.

### 4. Context-Aware "Smart Edge Cases for This Field" & Privacy-First Opt-In AI
- **Smart Edge Cases for This Field:** Right-click any editable field → **Smart Edge Cases for This Field** to extract *only* structural schema metadata (`tag`, `type`, `label`, `placeholder`, `aria-describedby`, `pattern`, `min`/`max`/`maxlength`, `required`, `autocomplete`—never reading `element.value`), generate categorized suggestions (*Valid Edge*, *Boundary*, *Format Invalid*, *Adversarial*), inject with one click from a **closed** Shadow DOM floating picker (with automatic Session Log recording and one-shot listener cleanup), or **Save as Custom Pack**. Cases from the field's own attributes (pattern, maxlength, maxlength + 1, minlength − 1, required) always appear. Only one picker is open at a time, and it fits inside small iframes. With a remote AI provider and confirmation on, the picker asks in the page before sending; declining shows the local cases and the reason. Logged field data is limited to known keys and lengths, and saving a Smart pack again under the same name replaces it (at most 50 custom menus).
- **Privacy-First AI Provider Layer (`src/lib/ai-provider.js`):** Strictly **OFF by default** (`Deterministic Local Mode`). Optionally supports **Chrome Built-in AI (On-Device)**, **Local Ollama / LM Studio**, or **BYOK OpenAI-Compatible** endpoints (`https://` enforced for non-loopback URLs). API keys default to ephemeral `chrome.storage.session` (with explicit opt-in for local persistence), non-loopback prompts pass through `redactForAi` (scrubbing PEM private keys, API keys, GitHub/Google/AWS tokens, Bearer tokens, JWTs, query secrets, SSNs, card numbers, and emails), and remote requests enforce `AbortController` timeouts and 256 KB response caps (enforced while streaming, so chunked responses are cut off as soon as they pass the cap) with automatic deterministic fallback. Remote calls fail closed: with confirmation on, nothing is sent unless the user is asked and agrees. A session-only API key is refused, not stored permanently, when the browser has no session storage. The settings UI lives in `src/lib/init-ai-settings-widget.js`.

### 5. Opt-In Local Session Log & AI Session Copilot
- **Local-Only Recording (`src/lib/session-log.js`):** Off by default; stores up to 1,000 recent entries (up to 1,000-character preview + full length) strictly in `chrome.storage.local`, capturing timestamp, page/frame URL, menu item, mode, value, inline per-step notes, and passive field metadata (`tag`, `type`, `name`, `id`, `label`, `placeholder`, `role`, `testId`, React 18+ `useId()`-safe CSS `selector`, `maxLength`, `pattern`, post-injection `valid`, `validationMessage`, `inShadowDom`). Options UI paginates entries at 50 per page with on-demand loading.
- **Deterministic Exports:**
  - **Copy Bug Report:** CommonMark-escaped Jira/GitHub-ready Markdown with environment, numbered repro steps, validation state, test data table, and Expected/Actual placeholders.
  - **Export Playwright (`.spec.js`) & Cypress (`.cy.js`):** Runnable E2E snippets using resilient locators (`getByTestId`, `getByLabel`, `getByPlaceholder`, escaped CSS selectors) and `parseSpecialCharSequences: false` for Cypress. Steps inside iframes use `page.frameLocator(...)` (Playwright) or the iframe's `contentDocument` (Cypress); an empty value exports as `clear()`; truncated values get a `TODO` comment. Writes to the log are serialized, so quick injections and note edits never overwrite each other.
  - **Export Markdown (`.md`) & CSV (`.csv`):** Escaped Markdown tables and spreadsheet formula-neutralized CSV.
- **AI Session Copilot (`src/lib/session-copilot.js`):** Available in the Options Session Log section for **Draft Bug Report** (incorporating tester observation), **Refine Test** for Playwright or Cypress (value assertions for form controls, text assertions for contenteditable, validity checks for invalid fields), and **Coverage Gap Coach** (analyzing 6 exploratory heuristics per field: *Boundaries*, *Encoding & i18n*, *Empty & Whitespace*, *Security & Adversarial*, *Format & Domain*, *Validation State*). Page-supplied text is escaped in the Markdown it produces, and when AI is not used the status line says why. The Copilot is available on the Options page only.

### 6. Flexible Customization & Input Hardening
- Toggle individual standard category packs, hide standard menus, or toggle the AI / LLM Red-Teaming pack in Options.
- Load custom JSON configs via **Local file**, **Pasted JSON**, or **HTTPS / localhost Remote URL** (with one-click **Refresh** and origin-scoped host permission requests). Remote configs must be HTTPS (or loopback), finish within 15 s, and stay under 256 KB; the size cap is enforced while the response streams in.
- Custom menu changes (add, refresh, remove) appear in the Options list only after they are saved, so a failed save (for example a storage quota error) leaves the list as it was and shows the error.
- Custom configs are validated by `src/lib/validate-menu-config.js` (blocking `__proto__`/`constructor`/`prototype`, `null` leaves, depth > 6, > 500 items, and > 256 KB payloads; `saveCustomPack` and `recordSmartInjection` verify `sender.id === chrome.runtime.id`). Full custom config payloads are stored in `chrome.storage.local` to avoid `chrome.storage.sync`'s 8 KB per-item quota cliff while lightweight flags stay in `chrome.storage.sync`.

---

## Permissions & Privacy Model

- **Zero third-party runtime dependencies**, **0 `npm audit` vulnerabilities**, and **zero analytics/telemetry**.
- **Passive execution:** No persistent content scripts run in the background; IIFE content scripts are injected on demand only when you pick a menu item.
- **Required permissions (`template/manifest.json` — 4 total):** `contextMenus`, `storage`, `activeTab`, `scripting`.
- **Optional permissions (2):** `clipboardWrite`, `clipboardRead` (requested only when enabling Copy or Simulate Pasting modes).
- **Optional host permissions (4):** `http://localhost/*`, `http://127.0.0.1/*`, `http://[::1]/*`, `https://*/*` (requested dynamically per origin only when loading remote JSON configs or saving a local/BYOK AI endpoint). Requested patterns never include a port (for example `http://localhost:11434/v1` requests `http://localhost/*`), because Firefox rejects port-qualified match patterns.
- **One manifest for Chrome and Firefox:** `background` declares both `service_worker` (Chrome) and `scripts` (Firefox) for the same `extension.js` bundle, and `browser_specific_settings.gecko` sets the Firefox add-on ID (`bugmagnet@bugmagnet.org`), the minimum version (Firefox 128, the first with `optional_host_permissions`) and `data_collection_permissions: none`. Chrome ignores the Firefox-only keys, and an unpacked load may list them as warnings.
- **Local-only storage by default:** Session Log entries, operational mode, custom menu configs, and optional AI settings remain in browser extension storage.

---

## Usage

Install the published release from the [Chrome Web Store](https://chrome.google.com/webstore/detail/efhedldbjahpgjcneebmbolkalbhckfi) or [Mozilla Add-ons](https://addons.mozilla.org/en-US/firefox/addon/bug-magnet/), or build and load locally from source (see [Development](#development)).

1. Right-click inside any editable element (`input`, `textarea`, or `contenteditable`).
2. Open the **Bug Magnet** submenu and pick a payload, dynamic generator, or **Smart Edge Cases for This Field**.
3. Open **Bug Magnet → Customise menus** to configure category packs, custom JSON menus, Session Log exports, Copilot actions, and optional AI settings.

### Custom Config Example with Dynamic Generators

```json
{
  "My QA Pack": {
    "Static edge case": "John O'Grady",
    "Unique signup email": { "_type": "uniqueEmail", "prefix": "checkout", "domain": "example.com" },
    "Future date (+7d)": { "_type": "relativeDate", "offset": "+7d" },
    "Valid test PAN": { "_type": "luhn", "prefix": "424242", "length": 16, "valid": true },
    "Order code regex": { "_type": "regex", "pattern": "^ORD-[0-9]{6}$" },
    "Field maxlength + 1": { "_type": "fieldBoundary", "boundary": "maxLengthPlusOne" }
  }
}
```

---

## Architecture, Bundle Footprint & Repository Layout

### Verified Production Bundle Footprint (`pack/` — 9 files, 125.1 KB total)

| Bundle | Format | Minified Size | Role |
| :--- | :---: | :---: | :--- |
| `inject-value.js` | IIFE | **3.93 KB** | On-demand direct value injection (under ≤ 5 KB budget) |
| `paste.js` | IIFE | **1.86 KB** | On-demand simulated clipboard paste |
| `smart-edge-cases.js` | IIFE | **8.66 KB** | On-demand closed Shadow DOM Smart Edge Cases picker |
| `options.js` | IIFE | **39.87 KB** | Extension Options page (configs, Session Log, Copilot, AI settings) |
| `extension.js` | ESM | **61.60 KB** | MV3 service worker (inlines `config.json` + `ai-redteam-config.json`) |

`scripts/pack-assets.mjs` injects `package.json`'s single-source version (`4.1.0`) into `pack/manifest.json`, stops the build if `background.scripts` and `background.service_worker` name different bundles or the gecko ID is missing, and copies only runtime static assets (`options.html`, `magnet.png`, `magnet-16.png`)—avoiding ~27 KB of duplicate raw JSON files in `pack/`.

### Repository Layout

```text
bugmagnet/
├── scripts/                                  # Cross-platform Node.js build & test scripts
│   ├── build-extension.mjs                   # esbuild production bundler (ESM service worker + minified IIFE page/options scripts)
│   ├── build-tests.mjs                       # esbuild Jasmine spec bundler + testem/compiled/index.js generator
│   └── pack-assets.mjs                       # Copies runtime static assets to pack/, injects package.json version and checks Chrome/Firefox manifest keys
├── src/
│   ├── main/                                 # Bundled extension entry points
│   │   ├── extension.js                      # MV3 service worker (hydrate/init lifecycle, saveCustomPack, recordSmartInjection)
│   │   ├── inject-value.js                   # On-demand content script for direct value injection
│   │   ├── paste.js                          # On-demand content script for simulated clipboard paste
│   │   ├── smart-edge-cases.js               # On-demand content script for closed Shadow DOM Smart Edge Cases picker
│   │   └── options.js                        # Options page bootstrap (configs, Session Log, Copilot, AI settings)
│   └── lib/                                  # Pure, unit-tested shared modules (23 files)
│       ├── ai-provider.js                    # Opt-in AI provider (none / Chrome AI / Ollama / BYOK), HTTPS check, portless origin patterns, session keys & redactForAi
│       ├── bounded-response.js               # Streams fetch responses with a byte cap (remote configs & AI responses)
│       ├── chrome-browser-interface.js       # Chrome APIs via callChromeApi (callback or Promise, injected lastError), split sync/local storage, frameId scripting/messaging, clipboard, closed Shadow DOM toast
│       ├── chrome-menu-builder.js            # Context menu builder + cold-wake whenReady click queuing & frameId forwarding
│       ├── context-menu.js                   # Serialized menu orchestration (menuOpQueue), mode persistence, category filtering & Session Log hook
│       ├── copy-request-handler.js           # Copy-to-clipboard request handler (reads field constraints for fieldBoundary)
│       ├── dom-injection.js                  # Deep active element traversal, native prototype setter & contenteditable insertion
│       ├── field-schema.js                   # Zero-PII page-side field schema extractor & custom pack builder
│       ├── get-request-value.js              # Full dynamic value generator engine (literal/size/uuid/ulid/timestamp/relativeDate/uniqueEmail/luhn/regex/fieldBoundary)
│       ├── init-ai-settings-widget.js        # Options AI settings form: load, validate, request host access, save
│       ├── init-config-widget.js             # Options custom config loader, remote refresh, schema validation & category pack toggles
│       ├── init-session-log-widget.js        # Options Session Log viewer, 50-entry pagination, inline notes, exports & Copilot controls
│       ├── inject-value-request-handler.js   # Executes inject-value.js and sends payload to tab/frame
│       ├── inject-value-to-active-element.js # Active-element injection, React useId()-safe selectors, field metadata & constraints
│       ├── paste-request-handler.js          # Copies value then executes paste.js
│       ├── picker-geometry.js                # Keeps the Smart Edge Cases picker inside the viewport
│       ├── process-menu-object.js            # Prototype-safe, null-safe recursive JSON config → context menu mapper
│       ├── regex-generator.js                # Regex parser and matching-string generator for the regex generator
│       ├── resolve-page-value.js             # Lightweight page-side resolver (literal, O(N) size, fieldBoundary)
│       ├── session-copilot.js                # Bug report drafting, Playwright/Cypress refinement & 6-heuristic Coverage Gap Coach
│       ├── session-log.js                    # Local Session Log storage + CSV, Markdown, CommonMark-safe Bug Report, Playwright & Cypress exporters
│       ├── smart-field-edge-cases.js         # Deterministic & AI field-aware edge-case generator
│       ├── smart-picker-listener.js          # One-shot message listener lifecycle manager with timeout cleanup for smart-edge-cases.js
│       ├── standard-categories.js            # Top-level standard category list (keeps options.js free of config.json payload)
│       ├── trigger-events.js                 # Frame-realm composed InputEvent & Event dispatcher
│       └── validate-menu-config.js           # Menu config schema/DoS validator + authenticated saveCustomPack & recordSmartInjection handlers
├── template/
│   ├── manifest.json                         # Manifest V3 manifest for Chrome and Firefox (v4.1.0, gecko settings, service_worker + scripts background, optional permissions)
│   ├── options.html                          # Extension Options UI
│   ├── config.json                           # Built-in standard exploratory dataset (347 items / 75 submenus / 17 categories)
│   ├── ai-redteam-config.json                # Built-in AI / LLM Red-Teaming dataset (32 items / 9 submenus / 8 categories)
│   ├── magnet.png                            # 128×128 extension icon
│   └── magnet-16.png                         # 16×16 context menu icon
├── extras/                                   # Optional standalone custom menu JSON files
│   ├── paypal-cards.json
│   └── stripe-cards.json
├── test/                                     # Jasmine 7 specs (16 spec files, 248 specs × 2 browsers = 496 checks)
│   ├── utils/fake-chrome-api.js
│   ├── chrome-browser-interface-spec.js
│   ├── chrome-menu-builder-spec.js
│   ├── context-menu-spec.js
│   ├── datasets-spec.js
│   ├── firefox-manifest-spec.js
│   ├── get-request-value-spec.js
│   ├── init-config-widget-spec.js
│   ├── inject-value-to-active-element-spec.js
│   ├── p0-3-storage-remote-spec.js
│   ├── p1-p2-roadmap-fixes-spec.js
│   ├── paste-request-handler-spec.js
│   ├── process-menu-object-spec.js
│   ├── security-hardening-spec.js
│   ├── session-copilot-spec.js
│   ├── session-log-spec.js
│   └── smart-field-edge-cases-spec.js
├── testem/
│   └── jasmine2runner.html                   # Static HTML Testem runner for Jasmine 7 (compiled specs written to gitignored testem/compiled/)
├── docker/Dockerfile                         # Optional Linux dev sandbox (node:22.24.0-trixie-slim, Chromium, Firefox ESR)
├── screenshots/                              # Chrome Web Store tiles & artwork
├── eslint.config.mjs                         # ESLint 10 flat configuration
├── testem.json                               # Testem multi-browser CI/dev configuration
├── package.json                              # Cross-platform scripts & devDependencies (0 runtime dependencies)
├── makefile                                  # Docker sandbox helpers (`make init`, `make shell`)
├── CONTRIBUTING.md                           # Contributor setup & debugging guide
├── ROADMAP.md                                # Roadmap tracks and completion status
├── AGENTS.md                                 # Guide for AI coding agents working in this repo
├── CODE_REVIEW_AUDIT_REPORT.md               # Latest end-to-end architecture, security & production-readiness audit
└── LICENSE
```

---

## Development

Bug Magnet is a Manifest V3 extension written as ES modules and bundled with cross-platform Node.js scripts powered by esbuild.

| Tool | Purpose | Version |
| :--- | :--- | :--- |
| [Node.js](https://nodejs.org) | Build & test tooling | 22 or later |
| [esbuild](https://esbuild.github.io) | Extension & test bundling | 0.28 |
| [ESLint](https://eslint.org) | Linting (flat config, `eslint.config.mjs`) | 10 |
| [Jasmine](https://jasmine.github.io) | Unit test framework | 7 |
| [Testem](https://github.com/testem/testem) | Multi-browser test runner (static HTML runner) | 3.21 |

### Quick Start (macOS / Linux / Windows / Docker)

```bash
npm install             # install dev dependencies
npm run lint            # lint src and test
npm test                # lint, bundle specs via scripts/build-tests.mjs, and run tests in headless Chromium & Firefox
npm run pack-extension  # run scripts/pack-assets.mjs + scripts/build-extension.mjs into ./pack
```

### Windows PowerShell Notes

All build and test bundling scripts (`scripts/pack-assets.mjs`, `scripts/build-extension.mjs`, `scripts/build-tests.mjs`) are pure cross-platform Node.js—no POSIX utilities (`rm`, `cp`) are required. On Windows where PowerShell execution policy restricts `npm.ps1`, or where Testem browser launchers are named `Headless Chrome` / `Headless Firefox` instead of `Chromium` / `Firefox`, invoke the Node entry points directly:

```powershell
node ./node_modules/eslint/bin/eslint.js src test
node ./node_modules/testem/testem.js ci -l "Headless Chrome,Headless Firefox" -R dot
node scripts/pack-assets.mjs
node scripts/build-extension.mjs
```

Load the generated `pack` folder as an unpacked extension in [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) or as a [temporary add-on in Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).

If Chromium/Firefox are not installed locally, use the Docker sandbox (`make init`, then `make shell`), or inspect available local launchers with `npx testem launchers`.

---

## Engineering Audit & Pre-Release Status

An independent end-to-end code review, security audit, and roadmap verification (December 14, 2026) is tracked in [CODE_REVIEW_AUDIT_REPORT.md](CODE_REVIEW_AUDIT_REPORT.md):
- **Verified Baseline:** **8.1 / 10** overall health, **0 Critical blockers** (`SEC-01` Git history scrub completed), **0 `npm audit` advisories**, **0 ESLint errors**, and **350 / 350 passing unit checks** across Headless Chrome and Headless Firefox.
- **Resolved since the audit (P0.3):** injected `chrome.runtime.lastError` handling and callback-safe Chrome API calls (`CQ-01`), portless origin match patterns with `lastError` checks and the declared `http://[::1]/*` loopback permission (`BUG-02`), Options page save-then-render, file-dialog cancel, status timer and layout fixes (`BUG-07`), and streamed response size caps (`SEC-06`, streaming part). See [ROADMAP.md](ROADMAP.md).
- **Resolved since the audit (P0.4, P1.3, P1.5, P2.1, P2.2, P2.4):** regex generator rewrite (`BUG-08`) and Copy/Paste `fieldBoundary`; session log exports and writes (`BUG-04`, `BUG-06`, `BUG-09`, iframe steps); fail-closed remote AI confirmation everywhere (`SEC-02`) and no silent key persistence (`SEC-03`); Smart picker deduplication, case priority, field sanitizing and placement (`BUG-01`, `BUG-03`, `SEC-04`, `BUG-10`); Copilot assertions, escaping and fallback reasons (`BUG-05`, `SEC-05`, `CQ-04`); AI settings widget tested (`CQ-03`). Firefox manifest parity (`CFG-01`): `browser_specific_settings.gecko` and a `background.scripts` fallback. The suite now runs **496 / 496** checks across Headless Chrome and Headless Firefox.
- **Remaining High Pre-Release Items:** none from the audit. Before the first AMO submission, confirm the gecko add-on ID matches any existing Bug Magnet listing, and run `web-ext lint` on `pack/`.

---

## More Information

* [Developer Guide](CONTRIBUTING.md)
* [Roadmap](ROADMAP.md)
* [Agent Guide](AGENTS.md)
* [Code Review & Security Audit Report](CODE_REVIEW_AUDIT_REPORT.md)
* [What's new in v3?](https://bugmagnet.org/v3.html)
* [How to install and use BugMagnet?](https://bugmagnet.org/using.html)
* [How to contribute or support development?](https://bugmagnet.org/contributing.html)
* [How to customise menus?](https://bugmagnet.org/customising.html)
* [Resources about edge cases in BugMagnet menus](https://bugmagnet.org/resources.html)

## Authors

* [Gojko Adzic](https://gojko.net)
* [@bbbco](http://twitter.com/bbbco) (old Firefox Addon)

----

## Icon Credit

Magnet icon from [Woothemes Ultimate Icon Set by Nishan Sothilingam](http://iconfindr.com/1vSsaKB)
