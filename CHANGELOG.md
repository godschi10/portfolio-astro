# Changelog

## 0.14.35 — 2026-12-02

Closes the architecture & islands audit (`work/reports/2026-12-02-architecture-islands-audit.md`), with one finding deliberately **not** shipped and the reason recorded below. The audit's headline was that the client-JS architecture is already right: **zero `client:*` directives, zero framework dependencies, zero external JS bundles, 28,618 bytes of inline script across all 11 pages.** The findings were about duplication, not performance.

- **N1 — the base derivation is one module.** `src/lib/site.ts` exports `base`, `site`, `withBase()` and `absoluteUrl()`. It replaced the same `import.meta.env.BASE_URL.replace(...)` expression copied in 13 places across 10 files, and the three build-time endpoints that each re-invented trailing-slash normalisation. A base or origin change is now one edit. Output is byte-identical.
- **N3 — the route list has one source.** `src/lib/routes.ts` holds the 10 indexable paths; `sitemap.xml.ts` consumes it. The list no longer lives in three places.
- **N4 — the homepage portrait hint is honest.** It said `sizes="200px"` on an image styled `clamp(120px,20vw,200px)`. At 390px the image renders ~78px but the browser was told to fill a 200px slot, so mobile selected the 640w WebP — roughly four times the pixels it needed, on the mobile case this site is meant to win. Now `sizes="(max-width: 1000px) 20vw, 200px"`.
- **N5 — one `<Portrait />`, not two drifting copies.** The same `<picture>` was hand-maintained in `about.astro` and `index.astro`, and had already diverged in `sizes`, `fetchpriority`, `loading` and class. It is now `src/components/Portrait.astro`, taking those as props. `/about/` keeps high priority (hero, above the fold); the homepage stays lazy (small, below the fold) — the two pages express their real difference instead of inheriting a wrong default.
- **N6 — module scripts are declared, not implied.** Every inline script was emitted as `type="module"` by build default while the source said plain `<script>`. All five are now explicit. This changed the RSS island's bytes, so its CSP hash was recomputed — and the gate caught the stale hash before the build shipped, exactly as designed.
- **N7 — page tokens moved to one stylesheet.** `src/styles/tokens-page.css` holds the `:root{}` block from the homepage (15 declarations) and the `.svc-page{}` block from services (14), replacing two unreadable single-line blocks inline in page files. Services' `--radius-sm` redeclaration was dropped — it duplicated Layout's global at an identical 4px. Verified: index tokens 19/19 identical, services loses only that one redundant token.
- **N8 — TypeScript is configurable.** `tsconfig.json` extends `astro/tsconfigs/strict`, so the three existing `interface Props` annotations become checkable. **`astro check` is not installed in this project** and attempting it started a package install on a 1-CPU box; that was stopped. The config is in place; the checker is a deliberate, separate decision.
- **N9 — the trailing-slash contract is stated.** `trailingSlash: "always"` and `build.format: 'directory'` in `astro.config.mjs`, matching the links the site already emits. Verified byte-identical output.
- **N2 — `Layout.astro` is NOT split, and here is why.** The finding stands: 241 lines owning six jobs is real debt. It was attempted four ways (head-only, head+chrome, each pair of components) and **every arrangement that extracted two or more components reordered the emitted CSS**: Astro then places each page's `<style>` *before* the layout's global stylesheet instead of after. On `/about/`, `/privacy/` and `/terms/` the page rules moved from position ~12,500 to position 0 in the merged block. No shared selector declares a conflicting value in a competing context (the only overlaps are `@media` blocks, which merge rather than override, and `.cursor`, whose layout rule is inside `@media(forced-colors:active)`), so the flip *appears* inert — but proving that needs a browser, and there is none on this box. Shipping a cascade rewrite I cannot visually verify would be the exact failure this project's rules forbid, so the refactor was reverted and the reasoning recorded instead of guessed. `Layout.astro` is unchanged.
- **Gate 62 → 63**, with one new check covering N4, N5, N6, N7 and N9. Every assertion was proven to fail on planted bad input: a flat `sizes="200px"`, an eager homepage portrait, a broken priority default, an emptied token sheet, a bare `<script>`, and removed trailing-slash config — six plants, all red, all restored.

## 0.14.34 — 2026-12-02

Closes every finding from the portability audit (`work/reports/2026-12-02-portability-audit.md`). The audit's headline was that **the build ported beautifully and the deployment did not**: changing `site`+`base` rewrote all 11 routes, every canonical and every OG/JSON-LD URL, but three hand-maintained files in `public/` kept the old origin — and the gate read none of them.

- **CRITICAL — the sitemap, robots and manifest are generated, and gated.** They were static `public/` copies carrying the staging origin and `/portfolio-astro` base in 12 places. `public/` is copied verbatim, so a base/site change moved every built canonical and left these three pointing at the old deployment. Three plants proved the old gate blind: a garbage sitemap, a wrong `start_url`, and `Allow: /` each left it at **58/58, exit 0**. Now `src/pages/{sitemap.xml,robots.txt,manifest.json}.ts` generate them from `site` + `base`. **The sitemap and robots output is byte-identical** to what shipped before; the manifest differs by exactly one added key, `"scope"`. Every new assertion was planted with bad input and failed as required — stale origin, missing `scope`, `Allow: /`, and a reintroduced `public/sitemap.xml`.
- **CRITICAL — the build is hermetic.** The homepage fetched the AndroidScroll RSS at build time, so offline and live builds produced different `index.html` hashes, and a feed outage silently substituted a "last-verified" trio dated September 2026. The fetch and its four helpers are gone; the homepage renders a committed three-card snapshot (observed 2026-12-02), and the client island still upgrades them from the live feed at runtime. **Proven:** identical `index.html` sha256 across consecutive builds and with all HTTPS egress blocked. The false "REPOINT HERE IN ONE LINE" comment is replaced with the truth — repointing AndroidScroll also touches the CSP, the nav links and the gate.
- **The gate derives `base` from `astro.config.mjs` instead of hardcoding it.** A legitimate base change used to fail at check 3 with 56 checks never run. It now runs to completion and fails only on a genuinely stale sitemap.
- **Node requirement declared.** `astro@7.4.13` requires `node >=22.23.4` (read from the installed package). `package.json` now declares `engines` and `.nvmrc` pins `26`.
- **The publish path is documented.** README gains a Deploy section: `npm run build` → commit `dist/` onto `pages-dist` → Pages serves that branch. `main` alone does not deploy, and there is no CI. It was tribal knowledge before.
- **Launch posture is one named switch — and a half-cutover now fails the gate.** `Layout.astro` carries `const STAGING = true;` driving the robots and deployment metas; the gate asserts that switch, the per-page metas, `robots.txt`'s `Disallow`, and the CSP `form-action` together. *Proven:* flipping `STAGING` to `false` while `robots.txt` still disallows fails the gate — the partial flip cannot ship.
- **Portability of the gate itself.** `resource stays inside dist` used a `${dist}/` string prefix, which fails every asset on Windows (`C:\repo\dist\x`). It now uses `path.relative`.
- **Housekeeping.** Unused `--font-body:"NairaSign"` declaration removed; 13 `/home/ubuntu/…` paths in docs replaced with repo-relative ones; the two root-report `.gitignore` rules (which hid evidence rather than protecting anything) dropped. `verify.py` and `MULTIPAGE-LEG2-BUILD.log` keep their original paths behind a header saying plainly that they are historical evidence, not a build step — rewriting a captured log would falsify it.
- **Gate 58 → 62**, and all four new checks were proven to fail on planted bad input before their pass was trusted. The hermetic check now compares the built cards against an **independent expected list**, so a coordinated title+link swap cannot pass it — the limitation `@builder` flagged in its own work.
- **Not changed, deliberately:** the `docs/` PNGs (27 files, ~6.4 MB of historical QA screenshots in a public repo) are still there; pruning them is a separate decision, and no finding depended on it.

## 0.14.33 — 2026-12-01

Closes every finding from the AI-fingerprint audit (`work/reports/2026-12-01-ai-fingerprint-audit.md`). The audit scored the code **3/10** as machine-written — the comment surface and prose voice came back human — and the real damage was not AI prose but **claims a green gate could not see**. Nine of these had shipped while this gate reported 51/51.

- **CRITICAL — an unverifiable PageSpeed score removed.** `about.astro` shipped *"100 on PageSpeed Insights mobile"* as an accomplished fact. The project already treats PSI figures as unverifiable (`docs/CASE-STUDY-BRIEFS.md:59`: "nothing quotable observed … do not ship"), and `services.astro` states the same number honestly as a *target*. The gate banned only the literal `/100\s*PSI/`, so the paraphrase walked past it. Now: *"Speed measured on a real phone, not assumed."* No number claimed.
- **Availability no longer contradicts itself.** `about.astro` shipped an emerald **"Available for projects"** badge while `contact.astro` shipped **"Availability has not been confirmed."** Two pages of one build, opposite states. About now says "Email for availability", matching contact's honest line.
- **The privacy TOC stopped advertising a product the page says does not exist.** Section 01 was labelled **"Analytics — Matomo"** directly above a body that opens *"This build of the site runs no analytics of any kind."* The v0.14.30 audit fixed the body and the gate pinned the body; **no check read TOC labels**, so the contradiction survived two audits. TOC now reads "Analytics".
- **An internal note in a public meta description replaced.** `/services/` shipped *"…honest accordion details. Prices from the live theme."* as its `description`, `og:description` and `twitter:description` — implementation notes-to-self in the copy a search engine and a social card show. Now describes the actual service and pricing.
- **The shared case-study CTA no longer promises results on a page that has none.** "Want results like this?" sat directly above `/work/finance/`'s *"Early days — no results to report yet."* Now "Want to build yours?", which is true on all three studies.
- **The contact preview stops explaining its own future spec.** *"Required fields are marked "required" for the planned form"* was both gate boilerplate and false — three fields are marked with an asterisk, only one said "(required)". Now: "Preview only — this form cannot be sent. Use the email address on the left." All four required fields use the same asterisk; the optional one gets a matching `(optional)` marker.
- **Typography and casing unified.** Footer CTA "Start A Project" → "Start a project" (matching `/services/`, same destination). Straight and curly apostrophes mixed in headings while body copy was consistently curly; the five prose headings now use `&rsquo;`.
- **The homepage meta description no longer ships a broken entity.** The description was a JS string containing `&rsquo;`, which Astro escaped to `&amp;rsquo;` — so readers, search engines and social cards saw the literal text "I&rsquo;m Gwill." Now uses the character itself.
- **One study can no longer show two different URLs.** The homepage hardcoded `gwillchijioke.com/work/<slug>` while `/work/` derived the host from `liveUrl`, so AndroidScroll read as `androidscroll.com` on one page and `gwillchijioke.com/work/androidscroll` on the other. `frameUrl()` now lives in `work.ts` and both pages call it.
- **Two unreachable try/catch blocks replaced with the guard that was missing.** `new Date(x).toLocaleDateString()` does not throw — it *returns the string* "Invalid Date", which would print on a live card from a feed item with a good title and link but a malformed `<pubDate>`. Both the build parser and the island now test the parsed date. *(Note: simply deleting the try/catch, as the audit's naming lens proposed, would have removed the guard and kept the bug.)*
- **Structural: three index-sliced page files → one dynamic route.** `work/{portfolio,androidscroll,finance}.astro` were the same 13 lines differing only by `studies[0|1|2]` — a shape that silently renders the wrong study if the array is reordered. Now one `src/pages/work/[slug].astro` with `getStaticPaths()`. **All three built pages are byte-identical** to before the refactor.
- **Structural: the legal stylesheet is one file.** 39 lines were pasted byte-for-byte into both `privacy.astro` and `terms.astro` (privacy added three `li` rules). Now `src/styles/legal.css`, imported by both; privacy keeps only its three local rules.
- **Token hygiene.** Removed a self-referential `--purple:var(--purple)` no-op from both legal pages; stopped `services.astro` shadowing the site-wide `--green` (its darker text green is now `--green-text`); dropped nine declared-but-unused custom properties; normalised the `--font-mono` alias in `/work/`.
- **Documentation corrected, including a false claim of my own.** This changelog previously said three deleted files were "referenced by nothing" — `QA-BUILD.log` was still cited at `docs/MULTIPAGE-LEG1-REPORT.md:30`. The mockup README claimed WOFF2 binaries "remain in `fonts/`" after that directory was emptied. `DESIGN-LANGUAGE.md` described a design system the repo never shipped (Inter, `#FDFBF7`, dark mode) and now carries a SUPERSEDED banner; `SEO-AUDIT.md`'s "missing" verdicts are marked RESOLVED; a lone Russian word ("визуально") is gone from `CASE-STUDY-BRIEFS.md` — the only Cyrillic in the repo.
- **Gate 51 → 58, and every new assertion proven to FAIL on the old text.** Seven checks added: claims the site cannot back, copy typography, one frame URL per study, no unreachable date guards, one legal stylesheet, no per-page token shadowing a global, and one route per case study. Each was verified by planting the original bad text back, rebuilding, and watching the gate go red — nine plant-and-revert probes, all failing as required.

## 0.14.32 — 2026-12-01
## 0.14.32 — 2026-12-01

Closes every finding left open by the cleanup audit. Two of them were **false claims about someone else's live site**, and one was a claim the project's own brief explicitly forbids.

- **"wrote 200 posts" was forbidden by the brief and is gone.** `about.astro` described AndroidScroll as "wrote 200 posts". `docs/CASE-STUDY-BRIEFS.md:14` states outright: *"theme fallback copy claiming '200-post blog…' for AndroidScroll is contradicted by the live site (16 guides; 200 is the stated Dec-2026 goal) — do NOT use it."* It had shipped anyway. Reworded to "wrote it guide by guide", which is true without asserting a count.
- **The AndroidScroll stats grid was frozen and already stale.** The case study shipped 16 guides / 54 comments / 37.7k words, frozen from the 2026-09-18 brief. Measured against the live publication on 2026-12-01: **127 long guides, 56 comments, 236.1k words** (its own homepage ledger). Rather than bake today's numbers in — which would rot the same way — the three counters are removed and only the one durable fact remains: *Publishing since 2019*. The prose no longer cites counts either.
- **The results grid no longer leaves a hole.** With one card in a fixed 3-column grid it left **791px of empty tracks** at desktop. Now `repeat(auto-fit, minmax(min(100%,240px),1fr))`: one card fills the row, the 4-card case study still shows 4 columns at 1280 and stacks at 390. Measured across six route/viewport pairs.
- **`--text-mid` token drift normalised.** `about.astro` used `#3a3835` where every other page uses `#3a3a3a`. A 2-byte difference, imperceptible, but it would propagate wrong through any future token extraction.
- **`docs/check-astro-integration.py` deleted.** It failed 5 of 6 tests: it asserted against `index.astro` alone after the chrome moved to `Layout.astro`, and its remaining assertions described markup (`data-scope`, `review-note`, `#work` anchors) that was deliberately removed. Repointing it would have meant rewriting its assertions to match the present, which destroys its value as a leg-1 record. A documented check that cannot pass is a trap. Both references to it now record the deletion.
- **Provable duplicates and dead files removed** (~950 KB): three screenshots byte-identical to their `qa-sweep` counterparts, and four font files under `docs/mockups/header-hero/fonts/` that were byte-identical to `public/fonts/` and referenced by nothing — the mockup embeds its own base64 faces and opens standalone regardless (verified: 3 embedded fonts, 0 external font refs). Also `QA-BUILD.log`, `QA-RESUME.md`, `REPAIR-REPORT.md`, all provably stale (wrong version, wrong machine, classes that no longer exist). *Correction, 2026-12-01:* this entry first said "referenced by nothing", which was false — `QA-BUILD.log` was still cited by `docs/MULTIPAGE-LEG1-REPORT.md:30` (now annotated as a deleted log). `QA-RESUME.md` and `REPAIR-REPORT.md` are cited by nothing.
- **New gate check: no frozen third-party metrics.** Asserts that none of these figures can return — as prose *or* as a stat card (where the digits and label are separate elements, so plain-text matching alone would miss it). Proven to fail on all four: "200 posts", "16 guides", "54 comments", and a re-added "Published guides" card.
- **README corrected** to v0.14.32 / 50/50 → 51/51 and the real gate command.
- Gate **50 → 51**.

## 0.14.31 — 2026-12-01

Cleanup pass, from a six-section cleanup audit (`work/reports/2026-12-01-cleanup-audit.md`). Mostly **copy that had stopped being true**; the source itself was already clean (zero `console.log`/`TODO`/unused imports/commented-out code, one dependency, no dev dependencies).

- **SHOULD-FIX — the footer lied on all 11 pages.** `Layout.astro:162` read "Case studies still pending." while `/work/` marks **two case studies live** and one "Coming soon" — the site contradicted its own archive, and had since ~v0.14.5. Now "Custom WordPress, built for speed and search." A new gate check pins the copy and cross-checks it against the archive's live status, so the two cannot drift apart again.
- **SHOULD-FIX — the privacy meta description kept the retracted claims.** The v0.14.30 fix corrected the policy *body* but left `<meta name="description">` and `og:description` shipping "Matomo cookieless analytics, 12-month retention…" — the same false claim, in the copy a search engine and a social card show. Now describes the real build. That miss was mine.
- **SHOULD-FIX — a 13-variable `.case-page` block was pasted into three files.** `work/{portfolio,androidscroll,finance}.astro` each carried a byte-identical declaration block. Moved to `CaseStudy.astro`, the component all three render; removing the duplicates changes no built CSS. Verified in Chromium: all three pages still resolve `--bg:#f7f6f3` and `--radius-lg:12px`.
- **NICE — three dead CSS classes removed.** `.btn--primary` (index), `.menu-close` (Layout), `.closing-cta` (interior.css): no markup, no JS, no runtime reference. `--primary` shared a declaration line with the **used** `.btn--secondary` and `.menu-close` shared a selector with the **used** `.menu-toggle`, so both were removed by splitting the line and keeping the live half. Browser-checked after: menu toggle still 48px, every button background unchanged.
- **NICE — `privacy.astro` header comment corrected.** It still claimed "copy verbatim" and a 2026-09-05 last-modified date, both invalidated by v0.14.30. `terms.astro` carries the same comment and is **still accurate** (that page was not edited) — deliberately left alone.
- **Recorded, not removed:** three unused custom properties (`--font-body`, `--space-8`, `--t-slow`); `docs/` at 7.9 MB incl. three byte-identical screenshot pairs and four unreferenced duplicate font files under `docs/mockups/header-hero/fonts/`; `QA-RESUME.md` / `REPAIR-REPORT.md` / `QA-BUILD.log`, provably stale and unreferenced. These are evidence trails — deletion is the King's call, and the report says what each one proves before recommending a delete.
- Gate **49 → 50**.

## 0.14.30 — 2026-12-01

Security hardening, from a nine-section adversarial audit (`work/reports/2026-12-01-portfolio-mega-security-audit.md`) re-run with two independent read-only auditors (`2026-12-01-security-reaudit-qa-inspector.md`, `-researcher.md`). No visual change: every visible surface is byte-identical apart from the privacy copy and the experience figure below.

- **MEDIUM — the RSS `<link>` is now allowlisted.** `index.astro` wrote a feed item's `<link>` straight into an anchor `href` with no scheme or host check, in **both** the build-time parser and the runtime island. A poisoned feed could therefore render a card in the site's own styling pointing anywhere: proven by serving `<link>https://evil-phish.example/prize</link>` and getting a normal-looking post card. `javascript:` was also accepted — inert only because the anchors carry `target="_blank" rel="noopener"`, which is an attribute, not a security boundary. A named `safeFeedLink()` guard now requires `https:` **and** a host of `androidscroll.com` or a subdomain, applied in the build parser and again in the island **after** `decode()` (an entity-encoded `&#x6a;avascript:` only becomes `javascript:` once decoded — validating before decode would have left a bypass). Proven end to end against a hostile feed: foreign host, `javascript:`, lookalike `androidscroll.com.evil.example`, and plain `http:` are all dropped, while three legitimate cards still render. The live feed is unaffected.
- **LOW — a strict CSP now ships, and the gate fails on hash drift.** GitHub Pages cannot send response headers, so the policy is a `<meta http-equiv="Content-Security-Policy">`: `default-src 'none'`, `script-src 'self'` plus five explicit inline-script hashes (no `'unsafe-inline'`, no `'unsafe-eval'`), `style-src 'self' 'unsafe-inline'` (Astro inlines a style block per page), `img-src 'self' data:`, `font-src 'self'`, `connect-src 'self' https://androidscroll.com`, and `base-uri`/`form-action`/`object-src`/`frame-src` all `'none'`. Verified in Chromium across seven route/viewport combinations: zero violations, zero page errors, styles applied, mobile menu opens and traps focus, desktop accordions auto-open. **Hash drift is the hazard** — editing any inline script changes its hash and would silently kill that script — so a new gate check recomputes every hash from the built pages and fails the build on any stale or unlisted entry. Proven to fail three ways (stale hash, `'unsafe-inline'` re-added, CSP removed).
- **MEDIUM — the Privacy Policy now describes the site that actually ships.** It claimed self-hosted Matomo analytics with 12-month retention, a "server in the EU", and Cloudflare. None was true of this build: there is no analytics code in any emitted file, and the site is served by GitHub Pages (Fastly) — `server: GitHub.com`, zero `cf-*` headers, against a control site that does return `server: cloudflare`. The copy is now truthful-staging: no analytics, nothing stored, nothing to retain, GitHub Pages named as the host, no cookies. No new legal claim is invented; production analytics remain described as planned, not present. The gate now pins the true statements **and** asserts the retracted ones are absent, so the old text cannot quietly return. `Last updated` moves to 2026-12-01.
- **LOW — the personal Gmail is gone from the repo text and from future commits.** `CHANGELOG.md` named the King's Gravatar by address in a **public** repo, and the same address was on the author line of 112 commits. The literal address is removed here; the repo-local `git config user.email` is now the GitHub noreply address. **The 112 historical commits still carry it** — scrubbing those needs a history rewrite and force-push to a public repo with a live deployment, which is the King's call, not this entry's.
- **NICE — `allowScripts` no longer names packages that do not exist.** It pinned `esbuild@0.27.7`, `esbuild@0.25.12` and `sharp@0.34.5`. esbuild is not in the tree at all (Vite 8 bundles with rolldown; esbuild is only an optional peer), and installed sharp is 0.35.6. The field is now `{}`. Worth recording the correction: this was **fail-closed, not fail-open** — npm honours the field, and an empty allowlist permits zero install scripts, which is exactly right here because nothing installed declares an install hook on this platform. A stale allowlist was a trap for the next legitimate dependency, not a hole.
- **NICE — documentation truth.** `README.md` claimed v0.5.0, six routes, 25/25 checks and Astro 5, and pointed a reader at `docs/check-astro-integration.py` — which fails 5 of 6 tests today because it reads only `index.astro` while the tokens it asserts on moved into `Layout.astro`. The README now states the real version, page count, gate command and security posture, and labels that script historical rather than a gate. `.gitignore` gains the secret shapes a future backend would introduce (`.dev.vars`, `.wrangler/`, `*.pem`, `*.key`, `id_*`, …) — nothing exists today; this closes the path before the first `git add -A`.
- **INFO — dead code removed.** The `route-notice` dialog was unreachable: the nav script bound click handlers to `[data-scope]` elements, and no element in `src/` carries that attribute. Dialog markup, its CSS and its JS (plus the notice branch inside the focus trap) are gone. The mobile menu was re-verified in Chromium afterwards: it opens, traps Tab, closes on Escape, overlay click and link click, and never leaves header/main/footer inert.
- **NICE — the header now states the referrer policy explicitly** (`strict-origin-when-cross-origin`), matching the browser default rather than changing behaviour. Recorded as documentation, not a fix.
- **Gate 47 → 49.** Two checks added (`CSP ships, covers every inline script…`, `feed links are allowlisted…`), both proven to fail on known-bad input before being trusted. 49/49.

## 0.14.29 — 2026-12-01

- Release-record repair for 0.14.27/0.14.28, found by a four-lens adversarial verification of both releases (`work/reports/2026-12-01-portfolio-v0.14.27-v0.14.28-verification.md`). No visible change: the two releases' served bytes were correct and are unchanged by this entry except the sitemap, which is a metadata file.
- **Gate honesty, two holes closed.** (1) The 0.14.27 padding assertions were substring matches that could pass for the wrong reason: a planted `.services-overview{…padding-block:0;padding-block:48px}` still passed 46/46, because the first declaration satisfied the match while the second — the one that wins the cascade — was ignored; and the built-CSS half of the check banned a doubled declaration the minifier never emits, so it could never fire on real old bytes. Both are replaced with exact checks on the full declaration list (exactly one `padding-block`, equal to 0), proven to fail on the planted declaration and on the v0.14.26 built CSS form. (2) 0.14.28 shipped with no assertion on the price at all; a new check pins both advisory prices byte-exactly (₦30,000/hr and ₦25,000/hr, U+20A6) in source and built output and is proven to fail on the bare price and on a wrong unit. Gate 46 → 47.
- **Dead CSS removed.** `.services-overview` carried two overridden declarations (`padding-block:48px;padding-block:clamp(48px,6vw,96px)`) ahead of the live `padding-block:0`. They were what let the substring assertion pass. Removed; the built CSS is unchanged (`padding-block:0` either way), so no served byte changes.
- **sitemap `<lastmod>` truthful again.** `/services/` read 2026-09-18 while its source changed in four commits on 2026-11-30; it now reads 2026-11-30. The homepage moves 2026-11-29 → 2026-11-30 to match its source commit. The other eight URLs keep 2026-09-18 — their *source* is unchanged since then, though the Astro 5→7.4.13 upgrade re-emitted their bytes on 2026-11-29, so a `lastmod` keyed to bytes rather than source would say 2026-11-29. Recorded here rather than silently chosen. Served bytes change in `sitemap.xml` only.

## 0.14.28 — 2026-11-30

- Advisory section: the One-time Consultation price now reads **₦30,000/hr** instead of ₦30,000 (King order: "add /hr at the back of the 30k"). It now matches the Hourly Rate row directly beneath it (₦25,000/hr) and the two rows no longer ragged-align — the `/hr` suffix is what equalises them: with the old bare price the two widths were 58.81 px vs 84.00 px (14 px font), after the change they are equal at every viewport. Both prices measure **84.00 px at 320 / 390 / 768 px** and **96.02 px at 1280 px** (`font-size:clamp(14px,1.4vw,16px)` — the width is viewport-dependent, the *equality* is not). No horizontal overflow and no clipping at any of the four real device widths; measured, not assumed, because `.consulting-item-price` is `white-space:nowrap`. *(Correction, 2026-12-01: an earlier version of this entry said "the same 84px width … at 320/390/768/1280" and "no clipping at any width". Both were over-claims — 1280px measures 96.02px, and the page overflows below ~230px viewport via the header, not this change. The equality claim above is what the measurement supports.)* The `46/46` cited at the time did **not** cover this change — no gate assertion read the price text, so stripping `/hr` still passed. A gate check now pins both advisory prices exactly (added 2026-12-01, proven to fail on the bare price). 47/47.

## 0.14.27 — 2026-11-30

- Services list: the excess space ABOVE item 01 is gone (King screenshot verdict — "bottom looks good, what about the top?"). The same stack that left a dead strip below item 04 also left a void above item 01: the hero's bottom padding (56px) plus the services section's top padding (48px) plus the trigger's top padding (32px). The trigger's own 32px is the rhythm the list uses internally, and the section carries only an `sr-only` heading, so the section's padding was pure excess. `.services-overview` now contributes no padding at all (`padding-block:0`), matching what the bottom fix already did. Measured at 390x844 in box geometry: the gap from the hero's bottom edge to the first `01` label box drops **87.21 px -> 39.21 px**, a drop of exactly 48.00 px — the removed padding. The list now reads as one band: **39.21 px above `01`, 79.41 px between consecutive labels, 39.20 px from `04`'s box bottom to the packages edge**. *(Correction, 2026-12-01: this entry previously said "92 → 39 px" and "23 px below 04". Both were wrong. 87.21 is the box-referenced value; "92" is reproducible only by measuring the first painted glyph row against a CSS box top, a cross-reference comparison, and the ~5 px difference is the line-box half-leading above the glyph. "23 px below 04" appears nowhere in the rendered layout — a full descendant sweep with ±3 px tolerance found no element producing it; the true figure is 39.20 px.)* The void was pre-existing, not introduced by the border fix; the King's three screenshots are consistent with that, though their values were read from painted ink, not boxes. QA gate extended to lock the section padding; the substring form first shipped here could pass for the wrong reason and was replaced by an exact check on 2026-12-01 (see 0.14.29). 46/46 at the time.

## 0.14.26 — 2026-11-30

- Services list: the excess space left by removing the double borders is gone (King screenshot verdict — removing the rule below `04` left a dead strip under it). `.services-overview` keeps its top padding (which separates the hero from the list) but drops its bottom padding to 0: with item 04's bottom rule gone, the section's 48px bottom padding had nothing to pair with and read as an empty band above the packages rule, which carries its own top edge. Measured at 390x844: the visible gap below `04` drops from **87 CSS px to 20 px**, matching the ~20 px rhythm of every other gap, and the list's bottom now sits exactly on the packages edge (1372 = 1372, gap 0). QA gate +1 locks the padding; shown able to fail on the old CSS. 46/46.

## 0.14.25 — 2026-11-30

- Services list: the double borders are gone (King screenshot verdict — a rule above `01` and a rule below `04` duplicated the section edges). The list drew one rule per gap plus a top rule on the first item and a bottom rule on the last, so both outer edges showed two lines. `.service-item:first-child{border-top}` is removed and `.service-item:last-child{border-bottom:0}` replaces the last item's rule; the three inner gaps still carry exactly one rule each. Measured in Chromium at 390x844: visible rules in the band drop from 6 to 4 (the three inner gaps plus the packages section's own top edge), and computed `border-top` on `01` goes 1px → 0px while `border-bottom` on `04` goes 1px → 0px. QA gate +1 locks both edges so they cannot regress; the new gate is proven able to fail on the old CSS. 46/46.

## 0.14.24 — 2026-11-30

- Release-label and metadata repair for the 0.14.23 release, which shipped correct bytes but never bumped its carriers. `package.json` and `package-lock.json` now say `0.14.24` (the lock diff is two version lines — no dependency changes). Adds the missing 0.14.23 entry below, recording the Android theme island rewrite and the Astro 7 jump that shipped undocumented. Refreshes `public/sitemap.xml` `<lastmod>`: the homepage reads 2026-11-29 (the only page whose source changed in 0.14.23), the other nine keep their true 2026-09-18 date — deliberately not a blanket bump, which would have overstated nine of ten URLs; the file had been frozen entirely since v0.14.14. Adds an 8s `AbortSignal.timeout` to the build-time RSS fetch so a feed host that accepts the connection and never answers cannot stall `npm run build` (rejections were already caught; a hang was not). Served bytes change in two files: `sitemap.xml` (the refreshed homepage `<lastmod>`) and `index.html` (its build-time RSS trio, which reflects the feed at build time). The other 10 pages and all 20 assets are byte-identical to the v0.14.23 deploy. Gate 45/45. Found by the four-lens release audit: `work/reports/2026-11-30-portfolio-v0.14.23-release-verification.md`.

## 0.14.23 — 2026-11-29

- Android island rewritten to read AndroidScroll's real feed and always fetch fresh: feed source moves from the Cloudflare-403'd WP REST API (`/wp-json/wp/v2/posts`) to Astro's RSS convention (`https://androidscroll.com/rss.xml`, 96 items, CORS-open); build-time parser (`rssTag`/`parseRssItems`) bakes the newest three posts into the HTML; the client island uses `DOMParser` + `cache:'no-store'` and fetches FIRST on every load. The 1-hour `localStorage` stale-first cache is removed entirely — the island never renders a cached payload ahead of the network answer, and a failed fetch leaves the server-rendered cards untouched instead of blanking the grid. PageSpeed behaviour preserved: lazy `IntersectionObserver` (`rootMargin:800px`), `requestIdleCallback` fallback, 8s safety kick, lazily-injected `dns-prefetch`. Root cause: the island had never once been live — both fetch paths were dead, so only the hardcoded Sep-2026 fallback trio was ever shown. Astro 5 → 7.4.13 (resolves all 7 advisories, `npm audit` 0); npm 12 `allowScripts` added for esbuild/sharp postinstall. 11 pages × 3 viewports pixel-identical between Astro 5 and 7 (0 differing px across 33 views); every CSS change is an equivalent rewrite. Gate rewritten to pin the new contract — the old gate pinned the broken behaviour — and proven able to fail on both regressions (403 URL, re-introduced TTL). 45/45.

## 0.14.22 — 2026-09-18

- Legal pages gain the site's smooth anchor glide (King verdict — Privacy 'ON THIS PAGE' pills snapped instead of gliding): shared `Layout.astro` gains `html{scroll-behavior:smooth}` so every anchor jump site-wide (legal TOC pills, skip link, case-study fragment nav) glides; `prefers-reduced-motion` guard already in the chrome (`scroll-behavior:auto!important`) is asserted by the gate; sticky-header offset already carried by both legal pages (`.legal-block` `scroll-margin-top:calc(var(--header-height) + var(--space-5))`, verified in privacy + terms). No new JS, no copy/visual change (scroll-behavior touches no box model), no 390px overflow. QA gate +1 locks the rule + built privacy/terms carry, 45/45.

## 0.14.21 — 2026-09-18

- Contact MESSAGE textarea locked to vertical-only resize (King screenshot verdict — the box dragged freely in all directions and broke layout): `.form-textarea` gains `max-width:100%` alongside the existing `resize:vertical` + `min-height:140px`, so it can never stretch sideways. Site-wide grep confirms this is the only textarea on the site (remaining contact controls are text/email inputs + selects, no resize flaw); Send-button disabled styling untouched (greyed pre-fill state is deliberate). QA gate locks the rule, 44/44, no 390px overflow.

## 0.14.20 — 2026-09-18

- Footer `performs` shimmer reverted to the original gradient-text animation (King verdict — the composited `translateX` pseudo-element sweep read as a white film sliding on top): the `em::after` sweep + `shimmer-sweep` keyframes are gone, restored verbatim `animation:shimmer 7s linear infinite` on the gradient-clipped text with `@keyframes shimmer` animating `background-position` 200%→−200%. The PageSpeed non-composited-animation flag is informational (zero score impact) and stays waived. QA gate reverted to match, 44/44, no 390px overflow.

## 0.14.19 — 2026-09-18

- PageSpeed follow-ups, visuals/copy identical: unused parse-time preconnect to androidscroll.com dropped from `/` head (the hint fired at parse but the island fetch is deferred past LCP, so the audit flagged it unused — a `dns-prefetch` is now injected lazily by the island script only when the fetch starts, guarded to inject once); footer `performs` shimmer rebuilt on a composited property (same static gradient-text look, same 7s linear cadence — the `background-position` keyframes are gone, replaced by a `translateX` gradient sweep on a pseudo-element with `will-change:transform`, still covered by the global `prefers-reduced-motion` kill); aditude trace: `event-ingestor.judy.pnap.aditude.cloud` is external to this site — repo-wide grep finds zero references to `aditude`/`judy`/`ingestor`/`event-ingestor` in `src/`, `public/`, `scripts/`, config and built `dist/` (the lone repo-wide `pnap` hit is a coincidental base64 substring inside an unshipped font blob in `docs/mockups/`; androidscroll.com's own homepage HTML also carries no aditude reference — the calls come from their runtime ad stack, not our pages). QA gate +2 (no parse-time preconnect/dns-prefetch link, lazy dns-prefetch injection; composited sweep keyframes), 44/44, no 390px overflow.

## 0.14.18 — 2026-09-18

- PageSpeed mobile pass, visuals/copy otherwise identical: distinct case-study CTAs (`Read the case study: {project}` names each project on `/` + `/work/`, CTA wraps instead of nowrap so no 390px overflow); hold-thumbnail contrast fix (homepage `Screenshot lands with the case study` text `var(--text-dim)`→`var(--text)` ≈13:1 on the hold grey, work-page placeholder already ≥7:1); render-blocking CSS killed Astro-safe (`build.inlineStylesheets:'always'` — page styles ship in head `<style>`, same cascade, no FOUC, zero external stylesheets); Android island fetch deferred off the LCP path (fires only when `#android-grid` nears the viewport via IntersectionObserver, idle-callback fallback + 8s safety kick; 1hr cache + silent fallback + one-line feed URL untouched, preconnect kept — same origin, still pays deferred). 10m cache TTL untouched (GitHub Pages-controlled). Check gate green, no 390px overflow.

## 0.14.17 — 2026-09-18

- Speed pass, staging-safe, visuals identical: `compressHTML:true`; portrait ships WebP (`gwill-portrait-320.webp` 4916B / `-640.webp` 12792B via `<picture>`+srcset, PNG 151037B kept as fallback — ~138–146KB saved per portrait view on WebP browsers); about LCP portrait `fetchpriority="high"` (no lazy), homepage below-fold portrait keeps `loading="lazy"`; two heading font weights (800+700) preloaded, 400 not; preconnect+dns-prefetch to androidscroll.com on `/` only (island fetch origin); island stays non-blocking end-of-body inline with 1hr cache + silent fallback; no external CSS/JS chains. HTML +~256B/page (+557B index) from the new tags — see docs/SPEED-REPORT.md for measured before/after bytes. 42/42 checks, no 390px overflow.

## 0.14.16 — 2026-09-18

- Fix double-escaped ampersand in Android island categories: the WP feed ships category names HTML-escaped (`Basics &amp; Setup`), so the build-time mapper now runs `decodeEntities()` on the category (was title-only, Astro re-escaped `&` to `&amp;amp;`) and the live-island `map()` now runs its textarea `decode()` on `cat(p)` before `textContent` insert (was raw `&amp;` shown literally). Build-time fallback trio untouched (plain `&`), island still renders via textContent (no innerHTML), desktop CSS untouched, no 390px overflow. 42/42 checks.

## 0.14.15 — 2026-09-18

- Homepage Android section goes live-island (King order): the 3 build-time cards stay as instant fallback, and a tiny inline client script (`ANDROID_FEED_URL`, one-line repoint marked for AndroidScroll's WordPress exit) re-fetches the latest 3 posts from androidscroll.com/wp-json/wp/v2/posts on every visit, caches them in localStorage for ~1hr (3600000ms TTL), and re-renders the `#android-grid` cards via textContent (no innerHTML injection); any fetch failure keeps the built-in cards silently. QA gate gains the island assertion (mount id, single feed-URL constant, TTL + cache read/write, silent fallback, shipped script, 4 fallback cards intact). 42/42 checks.

## 0.14.14 — 2026-09-18

- Three real case studies ship (King order, per docs/CASE-STUDY-BRIEFS.md): `/work/portfolio/` (this portfolio site — standalone WP theme v1.9.17 + Astro static port, results strictly code-proven: 5ms cache-hit TTFB, 6.9x Brotli, −71% WebP image weight, 16KB autoload), `/work/androidscroll/` (live Android publication with View Live Site link, results strictly live-counted: 16 guides, 54 comments, 37.7k words, est. 2019), `/work/finance/` (honest hold page — site NXDOMAIN, no invented content: plan/solution-hold copy plus "Early days — no results to report yet", no Built-with section). Shared `src/data/work.ts` drives cards + nav; shared `src/components/CaseStudy.astro` ports theme case-study.php §§1–8 + style.css §31 verbatim (hero crumb/tags/Role/Year/Live, 01 Problem, 02 Solution, 03 Result stat grid, case-nav, CTA to contact/ since Astro has no hire-me route; screenshots section omitted — no exports yet; nav thumbs use the theme gradient fallback swatch). Prev/next/all bottom nav cycles 1→2→3→1 with All Projects → /work/ on every page. `/work/` + homepage teaser cards all point at the real pages — zero placeholders left (screenshot panels stay honestly labelled until King supplies exports). Homepage Android writing section pulls the 3 latest posts automatically at build time from androidscroll.com/wp-json/wp/v2/posts (true titles/permalinks/dates/category, new-tab), with the last-verified real trio as graceful fallback if the feed is unreachable at build. QA gate extended to 11 routes with real-card + nav-cycle + feed-card assertions, green. Sitemap +3 routes. No 390px overflow (theme-verbatim fluid primitives, stacked nav ≤767px, hover-lift inside hover:hover+pointer:fine).

## 0.14.13 — 2026-09-18

- Tech Blog out, Android Blog in (King order): every tech.gwillchijioke.com link site-wide now points at https://androidscroll.com — desktop nav, no-JS nav, footer social (aria-label Android Blog, green hover hook renamed data-brand tech→android), footer Elsewhere, mobile drawer, contact socials, about copy ("AndroidScroll is still live at androidscroll.com — an Android blog", rest verbatim). Drawer renumbered cleanly: 01 About, 02 Work, 03 Services, 04 Finance Blog, 05 Android Blog, 06 Contact. Homepage writing section rebuilt from the theme's two preview blocks (front-page.php §§10–11): Android section (Writing / Latest from the android blog) carries 3 real theme-verbatim post-cards pulled from androidscroll.com's live REST feed (true titles, permalinks, Guides & How-tos category, Sep 2026 dates, new-tab), Finance section (Finance / Latest from the finance blog) carries one honest hold card (finance blog not live yet — work-card "lands here" precedent, no fabricated posts); post-card/blog-grid CSS ported verbatim (font-mono→mono port var, explicit p/h3 margins as staging lacks the theme reset). QA gate updated (android header assertion, no-tech-blog + drawer-order + finance-section assertions). Copy otherwise verbatim, desktop untouched except the swapped components, no 390px overflow. 31/31 checks.

## 0.14.12 — 2026-09-18

- Staging-safe SEO gaps from docs/SEO-AUDIT.md (theme spec inc/seo.php + inc/head.php): per-route absolute canonicals in Layout.astro (one per content page, none on the 404 per theme canonical law); OG set (type/url/site_name/locale/title/description/image 1200×630) + Twitter summary_large_image (@gwillchijioke site/creator) with absolute staging URLs; JSON-LD every page (WebSite+SearchAction, Person with portrait headshot) + Organization on / + BreadcrumbList Home>page on interior pages (no Article/ProfilePage — no posts/authors in staging); static sitemap.xml (7 routes) + robots.txt (staging disallow-all + Sitemap line, mirrors theme Sitemap rule); favicon/manifest chain (icon.svg, 16/32/96, favicon.ico, apple-touch-icon 180, manifest.json; art byte-identical to theme assets/icons/) + theme-color #7c3aed + viewport-fit=cover. Staging posture kept: site-wide noindex on all 8 pages, deployment marker, Pages origin + /portfolio-astro base untouched. Copy verbatim, desktop untouched, no overflow. 31/31 checks.

- About hero portrait centered at mobile (King phone-verdict): the figure sat left-aligned at 390px (`justify-self:start` in the single-column hero grid) — now `justify-self:center` below 768px so the portrait sits centered in the viewport. Desktop ≥768px rule (`justify-self:end` beside the headline) untouched, copy verbatim, width cap `min(320px,100%)` unchanged so no 390px overflow. 31/31 checks.

## 0.14.10 — 2026-09-18

- Legal section headers sit flush with body copy on privacy + terms (King phone-verdict): every clause h2 carried the theme section-47 purple dot (`h2::before` 6px dot + `gap:var(--space-3)` flex row = header text pushed 22px right of body text) — dot and flex row dropped identically on both pages so headers align flush left with paragraphs. Same-version ride-along (King catch): homepage teaser hold panels straight-bottomed — the v0.14.9 panel-level radius:0 couldn't defeat the theme-verbatim rounded `.work-card__frame` + `overflow:hidden` clip, so the grey placeholder still rendered round-bottomed; the homepage frame is now square at the bottom (`border-radius:var(--radius-lg) var(--radius-lg) 0 0`, top stays theme-rounded), work page frame was already square. src/ grep confirms these are the only two placeholder instances (contact matches are input placeholder attributes, untouched). Copy verbatim, desktop untouched except the flagged components, no overflow. 31/31 checks.

## 0.14.9 — 2026-09-18

- Work-card screenshot placeholders go straight-bottomed site-wide (homepage `.work-card__image-wrap--hold` grey "Screenshot lands with the case study" panels + work page `.work-card__image-wrap` / `.work-card__placeholder` panels): ports the theme's verbatim `.work-card__image-wrap{border-radius:0}` (style.css work-cards v1.8, dropped in the Astro port) and adds King's explicit `border-bottom-left/right-radius:0` on both placeholder panels, so the panels no longer inherit the frame's rounded bottom corners. Copy verbatim, desktop untouched, no overflow. 31/31 checks.

## 0.14.8 — 2026-09-18

- Homepage about-snippet portrait keeps theme-verbatim mobile framing at 390px: restores the theme's `height:auto` on `.about-photo` (style.css §24, dropped in the Astro port), so the 640px image height attribute can never dictate layout height — the photo renders as the theme's 130px square (float right, text wrap) with the full face visible instead of a tall cropped strip cut off at the viewport edge. Copy verbatim, desktop untouched, no overflow. 31/31 checks.

## 0.14.7 — 2026-09-18

- Privacy + terms pages as full theme ports (page-privacy.php, page-terms.php): legal hero (crumb, Legal label, theme h1, Last-updated pill), sticky TOC sidebar, all clause blocks with copy verbatim, section-47 legal styles + shared page-hero styles ported (scoped under .legal-page; decorative noise/grid/glow omitted per work-port precedent, data-animate omitted — no animation JS in staging). Static "Last updated: September 5, 2026" matches the templates' last-modified date (theme v1.8.74); legal email hi@gwillchijioke.com per theme doctrine. QA gate headings updated to theme h1s (Privacy Policy / Terms & Conditions) with theme-copy + section-id assertions. 31/31 checks.

## 0.14.6 — 2026-09-18

- Homepage about snippet shows King's real Gravatar (same local `images/gwill-portrait.png` asset as the about page); mobile photo treatment now matches the WordPress theme verbatim (float:right, min(130px,40vw), text wraps, tight gradient offset, clearfix) instead of the centered hold. Copy verbatim, desktop ≥768px untouched. 31/31 checks.

## 0.14.5 — 2026-09-18

- All staging/draft warning boxes removed site-wide (about honest-notice + work/services/contact/privacy/terms draft-notices, dead CSS in pages + interior.css, draft wording in meta descriptions/eyebrows/footer tagline); contact hero stack tightened to theme v1.8.10 uniform 24px rhythm (contact-info gap space-6→space-4, children already margin:0); homepage portrait centered at mobile (photo frame float:right→centered block, desktop ≥768px untouched). Copy otherwise verbatim. 31/31 checks.

## 0.14.4 — 2026-09-18

- CTA + draft-notice top/bottom symmetry to theme rhythm (about/work/services/contact + privacy/terms): availability lines had no margin reset (staging lacks the theme's global reset, so ~16px UA paragraph air sat above the CTA) — now margin:0 as the theme computes; draft notices were one-sided (about/work/services margin-top only, contact margin-bottom only, legal 24px/40px) — now symmetric margin-block with theme spacing (space-6 on about/work/services, space-5 on contact/legal). Copy verbatim, no overflow. 31/31 checks.

## 0.14.3 — 2026-09-18

- Availability CTA bands tightened to theme section rhythm (about/work/services): 64px top/bottom pads become clamp(24px,3vw,48px), the verbatim theme section-top value from v0.14.1 — about CTA drops from 440px to ~360px at 390px width. Copy verbatim, no overflow. Contact panels and privacy/terms scanned: already on slim rhythm, untouched. 31/31 checks.

## 0.14.2 — 2026-09-18

- Draft notices slimmed site-wide (about/work/services/contact + privacy/terms via interior.css): 258–344px dashed boxes become quiet 16px strips with small caps headings; QA text kept verbatim. About stale photo line removed (portrait is live). 31/31 checks.

## 0.14.1 — 2026-09-18

- About section rhythm fixed to exact theme values: section tops were 48px, theme uses 24px (measured 96px gaps vs theme 72px at phone width). Now padding-top clamp(24px,3vw,48px), padding-bottom clamp(48px,8vw,128px) verbatim. 31/31 checks.

## 0.14.0 — 2026-09-18

- About portrait: King's real Gravatar replaces the monogram hold — B&W on teal, 640px local asset. 31/31 checks.

## 0.13.0 — 2026-09-18

- Contact page as full theme port (page-contact.php): split layout, dark info panel (crumb, Let's talk, availability, email/response/location, 5 socials), theme-styled form side kept as disabled preview (no backend in staging; QA gate enforces it). 31/31 checks.

## 0.12.0 — 2026-09-18

- Services page as full theme port (page-services.php): dark hero + 4-fact proof strip, 4 accordion services (native details, verbatim copy), 4 packages with ₦ prices, 4 maintenance plans, consulting rates, international pricing, closing CTA. Hire-me links point at /contact/ (no hire-me route in staging); "100 PSI" reworded per no-fabrication gate. QA gate updated to theme copy, 31/31 checks.

## 0.11.0 — 2026-09-18

- Work page as full theme port (page-work.php + card-work.php): crumb/label hero, asymmetric grid, browser-frame cards with dots + URL bar + index chips, theme CTA (Hire Me + View Services). Slots stay explicitly unnamed placeholders, no fake links/images. QA gate updated to new markup, 31/31 checks.

## 0.10.0 — 2026-09-18

- About page as full theme port (page-about.php + style.css): crumb/label hero with portrait slot (monogram hold till King's photo), dark hook band, story / skills / beyond sections with verbatim theme copy, availability CTA with Hire Me + View Work. 31/31 checks.

## 0.9.1 — 2026-09-18

- Hero meta + scroll cue as exact theme port: dotted mono items, green pulsing live clock, build-computed experience years (from Aug 2019, same start date as theme helper), meta above CTAs, absolute bottom-center Scroll cue with animated drop line, hidden on short viewports. 31/31 checks.

## 0.9.0 — 2026-09-18

- Theme mobile drawer port (header.php + style.css): dark slide-in panel, 01–06 numbered links incl. Tech + Finance Blog externals, socials, purple Hire Me CTA, dimmer + focus trap + Escape. About photo slot with monogram hold (needs King's portrait). 31/31 checks.

## 0.8.1 — 2026-09-18

- Removed staging descriptive texts King flagged: hero tagline + bottom caption, About staging para, blog hold line. Hero now ends in the theme's own meta row (Anambra NG / UTC+1 / live Lagos clock) + Scroll hint; buttons in theme order (View Work ↓, Hire Me →).

## 0.8.0 — 2026-09-18

- Homepage sections rebuilt as 1:1 theme port (front-page.php + style.css): theme marquee (10 items, · separators, gradient every 4th), section-header rows (eyebrow + headline + right link), browser-frame work cards with index pills + tag chips, services rows with numbered badges + ↗ toggles + Get a Quote, theme About heading + copy, Writing/blog header. Holding honest: stats band (needs King's real numbers), screenshots (pending case studies), blog cards (no feed yet). 31/31 checks.

## 0.7.0 — 2026-09-18

- Homepage body per master-plan §10 (hero untouched): dark marquee strip (pauses on hover, still under reduced-motion), Selected Work asymmetric grid with three honest unnamed placeholders, What I Do accordion mirroring Services page copy, About snippet, Tech Blog preview with honest hold lines. Stats bar HELD — no verified numbers, and the 100-PSI claim stays banned. Final CTA not duplicated (theme footer is the CTA). 31/31 checks.

## 0.6.0 — 2026-09-18

- Theme footer port: `src/layouts/Layout.astro` footer replaced with the WordPress theme's `template-parts/footer.php` structure and `style.css` rules, ported 1:1 — dark band, `gwillchijioke` outline watermark, `performs` shimmer headline, Start A Project CTA, five social buttons (X / GitHub / LinkedIn / mail / tech) with theme brand hovers, Navigation + Elsewhere columns, `© 2026 Gwill Chijioke` bottom bar with live Privacy/Terms links.
- New `privacy.astro` + `terms.astro` draft pages so footer legal links resolve.
- Checker: skips SVG data-URI fragments (`url(%23noise)` in theme `--noise` var). 31/31 across 8 pages.

## 0.5.0 — 2026-09-17

- Real footer per master-plan §9 (gwillchijioke.com): `Let's build something that performs.` CTA with Start A Project → `/contact/` + `or email:` mailto fallback; brand + Navigation + Elsewhere columns; `© 2026 Gwillchijioke · Privacy · Terms` legal line.
- Honesty holds: no `Built with WordPress` claim on this Astro build; Twitter/LinkedIn omitted (profile addresses unconfirmed, holding for King); Privacy/Terms are unlinked text until real production routes exist.
- Removed the dead `#portfolio-scope` anchor (no remaining references).

## 0.4.0 — 2026-09-17

- Leg 2 staging candidate: real `/services/`, `/work/`, `/contact/` draft routes + branded `/404/` (master-plan specs 1511–1550, 1692–1714, 2297–2316). Six pages, static checks 25/25. Independent source review: `docs/MULTIPAGE-LEG2-REVIEW.md`.
- Review fixes: 404 Go Back only intercepts with a same-origin referrer (history.length is not proof; otherwise follows the home link); Services disclosures stay native-toggleable at all widths (no wide-screen click suppression, indicator always visible); hero CTAs retargeted into the multi-page funnel (Hire Me → `/contact/`, View Work → `/work/`, visuals untouched) and the home `#work` teaser links to the Work page.
- Intentional staging deferrals, not bugs: disabled contact preview (no backend), unnamed Project 1/2/3 placeholders, unconfirmed service terms/availability. Browser visual/keyboard verification outstanding at release time.

## 0.3.0 — 2026-09-17

- Multi-page structure (King directive: a multi-page site like the WP themes, not a landing page): shared `src/layouts/Layout.astro` chrome (header, compact menu, footer, fonts, noindex) consumed by every page.
- New real route `/about/` — honest draft from the master-plan About spec with a visible "this page is a draft" notice; no invented bio, metrics or photo. About nav link is real on all pages.
- Homepage converted to consume the Layout; approved hero markup and responsive CSS preserved (768px/1024px/359px rules restored after extraction).
- Static multi-page checks (`scripts/check-multipage.mjs`): shared header/footer equality, per-route titles/h1, noindex + fixed light on both routes, all referenced assets exist. 4/4 passed.
- Unverified "100 PSI" claim removed from About. Contact remains a working mailto; Work/Services keep honest scope notices until their pages exist.
- Local build exit 0 (2 pages, 8.28s) and localhost serve-test passed (`docs/MULTIPAGE-LEG1-REPORT.md`). Browser visual/keyboard verification still outstanding.

## 0.2.0 — 2026-09-17

- Integrated the refined header/hero direction into the standalone Astro homepage; local integration only, not published or final-visual-approved.
- Fixed warm-light canvas, exact lowercase JetBrains Mono wordmark and ranking headline, no grain, desktop folio clearance retained.
- Added self-hosted 400/700/800 WOFF2 faces and upstream OFL license, BASE_URL-aware paths and font-display swap. No external font requests.
- Ported opaque compact navigation, modal focus containment/Escape/return and responsive CTAs. About/Services show an honest scope notice with a no-JS fallback; Work links to the existing pending work section.
- Preserved staging noindex and contact email; retained work placeholder without invented projects or metrics. Removed mockup review-note UI and unverified availability/experience copy.
- Added focused source/emitted-output checks and an integration report. Browser, accessibility and staging verification remain separate gates.

## 0.1.0 — 2026-09-17

### Added
- Initial project scaffold: `package.json`, `astro.config.mjs` (static output)
- `src/pages/index.astro` — standalone header + hero mockup with inline responsive CSS
- Responsive breakpoints: 360px (phone stacked), 768px, 1280px
- `prefers-color-scheme: dark` support
- Ivory / ink / violet palette — editorial typography, straight geometry
- Skip link, single h1, focus-visible rings
- GC letterform composition panel (labelled DESIGN STUDY — NOT A CLIENT PROJECT)
- Work anchor section (labelled pending)
- Contact mailto `hi@gwillchijioke.com`
- Footer note: "Header and hero concept only — draft copy"
- `docs/DESIGN-LANGUAGE.md` — provisional design language reference
- `README.md`
