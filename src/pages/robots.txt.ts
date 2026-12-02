// Generated robots.txt — the Sitemap line follows the configured `site` + `base`.
//
// Replaces the hand-maintained public/robots.txt, whose Sitemap line kept
// advertising the old origin after a site/base change (2026-12-02 portability
// audit, finding 1).
//
// STAGING POSTURE: `Disallow: /` is DELIBERATE and is not flipped here. It is
// one of the four switches named in src/layouts/Layout.astro; the launch flips
// all four together. See that file before touching this line.
import type { APIContext } from 'astro';

export const GET = ({ url }: APIContext) => {
  // BASE_URL arrives WITHOUT a trailing slash in this build (verified), so the
  // slash is added deliberately — the first attempt concatenated it raw and
  // produced "…/portfolio-astrositemap.xml".
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const sitemap = `${url.origin}${base}sitemap.xml`;
  const body = `User-agent: *\nDisallow: /\n\nSitemap: ${sitemap}\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
