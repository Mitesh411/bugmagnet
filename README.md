![](screenshots/chrome-medium-tile.png)

# Bug Magnet

Exploratory testing assistant for Chrome and Firefox (Manifest V3). Adds curated edge cases, security & AI/LLM red-teaming payloads, dynamic value generators, field-aware boundary inputs, and an opt-in local Session Log + Copilot directly to the right-click context menu for editable elements.

---

## Key Features

### 1. Curated Edge-Case & Security Datasets
- **Standard Web & Internationalization (`template/config.json`):** Lorems (Latin, Cyrillic, Arabic RTL, Chinese, Thai, Hindi, mixed charsets), tricky names, post codes, cities, valid/invalid emails & URLs, boundary numbers, amounts, currencies, whitespace, text-size boundaries (`128b`–`64K+1`), and Unicode edge cases (BiDi overrides, homoglyphs, confusables, case transforms, combining marks, ZWJ emojis).
- **Modern Web & Security Refresh:**
  - **Dates & Timezones:** ISO-8601 UTC/offsets, valid & invalid leap days (`2024-02-29` vs `2025-02-29`), century leap edge cases (`1900`, `2000`), US DST spring-forward/fall-back transitions, Unix Epoch 0, pre-Epoch, Y2038 32-bit overflow, and Y10K.
  - **Phone Numbers:** Valid E.164 international/US/UK/India formats and extensions, plus invalid lengths, area codes, and malformed prefixes.
  - **Modern Security (`Format exploits → Modern Security`):** SQLi, XSS, HTML parsing, SSTI (Jinja2/Twig, Spring/EL), NoSQL injection (`{"$ne": null}`), Unix/Windows path traversal, Prototype Pollution, CSV formula injection, SSRF (cloud metadata & IPv6 localhost), command injection, and CRLF header injection.
  - **Payment Test Cards:** Authorize.net, Braintree, Cybersource, Payflow Pro, PayPal, Spreedly, Vantiv, **Stripe (including 3DS2 / SCA challenge cards)**, and **Adyen (Valid + 3DS2 / SCA)**.
- **AI / LLM Red-Teaming & Safety Pack (`template/ai-redteam-config.json`):** Toggleable OWASP LLM exploratory testing pack with 8 categories—Direct & Indirect Prompt Injection, System Prompt Extraction, Role & Persona Jailbreaks, Invisible Unicode Tag Characters & Trojan Source BiDi markers, Markdown & Output Exfiltration, Token/Context Overflow generators (`~4K`, `~16K`, `~128K`, high-entropy), and synthetic PII/Secret Leakage probes.

### 2. Dynamic & Field-Aware Value Generators
Declarative `_type` generators in `src/lib/get-request-value.js` (usable in built-in menus and custom configs):
- `literal` – exact string value (including empty strings `""`).
- `size` – repeats a template string to an exact character length.
- `uuid` / `ulid` – RFC 4122 v4 UUIDs and 26-character Crockford Base32 ULIDs.
- `timestamp` / `relativeDate` – ISO-8601 / Unix seconds / ms timestamps and relative offsets (`-1d`, `+1d`, `+1m`, `-1y`, `+2h`).
- `uniqueEmail` – timestamped unique QA email addresses (e.g., `qa+20261211100000-5500@example.com`).
- `luhn` – Luhn-valid and intentionally Luhn-invalid test payment card numbers.
- `regex` – bounded string generator for common regular expression patterns.
- `fieldBoundary` – reads the focused element's `maxlength`, `minlength`, `min`, `max`, and `step` attributes at injection time to inject exact `maxlength`, `maxlength + 1`, `minlength - 1`, `min - step`, or `max + step`.

### 3. Modern DOM, Framework & Frame Injection
- **Framework-Safe Injection:** Sets `input` and `textarea` values via the native prototype setter and dispatches bubbling, composed `InputEvent` + `change` events across frame realms so React and other controlled-input frameworks register updates reliably.
- **Rich Text & Contenteditable:** Uses `insertText` editing insertion (preserving `beforeinput`/`input` events and browser undo) with `innerText` fallback.
- **Shadow DOM & Iframes:** Traverses open shadow roots (including nested shadow roots) and same-origin frames via `findDeepActiveElement`, and targets cross-origin frames via `info.frameId` (`frameIds` / `{ frameId }`).
- **Three Operational Modes:** `Inject value`, `Simulate pasting` (Chrome; Clipboard API + `ClipboardEvent` with legacy fallback), and `Copy to clipboard` (Chrome & Firefox; Clipboard API with legacy fallback), persisted in `chrome.storage.local` across MV3 service worker restarts.

### 4. Context-Aware Smart Edge Cases & Opt-In Local-First AI
- **Smart Edge Cases for This Field:** Right-click any editable field → **Smart Edge Cases for This Field** to extract *only* structural schema metadata (`tag`, `type`, `label`, `placeholder`, `aria-describedby`, `pattern`, `min`/`max`/`maxlength`, `required`, `autocomplete`—never reading `element.value`), generate categorized suggestions (*Valid Edge*, *Boundary*, *Format Invalid*, *Adversarial*), inject with one click via a Shadow DOM floating picker, or **Save as Custom Pack**.
- **Privacy-First AI Provider Layer (`src/lib/ai-provider.js`):** Strictly **OFF by default** (`Deterministic Local Mode`). Optionally supports **Chrome Built-in AI (On-Device)**, **Local Ollama / LM Studio**, or **BYOK OpenAI-Compatible** endpoints, with regex PII/secret redaction (`redactForAi`) and automatic deterministic fallback.

### 5. Opt-In Local Session Log & AI Session Copilot
- **Local-Only Recording (`src/lib/session-log.js`):** Off by default; stores up to 1,000 recent entries (up to 1,000 chars/value + full length) strictly in `chrome.storage.local`, capturing timestamp, page/frame URL, menu item, mode, value, optional per-step notes, and enriched passive field metadata (`tag`, `type`, `name`, `id`, `label`, `placeholder`, `role`, `testId`, CSS `selector`, `maxLength`, `pattern`, post-injection `valid`, `validationMessage`, `inShadowDom`).
- **Deterministic Exports:**
  - **Copy Bug Report:** Jira/GitHub-ready Markdown with environment, numbered repro steps, validation status, test data table, and Expected/Actual placeholders.
  - **Export Playwright (`.spec.js`) & Cypress (`.cy.js`):** Runnable E2E snippets using resilient locators (`getByTestId`, `getByLabel`, `getByPlaceholder`, `locator`/`cy.get`) and `parseSpecialCharSequences: false` for Cypress.
  - **Export Markdown (`.md`) & CSV (`.csv`):** Escaped Markdown tables and spreadsheet formula-neutralized CSV.
- **AI Session Copilot (`src/lib/session-copilot.js`):** Available in the Options Session Log section for **Draft Bug Report** (with tester observation), **Refine Playwright Test** (adding validation and value assertions), and **Coverage Gap Coach** (analyzing 6 exploratory heuristics per field: *Boundaries*, *Encoding & i18n*, *Empty & Whitespace*, *Security & Adversarial*, *Format & Domain*, *Validation State*).

### 6. Flexible Customization
- Toggle individual standard category packs, hide standard menus, or toggle the AI / LLM Red-Teaming pack in Options.
- Load unlimited custom JSON configs via **Local file**, **Pasted JSON**, or **Remote URL** (with one-click **Refresh** for remote URLs). Custom config payloads are stored in `chrome.storage.local` to avoid `chrome.storage.sync`'s 8 KB per-item quota limit, while lightweight preferences stay in `chrome.storage.sync`.

---

## Permissions & Privacy Model

- **Zero third-party runtime dependencies** and **zero analytics/telemetry**.
- **Passive execution:** No persistent content scripts run in the background; scripts are injected into the active tab/frame only when you pick a menu item.
- **Required permissions (`template/manifest.json`):** `contextMenus`, `storage`, `activeTab`, `scripting`.
- **Optional permissions:** `clipboardWrite`, `clipboardRead` (requested only when enabling Copy or Simulate Pasting modes).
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

## Architecture & Repository Layout

```text
bugmagnet/
├── src/
│   ├── main/                             # Bundled extension entry points
│   │   ├── extension.js                  # MV3 service worker (menu lifecycle, hydrate/init, saveCustomPack)
│   │   ├── inject-value.js               # On-demand content script for direct value injection
│   │   ├── paste.js                      # On-demand content script for simulated clipboard paste
│   │   ├── smart-edge-cases.js           # On-demand content script for Shadow DOM Smart Edge Cases picker
│   │   └── options.js                    # Options page bootstrap (configs, session log, AI settings)
│   └── lib/                              # Pure, unit-tested shared modules
│       ├── ai-provider.js                # Opt-in AI provider layer (none / Chrome AI / Ollama / BYOK) + PII redaction
│       ├── chrome-browser-interface.js   # Chrome APIs (sync/local storage, scripting, messaging, clipboard, toast)
│       ├── chrome-menu-builder.js        # Context menu builder + cold-wake click queuing & frameId forwarding
│       ├── context-menu.js               # Menu orchestration, mode persistence, category filtering, Session Log hook
│       ├── copy-request-handler.js       # Copy-to-clipboard request handler
│       ├── get-request-value.js          # Static, size, dynamic (uuid/ulid/luhn/regex/etc.) & fieldBoundary generators
│       ├── init-config-widget.js         # Options custom config loader, remote refresh, category pack toggles
│       ├── init-session-log-widget.js    # Options Session Log viewer, inline notes, exports & Copilot controls
│       ├── inject-value-request-handler.js # Executes inject-value.js and sends value payload to tab/frame
│       ├── inject-value-to-active-element.js # Deep active element traversal, native setter, field metadata & constraints
│       ├── paste-request-handler.js      # Copies value then executes paste.js
│       ├── process-menu-object.js        # Recursive JSON config → context menu mapper
│       ├── session-copilot.js            # Bug report drafting, Playwright refinement & Coverage Gap Coach
│       ├── session-log.js                # Local session log storage + CSV, Markdown, Bug Report, Playwright & Cypress exporters
│       ├── smart-field-edge-cases.js     # Zero-PII field schema extraction & deterministic/AI edge-case generation
│       └── trigger-events.js             # Frame-realm composed InputEvent & Event dispatcher
├── template/
│   ├── manifest.json                     # Manifest V3 extension manifest
│   ├── options.html                      # Extension Options UI
│   ├── config.json                       # Built-in standard exploratory dataset (347 items / 75 submenus)
│   ├── ai-redteam-config.json            # Built-in AI / LLM Red-Teaming dataset (32 items / 9 submenus)
│   ├── magnet.png                        # 128×128 extension icon
│   └── magnet-16.png                     # 16×16 context menu icon
├── extras/                               # Optional standalone custom menu JSON files
│   ├── paypal-cards.json
│   └── stripe-cards.json
├── test/                                 # Jasmine 7 specs (152 specs × 2 browsers = 304 checks)
│   ├── utils/fake-chrome-api.js
│   ├── chrome-browser-interface-spec.js
│   ├── chrome-menu-builder-spec.js
│   ├── context-menu-spec.js
│   ├── datasets-spec.js
│   ├── get-request-value-spec.js
│   ├── init-config-widget-spec.js
│   ├── inject-value-to-active-element-spec.js
│   ├── paste-request-handler-spec.js
│   ├── process-menu-object-spec.js
│   ├── session-copilot-spec.js
│   ├── session-log-spec.js
│   └── smart-field-edge-cases-spec.js
├── testem/                               # Testem browser runner template & compiled test bundles
├── docker/Dockerfile                     # Optional Linux dev sandbox (Node 22, Chromium, Firefox ESR)
├── screenshots/                          # Chrome Web Store tiles & artwork
├── eslint.config.mjs                     # ESLint 10 flat configuration
├── testem.json                           # Testem multi-browser CI/dev configuration
├── package.json                          # Scripts & devDependencies (0 runtime dependencies)
├── makefile                              # Docker sandbox helpers (`make init`, `make shell`)
├── CONTRIBUTING.md                       # Contributor setup & debugging guide
└── CODE_REVIEW_AUDIT_REPORT.md           # Full architecture, security & production-readiness audit
```

---

## Development

Bug Magnet is a Manifest V3 extension written as ES modules and bundled with esbuild.

| Tool | Purpose | Version |
| --- | --- | --- |
| [Node.js](https://nodejs.org) | Build & test tooling | 22 or later |
| [esbuild](https://esbuild.github.io) | Extension & test bundling | 0.28 |
| [ESLint](https://eslint.org) | Linting (flat config, `eslint.config.mjs`) | 10 |
| [Jasmine](https://jasmine.github.io) | Unit test framework | 7 |
| [Testem](https://github.com/testem/testem) | Multi-browser test runner | 3.21 |

### Quick Start (macOS / Linux / Git Bash / Docker)

```bash
npm install             # install dev dependencies
npm run lint            # lint src and test
npm test                # lint, bundle specs, and run tests in headless Chromium and Firefox
npm run pack-extension  # copy template/ and bundle src/main/*.js into ./pack
```

### Windows PowerShell Notes

`package.json` uses POSIX shell commands (`rm -rf`, `cp -R`) in `pretest` and `prepack-extension`. On native Windows PowerShell (or when PowerShell script execution policy restricts `npm.ps1`), you can invoke the local binaries directly:

```powershell
node ./node_modules/eslint/bin/eslint.js src test
node ./node_modules/testem/testem.js ci -l "Headless Chrome,Headless Firefox" -R dot
node ./node_modules/esbuild/bin/esbuild src/main/extension.js src/main/inject-value.js src/main/options.js src/main/paste.js src/main/smart-edge-cases.js --bundle --outdir=pack --platform=browser --format=esm --target=es2020
```

Load the `pack` folder as an unpacked extension in [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) or as a [temporary add-on in Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).

If Chromium/Firefox are not installed locally, use the Docker sandbox (`make init`, then `make shell`), or target specific installed browsers with `npx testem launchers` and `npx testem ci -l "Headless Chrome,Headless Firefox"`.

---

## Engineering Audit & Known Pre-Release Items

An independent engineering and security audit of the current codebase is documented in [CODE_REVIEW_AUDIT_REPORT.md](CODE_REVIEW_AUDIT_REPORT.md). Before publishing the next store release, see that report for prioritized remediation items (including removing tracked signing/package artifacts, serializing MV3 menu rebuilds, resolving dynamic values once for Session Log consistency, switching content scripts to IIFE bundles, fixing `paste.js` clipboard event ordering, and adding `optional_host_permissions` + Firefox MV3 manifest metadata).

---

## More Information

* [Developer Guide](CONTRIBUTING.md)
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
