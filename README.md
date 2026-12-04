# portfolio-astro

Personal portfolio site for Gwill Chijioke, built with Astro.

## Status

**v0.14.38 — staging build.** 11 pages sharing one Layout; **65/65** static checks; deployed to GitHub Pages at https://godschi10.github.io/portfolio-astro/.

The site is deliberately in **staging posture**: every page carries `noindex,nofollow`, `robots.txt` **allows** crawling so that `noindex` can actually be read (a `Disallow: /` block hides it from Googlebot), and the sitemap endpoint returns 404 so no URL is advertised for indexing. It cannot rank until that is lifted — a launch decision, not an oversight.

## Deploy

The publish path is **manual and branch-based**. There is **no CI** in this repository.

1. `npm run build` — the built `dist/` tree is the artifact.
2. The contents of `dist/` are committed onto the **`pages-dist` branch** and pushed.
3. GitHub Pages serves that branch.

**`main` alone does not deploy.** Pushing to `main` changes nothing public until the
built tree lands on `pages-dist`. `pages-dist` is the artifact; `main` is the source.
(`docs/` is historical evidence and is not a build input — the build reads `src/`,
`public/` and `astro.config.mjs` only.)

Because sitemap, robots and web-app manifest are now generated at build time from
`site` + `base` in `astro.config.mjs`, any origin/base change propagates to all three
automatically — they no longer need to be hand-edited (and must not be: a static copy
in `public/` would shadow the generated one).

## Implementation

- Astro 7.4.13, `output: "static"`, vanilla CSS/JS; one dependency (`astro`), 287 locked packages. Node **`>=22.23.4`** is declared in `package.json` and pinned in `.nvmrc` — Astro's own requirement, not a guess.
- Fixed warm-light palette; JetBrains Mono 800 headline, self-hosted Latin WOFF2 400/700/800 faces with `font-display: swap` and a size-adjusted fallback. No external font calls.
- All CSS is inlined into each page's `<head>` (`inlineStylesheets: 'always'`), so no stylesheet blocks first paint.
- Responsive 320→1440, persistent compact Hire Me, opaque full-screen mobile menu with focus containment, `inert` background, Escape and focus-return handling.
- Content lives in `src/data/work.ts` and per-page front matter. **No invented statistics** — an unknown metric is omitted, never filled with a placeholder. The same rule applies to copy: an unverifiable claim (a PageSpeed score, a current availability status) is either removed or stated as a target, never asserted as a result.

## Verification

```sh
npm run build
node scripts/check-multipage.mjs        # the real gate: 65/65 across 11 pages
```

`scripts/check-multipage.mjs` asserts against **built output in `dist/`**, not source alone. Any new assertion must be shown to FAIL on known-bad input before its PASS is trusted.

`docs/check-astro-integration.py` was **leg 1** of the Astro port. It asserted against `src/pages/index.astro` alone, and after the chrome moved into `src/layouts/Layout.astro` it failed 5 of 6 tests. **It was deleted on 2026-12-01** rather than kept failing: a documented check that cannot pass is a trap, and its remaining assertions described markup (`data-scope`, `review-note`, `#work` anchors) that was deliberately removed. The live gate is `scripts/check-multipage.mjs`.

## Staging protections

`astro.config.mjs`: static output, site `https://godschi10.github.io`, base `/portfolio-astro`. Site-wide `noindex,nofollow` plus a `deployment` meta marker. No production, WordPress, DNS or domain changes are made from this repository.

## Security posture

- No server, no API routes, no Pages Functions, no auth, no cookies, no client storage. The contact form is a disabled preview; nothing submits.
- Zero third-party JavaScript. All scripts are inline and same-origin.
- The only untrusted input is the androidscroll.com RSS feed, parsed in a client island at runtime. Nothing is fetched at build time, so the build is hermetic: the homepage HTML depends only on this repository. Feed links are **allowlisted** to `https:` on `androidscroll.com` before they can reach an `href`.
- A strict hash-based CSP ships as a `<meta http-equiv>` in `Layout.astro` (GitHub Pages cannot send response headers). `scripts/check-multipage.mjs` fails the build if any inline-script hash drifts from the CSP.

## Key paths

- `src/layouts/Layout.astro` — head, fonts, CSP, header, mobile menu, footer, shared JS.
- `src/pages/index.astro` — homepage, hero, and the Android RSS island.
- `src/pages/services.astro` — services accordion, packages, pricing.
- `src/data/work.ts` — the three case studies (single source for `/work/`, the homepage, and prev/next nav — including `frameUrl()`, so one study cannot show two different URLs on two pages).
- `src/pages/work/[slug].astro` — one dynamic route rendering all three case studies from `work.ts`.
- `src/styles/legal.css` — the shared `/privacy/` and `/terms/` stylesheet (previously pasted into both pages).
- `scripts/check-multipage.mjs` — the gate.
- `public/fonts/` — local assets and `OFL.txt`.
- `docs/mockups/header-hero/` — preserved original design and historical browser evidence.
