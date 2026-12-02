// One route source for the sitemap.
//
// The canonical route list used to exist in three places — the filesystem, a
// literal array in src/pages/sitemap.xml.ts, and the gate's `routes` array. A
// new page meant editing all three, and nothing failed if the sitemap was
// forgotten (2026-12-02 architecture audit, finding N3). The endpoint now
// consumes this list; the 404 is correctly absent — it is not an indexable page.
//
// Order is significant: it is the order the sitemap has always emitted, kept so
// the built sitemap.xml stays byte-identical.
export const ROUTES: readonly string[] = [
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
