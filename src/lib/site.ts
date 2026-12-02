// Single source of the site's base/origin derivation.
//
// Before this module the base expression was copied 13 times across 10 files, and
// the three build-time endpoints each re-invented trailing-slash normalisation
// (2026-12-02 architecture audit, finding N1). Every page and every endpoint now
// imports from here, so a base or origin change is one edit.
//
// `import.meta.env.BASE_URL` is a build constant. Astro normalises it WITHOUT a
// trailing slash in this build (verified), so normalizeBase adds one — a raw
// concatenation once produced "…/portfolio-astroabout/".
export const normalizeBase = (raw: string): string => {
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
};
export const base = normalizeBase(import.meta.env.BASE_URL);
export const site = (import.meta.env.SITE ?? '').replace(/\/$/, '');
export const withBase = (path: string): string => `${base}${path.replace(/^\//, '')}`;
export const absoluteUrl = (path: string): string => `${site}${withBase(path)}`;
