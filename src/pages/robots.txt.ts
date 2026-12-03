// Generated robots.txt — the Sitemap line follows the configured `site` + `base`.
//
// Replaces the hand-maintained public/robots.txt, whose Sitemap line kept
// advertising the old origin after a site/base change (2026-12-02 portability
// audit, finding 1).
//
// STAGING POSTURE, CORRECTED 2026-12-03. This file used to emit `Disallow: /`,
// which is a CRAWL block. The site's per-page `<meta name="robots"
// content="noindex,nofollow">` only takes effect if the crawler can FETCH the
// page and read it, so `Disallow: /` made every noindex tag unreadable to
// Googlebot. A blocked URL discovered by a link can still be INDEXED (shown
// without a snippet) — exactly what a staging site must not allow.
//
// The correct staging posture is the opposite: allow crawling so the noindex is
// seen and honoured, and do not advertise a sitemap. There is no sitemap line
// while STAGING, because a sitemap is an invitation to index and the site
// emits noindex on every page.
//
// The sitemap endpoint itself responds 404 while STAGING (see sitemap.xml.ts),
// so this file and that one agree. src/layouts/Layout.astro names all the
// switches; the launch flips them together.
import { absoluteUrl } from '../lib/site';

// Keep in step with `const STAGING = true` in src/layouts/Layout.astro.
const STAGING = true;

export const GET = () => {
  // The Sitemap URL derives from the shared site module, not re-normalised here
  // (2026-12-02 architecture audit, finding N1).
  const sitemap = absoluteUrl('sitemap.xml');
  const body = STAGING
    // Allow crawling: noindex can only be obeyed if the page is fetched.
    ? `User-agent: *\nAllow: /\n`
    // Production: advertise the sitemap; pages drop noindex in the same launch.
    : `User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
