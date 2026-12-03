// Generated sitemap — every <loc> derives from the configured `site` + `base`.
//
// Replaces the hand-maintained public/sitemap.xml, which hardcoded the staging
// origin in ten places and did not move when astro.config.mjs did (2026-12-02
// portability audit, finding 1). public/ is copied verbatim, so a static copy
// there shadows any derivation; the gate now asserts that file is gone.
//
// lastmod is a fixed date on purpose: this is the last change to PAGE CONTENT,
// not to deployment metadata. Do not invent a date here — bump it only when the
// pages themselves change. Deployment metadata moving is not a page change.
//
// STAGING POSTURE (2026-12-03): while STAGING, this endpoint returns 404. A
// sitemap listing ten URLs is an invitation to index, and every one of those
// pages emits noindex. Emitting both was the site contradicting itself — and it
// advertised the staging address to any crawler that found it. The launch flips
// this constant with the others named in src/layouts/Layout.astro.
import { absoluteUrl } from '../lib/site';
import { ROUTES } from '../lib/routes';

const LAST_MODIFIED = '2026-12-02';

// Keep in step with `const STAGING = true` in src/layouts/Layout.astro.
const STAGING = true;

// The route list and the base joins are imported, not re-derived: the same ten
// routes (404 correctly absent) now live in src/lib/routes.ts and the shared
// site module (2026-12-02 architecture audit, findings N1 and N3).
export const GET = () => {
  if (STAGING) {
    return new Response('Not generated while the site is in staging posture.\n', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const urls = ROUTES.map(
    (path) =>
      `\t<url>\n\t\t<loc>${absoluteUrl(path)}</loc>\n\t\t<lastmod>${LAST_MODIFIED}</lastmod>\n\t</url>\n`
  ).join('');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
