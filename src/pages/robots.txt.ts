// Generated robots.txt — the Sitemap line follows the configured `site` + `base`.
//
// Replaces the hand-maintained public/robots.txt, whose Sitemap line kept
// advertising the old origin after a site/base change (2026-12-02 portability
// audit, finding 1).
//
// STAGING POSTURE: `Disallow: /` is DELIBERATE and is not flipped here. It is
// one of the four switches named in src/layouts/Layout.astro; the launch flips
// all four together. See that file before touching this line.
import { absoluteUrl } from '../lib/site';

export const GET = () => {
  // The Sitemap URL derives from the shared site module, not re-normalised here
  // (2026-12-02 architecture audit, finding N1).
  const sitemap = absoluteUrl('sitemap.xml');
  const body = `User-agent: *\nDisallow: /\n\nSitemap: ${sitemap}\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
