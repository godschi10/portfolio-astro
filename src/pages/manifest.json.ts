// Generated web app manifest — `start_url` and `scope` derive from the base.
//
// Replaces the hand-maintained public/manifest.json, whose start_url hardcoded
// "/portfolio-astro/" and had no scope: on a base change the installed PWA
// opened outside its own scope, i.e. to a 404 (2026-12-02 portability audit,
// findings 1 and S9).
//
// Every other key and value is unchanged from the static file it replaces, in
// the same order, so the only diff in the built artefact is the added "scope".
const base = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

const manifest = {
  background_color: '#f7f6f3',
  description: 'Web developer, designer, and SEO specialist — gwillchijioke.com',
  display: 'standalone',
  icons: [
    { sizes: '192x192', src: 'icons/icon-192.png', type: 'image/png' },
    { sizes: '512x512', src: 'icons/icon-512.png', type: 'image/png' },
    { sizes: 'any', src: 'icons/icon.svg', type: 'image/svg+xml' },
  ],
  name: 'gwillchijioke',
  scope: base,
  short_name: 'gwillchijioke',
  start_url: base,
  theme_color: '#7c3aed',
};

export const GET = () =>
  new Response(`${JSON.stringify(manifest)}\n`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
