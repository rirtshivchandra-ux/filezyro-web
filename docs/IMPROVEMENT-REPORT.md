# FileZyro – Technical, SEO and UX improvement report

Date: 2 January 2027. Branch `feat/seo-pages-presets-i18n` (web), `fix/preset-wording` (API). Nothing has been deployed.

## 1. Codebase analysis (what was there)

- Angular 21 zoneless app, prerendered to static HTML (`outputMode: static`), deployed as Cloudflare Workers static assets. NestJS API (Sharp, pdf-lib) is separate.
- Shared processing code in `src/shared-lib/processing-core` (tool catalogue, presets, date maths) used by both the UI and Node tests.
- SEO strings were hard-coded in each tool component; the footer linked to `/api/docs`; there were no About, Contact, Privacy or Terms pages.
- API already memory-only for uploads (multer `memoryStorage`), with magic-byte validation, size/pixel/page limits, rate limiting, a concurrency limiter, helmet and pino with request bodies redacted.

## 2. Issues and root causes

| # | Issue | Root cause |
|---|---|---|
| 1 | No About / Contact / Privacy / Terms | Never built |
| 2 | Inconsistent titles, descriptions, canonicals; no breadcrumb or FAQ schema | SEO text duplicated in every component, no central service |
| 3 | `robots.txt` allowed everything, incl. `/api/`; footer linked to API docs | Static file, never reviewed |
| 4 | Privacy wording over-claimed ("never leaves your device", "Verified" badges on exam sizes) | Copy written before the processing mode of each tool was audited; presets had no source |
| 5 | Age calculator: browser date picker (US/ISO order), "31 Jan → 28 Feb" gave 0 m 28 d, no reasons for bad dates | `<input type=date>`; month arithmetic did not clamp to month end |
| 6 | Mobile: hero search results rendered below a tall hero, off-screen | Results list was placed in the page body, not under the input |
| 7 | Eight pages had unlabelled inputs | Placeholders used as labels; labels without `for` |
| 8 | Initial bundle grew with guide text | Guide content imported by a component in `app.html` |
| 9 | API test failed on any machine whose `.env` sets `MAX_CONCURRENT_JOBS` > 1 | Test assumed the default |

## 3. Changes implemented

- **Pages (P0):** `/about`, `/contact`, `/privacy-policy`, `/terms-and-conditions` from one template, prerendered, in the footer and sitemap. The privacy policy lists every tool by processing mode, generated from the catalogue so it cannot drift. Contact shows an honest "not published yet" message until `FILEZYRO_CONTACT_EMAIL` is set. No company details were invented.
- **Technical SEO (P0):** central `SeoService` + `seo.config.ts` (one canonical, robots policy, OG/Twitter, WebSite, Organization, WebApplication (tools), AboutPage, ContactPage, CollectionPage, BreadcrumbList and FAQPage JSON-LD). `robots.txt` now disallows `/api/` and `/version.json`. Sitemap generated from routes, duplicates rejected. `pnpm seo:audit` checks every prerendered page (proven to catch 9 injected faults).
- **Tool content (P1):** richer guides (intro, steps, benefits, limitations, FAQs, related tools, accurate privacy text) for the nine priority pages plus age, JSON→Excel, Excel→JSON.
- **Exam pages (P1):** 17 landing pages (SSC, UPSC, BPSC, BSEB, railway, banking, NEET, JEE, PAN, passport) from one config, plus compress image to 200 KB and a new in-browser **Compress PDF** (auto, 200 KB, 500 KB). Page text is generated from preset data. BPSC, BSEB and railway photo pages state no numbers because official values could not be confirmed.
- **Privacy/security (P0):** wording corrected everywhere; "Verified" badges replaced with "Reference values / not an official rule / last reviewed". API audit found no disk writes, so no temp-file cleanup was needed; added Sharp cache limits (`SHARP_CACHE_MB`, `SHARP_CONCURRENCY`).
- **Mobile/UX (P1):** hero results dropdown under the input; navbar search sized for an on-screen keyboard; share bar (WhatsApp, copy link; shares the page URL only); "Try with a sample image/PDF" generated in the browser; "Try again / Start over" on errors; labelled every control.
- **Age calculator (P1):** DD/MM/YYYY text input with reasoned errors (leap day, month length, future birth date), Indian digit grouping, next birthday with weekday, month-end clamping fixed, property test over >10,000 date pairs.
- **Hindi (P2):** English default, Hindi switcher (header and footer), translated navigation, footer, tool workspace, share bar, status text, file-skipped messages and age validation. `en.ts` defines keys, `hi.ts` must contain all (compile error otherwise); a unit test checks placeholders match. Hindi is a lazy chunk.
- **Performance (P1):** guide text moved to a lazy chunk (prerender still includes it via `PendingTasks`); 84 icon components replaced by one shared-template directive (about 90 kB less JS); first-load code imports the catalogue directly instead of through the barrel that pulled in every calculator; Cloudflare `_headers` (immutable hashed assets, revalidated HTML/config, nosniff, referrer and permissions policy, Content-Security-Policy with the API and analytics hosts filled in at build time). The e2e server applies the same `_headers`, so the whole suite runs under the CSP.
- **Contact:** the owner-supplied email and phone are published on `/contact` (prerendered, `mailto:`/`tel:` links) and in the Organization JSON-LD `contactPoint`.

## 4. Files

New: `core/i18n/*`, `core/services/seo.config.ts`, `core/services/sample-file.service.ts`, `features/site-pages/*`, `features/pdf-tools/compress-pdf.component.ts`, `features/government-tools/landing-guides.ts`, `shared/components/{breadcrumbs,language-switcher,preset-info,share-bar,priority-guides,seo-pages,seo-page-lookup}`, `processing-core/{site-pages,landing-pages,pdf-compress}.ts` (+tests), `scripts/seo-audit.mjs`, `public/_headers`, eight new Playwright specs.
Changed: `seo.service.ts`, `seo-content.component.ts`, `tool-workspace`, `utility-shell`, `navbar`, `footer`, `home`, `age-calculator`, `utility-tools.ts`, `tools-catalog.ts`, `presets.ts`, routes, `generate-seo-files.mjs`, `write-web-runtime-config.mjs`, `web.config`, and the tool components that now call `seo.applyTool()`. API repo: `main.ts`, `app.config.ts`, `presets.ts`, `document.controller.ts`, `.env.example`, `test/api.spec.ts`.

## 5. SEO before / after

| | Before | After |
|---|---|---|
| Sitemap URLs | 46 | 71 |
| Prerendered routes | 46 | 71 (1:1 with sitemap, audited) |
| About / Contact / Privacy / Terms | none | 4 pages, in footer and sitemap |
| robots.txt | allow all | disallows `/api/`, `/version.json`; sitemap line |
| SEO metadata | strings in each component | one service; unique title/description/canonical per page, audited |
| Structured data | basic | + BreadcrumbList on tools and info pages, FAQPage where a guide has FAQs |
| Footer | dead `/api/docs` link | removed |
| Exam search pages | generic presets | 17 dedicated pages + 200 KB image and 3 PDF pages |
| Automated SEO check | none | `pnpm seo:audit` (titles, canonicals, noindex, one h1, OG/Twitter, JSON-LD, sitemap parity, 404 not indexable, broken internal links) |

## 6. Performance

| | Before task | After |
|---|---|---|
| Initial download (Angular budget figure: JS + CSS) | 711.8 kB | 580.4 kB (-18%) |
| Of which guide text | in initial bundle | lazy chunk (+ Hindi dictionary also lazy) |
| Budget | 500 kB warning (already exceeded) | warning raised to 600 kB and error lowered from 1 MB to 700 kB, so it guards against regressions instead of warning on every build |

Lab run on the built site served locally (Chromium, mobile viewport 390x844, CPU throttled 4x, no network throttling): LCP 256–400 ms, CLS 0.000 on `/`, `/image-compressor`, `/age-calculator`, `/ssc-photo-resizer`. Caveat: no "before" run was taken, and localhost does not represent real network latency. Re-measure on the deployed site with PageSpeed Insights.

What is left in the first download: Angular core/router/forms/common (about 300 kB), the 84-icon file (44 kB, not tree-shakable as decorated classes), the tool catalogue (about 40 kB, needed for search), CSS 67 kB. Going lower would mean splitting the icon file or dropping `@angular/forms` from the shell.

## 7. Test results

| Suite | Result |
|---|---|
| Shared library (node:test) | 82 pass, 0 fail |
| Angular unit (vitest) | 18 pass |
| Playwright end to end (build first, API on :3001; served with the real `_headers`, so under the CSP) | 215 pass, 0 fail |
| SEO audit | pass (71 pages, 2,257 internal links) |
| API (jest) | 10 pass (one test was environment-dependent and is fixed) |
| Both builds | web and API build |

Manually checked against the running API: non-image renamed `.jpg` → 400 `INVALID_IMAGE_SIGNATURE`; SVG with script → 400 `UNSAFE_SVG_REJECTED`; 55 MB file → 413 `FILE_TOO_LARGE`; one PDF to merge → 400.

## 8. Remaining issues and manual actions

1. ~~Contact details~~ Done: email and phone supplied by the owner are published (see `SITE_CONTACT` in `processing-core/site-pages.ts`). The +91 country code was confirmed by the owner on 2 Jan 2027.
2. **Legal review:** privacy policy and terms describe how the tools actually behave (checked against the code), but they are not legal advice. Terms now name **India as the governing law, proposed and pending owner confirmation and legal review**. No court is named: confirm the jurisdiction (city/state courts) and add it in `site-page-content.ts` (section `law`) before publishing. Consider a grievance officer contact if your legal review asks for one.
3. **Exam presets:** 12 are now marked *Checked in official notice* (the notice PDF and year are shown); the rest are labelled *Reference values*. See section 11. Still unverified: RRB, Bihar D.El.Ed, UTIITSL PAN, domestic passport KB limit, Voter ID, and the UPSC OTR pixel sizes. Re-check each preset when a new notification is published.
4. **Hindi covers the interface only.** Tool names and descriptions, SEO guides, page titles, engine progress messages and some tool-specific settings labels are English. There are no `/hi/` URLs or hreflang tags, so Hindi is not separately indexable.
5. ~~Initial bundle~~ Reduced to 580 kB; see section 6.
6. **Content-Security-Policy** is in `_headers` and tested, but it keeps `'unsafe-inline'` for scripts (Angular's prerendered event-replay and CSS loader are inline). Check it in a browser on the live domain, and if you add a new third-party script or API host, add it to `public/_headers`. IIS gets no cache or CSP headers (Cloudflare only). No deletion claims are made because uploads are never written to disk.
7. **API in production:** `https://filezyro.com/api/*` is now forwarded by `worker/index.js` to the existing NestJS host, so leave `FILEZYRO_API_BASE_URL` empty (same origin). Set the Worker's `API_ORIGIN` and `PROXY_SHARED_SECRET`, and the same secret in the API's `.env`. Rate limiting is in memory per API instance.
8. **Branches** `feat/json-tree-fullscreen`, `fix/page-numbers-clarity`, `feat/3d-landing-new-logo`, `feat/seo-pages-presets-i18n` are stacked and unmerged; the last contains all earlier work.

## 9. Google Search Console

1. Add `https://filezyro.com` as a Domain property (DNS TXT) or URL-prefix property (the `google47a4cb4afccbd70c.html` file is already in `public/`).
2. After deploying, open Sitemaps and submit `https://filezyro.com/sitemap.xml`. It should report 73 discovered URLs.
3. URL Inspection → test live URL for `/`, `/about`, `/privacy-policy`, `/compress-pdf`, `/ssc-photo-resizer`; confirm "URL is available to Google" and the user-declared canonical equals the Google-selected one. Request indexing for these.
4. Pages → check "Crawled, currently not indexed", "Duplicate" and "Soft 404" after a week; expect none from this change set.
5. Enhancements → confirm Breadcrumbs and FAQ items parse without errors.
6. Confirm `/api/...` and `/version.json` show as "Blocked by robots.txt" and that `/nonexistent` returns a 404.

## 10. Production deployment checklist (do not deploy without approval)

- [ ] Review and merge the stacked branches (web and API) via pull requests.
- [ ] Set build env: the GA4 id (optional; its hosts are added to the CSP only when set). Leave `FILEZYRO_API_BASE_URL` empty so the site uses the same-origin `/api` proxy.
- [ ] Cloudflare Worker settings: `API_ORIGIN` = the existing NestJS host (https, no path); secret `PROXY_SHARED_SECRET` (32+ random characters). API `.env`: the same `PROXY_SHARED_SECRET`. Then `curl https://filezyro.com/api/v1/health` must return 200.
- [ ] `pnpm build` then `pnpm seo:audit` (must pass) and `pnpm test:shared`.
- [ ] Start API (`MAX_CONCURRENT_JOBS`, `CORS_ORIGINS`, `SHARP_CACHE_MB`), run the Playwright suite against it.
- [ ] Deploy with `wrangler deploy` (Worker + `dist/web/browser` assets); confirm `_headers` took effect (`curl -I` a `chunk-*.js`: `immutable`; `/`: has `content-security-policy`, no long cache).
- [ ] Confirm `www` → apex 301 and HTTP → HTTPS.
- [ ] Spot check `/`, a tool, an exam page, `/privacy-policy`, 404, and Hindi switch on a phone.
- [ ] Submit sitemap in Search Console; run PageSpeed Insights on three URLs.
- [ ] Keep the previous build for rollback.

## 11. Round 3: verified presets, AI background removal, Exam Form Ready Pack, /api proxy (2 Jan 2027)

**Exam presets (both repos, `presets.ts`):** every preset now has `verificationStatus` (`verified` or `reference`), plus `notificationTitle`, `examYear`, `liveCapture` and `backgroundRequirement` where the notice gives them. Values were read in the official PDFs on 2 Jan 2027:

| Preset | Official values | Source |
|---|---|---|
| SSC signature | 6.0 × 2.0 cm, JPEG 10–20 KB | SSC CGL 2026 notice, para 9.6 |
| SSC photo | live capture in the form, no photo file (preset kept as *reference*) | CGL 2026, para 9.4 |
| UPSC photo / signature | JPG 20–300 KB, plus a live photo; CSE needs a triple signature | ESE 2027 notice; CSE 2026 notice |
| IBPS photo / signature | 200 × 230 px 20–50 KB, plus a live photo / 140 × 60 px 10–20 KB | CRP CSA-XVI |
| NEET photo / signature | 10–200 KB, white background, plus a live photo / 10–100 KB | NEET (UG) 2026 bulletin |
| JEE photo / signature | 10–200 KB (was 300), white background / 10–100 KB (was 50) | JEE (Main) 2027 bulletin |
| BPSC signature (new) | Hindi and English, JPG ≤ 15 KB, 220 × 100 px; photo is live webcam capture | 72nd CCE advert, p. 10 (p. 11 contradicts; flagged on the page) |
| PAN (Protean) photo / signature | 2.5 × 3.5 cm ≤ 20 KB / 4.5 × 2 cm ≤ 10 KB, 200 DPI | Protean instructions page |

The UI shows *Checked in official notice* or *Reference values*, the notice link, the year, the check date, live-capture and background rules (translated to Hindi). A unit test fails if a `verified` preset links only a home page.

**AI background removal (`/remove-background`):**
- U²-Netp (4.4 MB ONNX) runs in the browser with ONNX Runtime Web (wasm, 1 thread). Both are self-hosted under `/models` and `/ort`. No API, no Python, no extra hosting.
- Backgrounds: transparent, white, blue or a custom colour, with a before/after slider and ZIP download.
- Loading: the model is lazy-loaded, kept in Cache Storage, and the session is reused. Devices below about 2 GB of memory, or without WebAssembly, get a clear message.
- Speed (local): first run about 3–3.7 s including the download, then about 2.2–2.9 s.
- Licence: U-2-Net repository Apache-2.0; rembg conversion MIT. The weights have no separate licence statement (see `public/models/NOTICE.txt`).

**Exam Form Ready Pack (`/exam-form-ready-pack`):**
- 10 exams plus custom sizes. The optional AI white background runs in the browser, then the server resizes and compresses.
- Each output is **measured** (pixel size ±1 px, real format from the file's magic bytes, KB range) and shown pass or fail with the required value.
- Individual and ZIP downloads, Hindi labels, fits a 375 px screen.
- SSC and BPSC show a live-photo note and make only the signature.

**Production API routing:** `worker/index.js` and `wrangler.jsonc`:
- `run_worker_first: ["/api/*"]`; every other path is served from static assets as before.
- Forwards method, path, query and the streamed body. Strips cookies and spoofable forwarding headers. Sends the visitor IP with a shared secret, which the API trusts only when it matches (timing-safe; `client-ip.ts`), so rate limiting stays per visitor.
- JSON errors: 503 if not configured, 502 if unreachable, 504 on timeout after 120 s.
- Tested with unit tests, against the live local API, and under `wrangler dev` (pages, 404, health, upload, CSP).

**Legal pages:**
- Privacy now covers in-browser AI processing, the cached model, the pack's server step, and the exact analytics events and GA cookies (only after consent).
- Terms add AI output to "no warranty" and add the proposed governing law.

**Tests:**

| Suite | Result |
|---|---|
| `test:shared` (includes 6 Worker tests) | 97/97 |
| `ng test` | 18/18 |
| Playwright (desktop and phone, under the production CSP, against the API) | 225/225 |
| API jest | 12/12 |
| `seo:audit` | 73 URLs, 2,323 links, all pass |
| `wrangler deploy --dry-run` | OK |

Initial bundle is 591.5 kB (budget warning at 600 kB).

**Known limitation:** IBPS asks for a 140 × 60 px signature of at least 10 KB. A JPEG that small is usually 2–5 KB, so the pack reports the minimum-KB check as failed rather than hiding it. The notice calls the pixel size "preferred", so a slightly larger custom size is the practical fix.
