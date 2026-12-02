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
import type { APIContext } from 'astro';

const LAST_MODIFIED = '2026-12-02';

// Astro normalises BASE_URL without a trailing slash in this build, so every
// URL is joined through this helper rather than string-concatenated raw —
// concatenating BASE_URL directly produced "…/portfolio-astroabout/" (no slash)
// on the first attempt.
const withBase = (path: string) => {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  return `${base}${path}`;
};

// Same ten routes, same order as the static file this replaces (the 404 is
// correctly absent — it is not an indexable page).
const PATHS = [
  '',
  'about/',
  'contact/',
  'privacy/',
  'services/',
  'terms/',
  'work/',
  'work/portfolio/',
  'work/androidscroll/',
  'work/finance/',
];

export const GET = ({ url }: APIContext) => {
  const origin = url.origin;
  const urls = PATHS.map(
    (path) =>
      `\t<url>\n\t\t<loc>${origin}${withBase(path)}</loc>\n\t\t<lastmod>${LAST_MODIFIED}</lastmod>\n\t</url>\n`
  ).join('');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
