import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative, dirname, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
// The base is READ from astro.config.mjs, never restated here. A hardcoded copy
// failed any legitimate base change at check 3 with 56 checks never run — a gate
// that cannot be run against a differently-based build cannot verify a migration.
const config = (await import(resolve(root, 'astro.config.mjs'))).default;
const base = config.base.endsWith('/') ? config.base : `${config.base}/`;
const site = (config.site ?? '').replace(/\/$/, '');
assert.ok(site, 'astro.config.mjs must set `site` — every canonical, sitemap URL and OG url derives from it');
assert.ok(base.startsWith('/') && base.endsWith('/'), `base must be a rooted, slash-terminated path (got ${base})`);
const read = name => readFileSync(resolve(root, name), 'utf8');
const routes = [
  ['index.html', 'index', 'Gwill Chijioke — Web Design, Development & SEO', 'I design. I build. I make it rank.'],
  ['about/index.html', 'about', 'About — Gwill Chijioke', "I'm Gwill — a web developer who obsesses over performance, design and search rankings."],
  ['services/index.html', 'services', 'Services — Gwill Chijioke', 'What I build. What it costs.'],
  ['work/index.html', 'work', 'Selected Work — Gwill Chijioke', 'Projects I\u2019ve built and results I\u2019ve earned.'],
  ['work/portfolio/index.html', 'work/portfolio', 'Portfolio Case Study — Gwill Chijioke', 'This portfolio site', 'src/pages/work/[slug].astro'],
  ['work/androidscroll/index.html', 'work/androidscroll', 'AndroidScroll Case Study — Gwill Chijioke', 'AndroidScroll', 'src/pages/work/[slug].astro'],
  ['work/finance/index.html', 'work/finance', 'Finance Case Study — Gwill Chijioke', 'Finance blog', 'src/pages/work/[slug].astro'],
  ['contact/index.html', 'contact', 'Contact — Gwill Chijioke', "Let's talk."],
  ['404.html', '404', '404 — Page not found — Gwill Chijioke', "404 — This page doesn't exist."],
  ['privacy/index.html', 'privacy', 'Privacy — Gwill Chijioke', 'Privacy Policy'],
  ['terms/index.html', 'terms', 'Terms — Gwill Chijioke', 'Terms & Conditions'],
];
const srcOf = ([file, name, , , src]) => src ?? `src/pages/${name}.astro`;
const part = (html, tag) => {
  const match = html.match(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`));
  assert.ok(match, `${tag} exists`);
  return match[0];
};
// Assertions compare RENDERED TEXT, so every apostrophe entity must decode to
// the same character the plain form yields. Without &rsquo; here, teaching the
// site to use one consistent curly apostrophe would "fail" a gate that is only
// looking at the raw entity rather than what the reader sees.
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;|&rsquo;|&#8217;/g, "'").replace(/\s+/g, ' ').trim();
let checks = 0;
function check(name, fn) { fn(); checks++; console.log(`PASS ${name}`); }
const files = dir => readdirSync(dir).flatMap(name => {
  const path = resolve(dir, name);
  return statSync(path).isDirectory() ? files(path) : [path];
});
check('exactly eleven generated HTML pages', () => {
  assert.deepEqual(files(dist).filter(p => p.endsWith('.html')).map(p => relative(dist, p)).sort(), routes.map(r => r[0]).sort());
});
const pages = new Map(routes.map(([file, name]) => [name, read(`dist/${file}`)]));
const home = pages.get('index');

check('CSP ships, covers every inline script, and allows no unhashed one', () => {
  // A hash-based CSP is only a control if it cannot silently drift out of sync
  // with the scripts it permits. Editing any inline script changes its sha256 and
  // the script then fails the CSP at runtime — a silent JS outage on the live
  // site. This check exists so that drift fails the BUILD instead.
  // It also asserts non-vacuity: the declared set must be non-empty and must
  // equal the emitted set exactly (no stale allowances, no unlisted scripts).
  const cryptoHash = (body) => `sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}`;

  const layout = read('src/layouts/Layout.astro');
  const cspMeta = layout.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(cspMeta, 'Layout.astro ships a meta Content-Security-Policy');
  const policy = cspMeta[1];

  // The CSP must actually constrain scripts — not a permissive placeholder.
  assert.match(policy, /default-src 'none'/, 'default-src is none (deny by default)');
  assert.match(policy, /object-src 'none'/, 'object-src is none');
  assert.match(policy, /base-uri 'none'/, 'base-uri is none');
  assert.match(policy, /form-action 'none'/, 'form-action is none');
  const scriptSrc = policy.match(/script-src([^;]*);/);
  assert.ok(scriptSrc, 'script-src directive present');
  const declared = new Set([...scriptSrc[1].matchAll(/'(sha256-[A-Za-z0-9+/=]+)'/g)].map(m => m[1]));
  assert.equal(scriptSrc[1].includes("'unsafe-inline'"), false, "script-src must NOT allow 'unsafe-inline'");
  assert.equal(scriptSrc[1].includes("'unsafe-eval'"), false, "script-src must NOT allow 'unsafe-eval'");
  assert.ok(declared.size > 0, 'script-src declares at least one hash (non-vacuous)');

  // Recompute every executable inline script hash from the BUILT pages.
  const emitted = new Set();
  const scriptRe = /<script([^>]*)>([\s\S]*?)<\/script>/g;
  for (const [name, html] of pages) {
    let m;
    scriptRe.lastIndex = 0;
    while ((m = scriptRe.exec(html)) !== null) {
      const attrs = m[1];
      if (attrs.includes('application/ld+json')) continue;          // data block, not executed
      assert.equal(/src=/.test(attrs), false, `${name}: no external script to hash`);
      emitted.add(cryptoHash(m[2]));
    }
  }
  assert.ok(emitted.size > 0, 'built pages emit at least one inline script (non-vacuous)');

  const stale = [...declared].filter(h => !emitted.has(h));
  const unlisted = [...emitted].filter(h => !declared.has(h));
  assert.deepEqual(stale, [], `no stale hash in the CSP (a stale hash means an inline script was edited without updating the CSP)`);
  assert.deepEqual(unlisted, [], `every emitted inline script is hashed in the CSP (an unlisted one is BLOCKED at runtime)`);

  // The policy must reach every built page, not just source.
  for (const [name, html] of pages) {
    assert.ok(html.includes('Content-Security-Policy'), `${name}: built page carries the CSP meta`);
    assert.ok(html.includes("default-src 'none'"), `${name}: built CSP is the shipped policy`);
  }
});


// Follow local resources, including references inside emitted stylesheets.
function assetPath(url, parent) {
  const clean = url.replace(/&amp;/g, '&').split(/[?#]/)[0];
  if (!clean || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(clean)) return null;
  if (/^(?:#|%23)/.test(clean)) return null; // SVG data-URI fragment (e.g. theme --noise url(%23noise))
  if (clean.startsWith('/')) {
    assert.ok(clean.startsWith(base), `asset respects staging base: ${url}`);
    return resolve(dist, decodeURIComponent(clean.slice(base.length)));
  }
  return resolve(dirname(parent), decodeURIComponent(clean));
}
function verifyAsset(url, parent, seen) {
  const path = assetPath(url, parent);
  if (!path) return;
  // Containment via path.relative, not a string prefix: on Windows resolve()
  // yields `C:\repo\dist\x` and the old `${dist}/` prefix test failed EVERY
  // asset. A relative path that starts with '..' is the only real escape.
  const rel = relative(dist, path);
  assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel), `resource stays inside dist: ${url}`);
  assert.ok(existsSync(path) && statSync(path).isFile(), `asset exists: ${url}`);
  if (seen.has(path)) return;
  seen.add(path);
  if (path.endsWith('.css')) verifyCSS(readFileSync(path, 'utf8'), path, seen);
}
function verifyCSS(css, parent, seen) {
  for (const m of css.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/g)) verifyAsset(m[1], parent, seen);
  for (const m of css.matchAll(/@import\s+["']([^"']+)["']/g)) verifyAsset(m[1], parent, seen);
}
for (const route of routes) {
  const [file, name, title, heading] = route;
  const html = pages.get(name);
  check(`${name}: Layout, shared header/footer byte equality`, () => {
    assert.match(read(srcOf(route)), /import Layout from ['"](?:\.\.\/)+layouts\/Layout\.astro['"]/);
    for (const tag of ['header', 'footer']) assert.equal(part(html, tag), part(home, tag));
    assert.match(part(html, 'header'), /class="wordmark"/);
    for (const route of ['about', 'work', 'services']) assert.ok(part(html, 'header').includes(`href="${base}${route}/"`));
    assert.match(html, /https:\/\/androidscroll\.com\/" target="_blank" rel="noopener noreferrer"/);
  });
  check(`${name}: exact title, one h1 and main landmark`, () => {
    assert.equal(text(part(html, 'title')), title);
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.equal(text(part(html, 'h1')), heading);
    if (name === 'privacy') {
      // 2026-12-01 security audit: the policy described analytics and hosting this
      // build does not have (self-hosted Matomo, "server in the EU", Cloudflare).
      // The copy is now truthful-staging. Pin the TRUE statements, and pin the
      // false ones as ABSENT so the old text cannot quietly return.
      for (const s of ['This build of the site runs no analytics of any kind.', 'served by <strong>GitHub Pages</strong>', 'This site sets no cookies', 'Changes to this policy', 'Last updated: December 1, 2026']) assert.ok(html.includes(s), `privacy copy is truthful: ${s}`);
      for (const s of ['hosted on a server in the EU', 'Matomo runs without cookies on this site.', 'automatically purged after 12 months', 'Traffic is served through Cloudflare']) assert.equal(html.includes(s), false, `privacy copy must not reassert the retracted claim: ${s}`);
      for (const id of ['analytics', 'retention', 'contact-form', 'hosting', 'cookies', 'rights', 'changes', 'contact']) assert.ok(html.includes(`id="${id}"`), `privacy section #${id}`);
    }
    if (name === 'terms') {
      for (const s of ['By using gwillchijioke.com you agree', 'A contract exists only when a written proposal has been accepted', 'governed by the laws of the Federal Republic of Nigeria', 'These terms may be updated at any time', 'mailto:hi@gwillchijioke.com']) assert.ok(html.includes(s), `terms theme copy: ${s}`);
      for (const id of ['site-content', 'services', 'payment', 'revisions', 'ip', 'liability', 'law', 'changes', 'contact']) assert.ok(html.includes(`id="${id}"`), `terms section #${id}`);
    }
    assert.equal((html.match(/<main\b/g) || []).length, 1);
    assert.match(html, /<main id="main" tabindex="-1"/);
    if (name !== 'index') assert.doesNotMatch(part(html, 'main'), /id="hero-title"/);
    assert.doesNotMatch(html, /100(?:&nbsp;|\s)*PSI/i);
  });
  check(`${name}: noindex, fixed light and referenced assets`, () => {
    assert.match(html, /name="robots" content="noindex,nofollow"/);
    assert.match(html, /name="color-scheme" content="light"/);
    const seen = new Set();
    const parent = resolve(dist, file);
    for (const m of html.matchAll(/<(?:script|img|source|video|audio|iframe|input)\b[^>]*\bsrc="([^"]+)"/g)) verifyAsset(m[1], parent, seen);
    for (const m of html.matchAll(/<link\b[^>]*\bhref="([^"]+)"/g)) verifyAsset(m[1], parent, seen);
    for (const m of html.matchAll(/\bposter="([^"]+)"/g)) verifyAsset(m[1], parent, seen);
    for (const m of html.matchAll(/\bsrcset="([^"]+)"/g)) for (const item of m[1].split(',')) verifyAsset(item.trim().split(/\s+/)[0], parent, seen);
    verifyCSS(html, parent, seen);
    assert.ok(seen.size >= 4, 'fonts and stylesheet references exist');
    for (const weight of [400, 700, 800]) assert.match(html, new RegExp(`jetbrains-mono-latin-${weight}-normal\\.woff2`));
    const css = [...seen].filter(p => p.endsWith('.css')).map(p => readFileSync(p, 'utf8')).join('\n') + html;
    assert.match(css, /color-scheme:\s*light/);
    assert.doesNotMatch(css, /prefers-color-scheme|color-scheme:\s*(?:dark|light dark)/);
  });
}
check('no draft warning boxes site-wide; service scope intact', () => {
  for (const name of ['index', 'about', 'services', 'work', 'work/portfolio', 'work/androidscroll', 'work/finance', 'contact', 'privacy', 'terms', '404']) assert.doesNotMatch(pages.get(name), /draft/i);
  for (const name of ['about', 'services', 'work', 'contact', 'privacy', 'terms']) assert.doesNotMatch(part(pages.get(name), 'main'), /draft-notice|honest-notice/);
  const services = part(pages.get('services'), 'main');
  for (const name of ['Web Development', 'Web Design', 'SEO', 'Tech Consulting']) assert.ok(services.includes(name));
  assert.equal((services.match(/<details\b/g) || []).length, 4);
  // The label is now the unified "Get a quote" (2026-12-04 design audit, F2:
  // seven labels for one destination). The old count of 4 was only counting
  // the literal "Get a Quote" — the other spellings ("Get Started", "Get in
  // Touch") hid three more quote CTAs and one price-row CTA. Unifying the
  // label made the true intent visible: 4 service rows + 3 packages + 1
  // from-₦850,000 row = 8.
  assert.equal((services.match(/Get a quote/g) || []).length, 8);
  assert.match(text(services), /Not sure which package fits\?/);
  assert.match(text(services), /Start a project/);
});
check('advisory prices carry their unit: both rows are hourly', () => {
  // King order (2026-11-30): "add /hr at the back of the 30k". Before this the
  // advisory list mixed units — One-time Consultation read ₦30,000 while the
  // Hourly Rate row beneath it read ₦25,000/hr.
  //
  // This exists because v0.14.28 shipped with NO gate assertion on the price at
  // all: stripping '/hr' from both src and dist still passed 46/46 (found by the
  // 2026-12-01 verification lens). A release whose only change is a string in
  // the served HTML must have that string pinned, or "46/46" is decoration.
  //
  // Naira is U+20A6. Spell it as an escape so a re-encoded file cannot make this
  // assertion quietly stop matching the character it means to match.
  const NGN = '\\u20A6';
  const svcSrc = read('src/pages/services.astro');
  const builtSvc = pages.get('services');
  for (const [label, html] of [['source', svcSrc], ['built', builtSvc]]) {
    const prices = [...html.matchAll(/class="consulting-item-price">([^<]*)</g)].map(m => m[1].trim());
    assert.equal(prices.length, 2, `${label}: exactly two advisory prices`);
    assert.deepEqual(prices, [`${'₦'}30,000/hr`, `${'₦'}25,000/hr`], `${label}: advisory prices are ₦30,000/hr and ₦25,000/hr`);
    for (const price of prices) assert.match(price, /₦[\d,]+\/hr$/, `${label}: ${price} carries a naira sign and an /hr unit`);
    // A bare price would mean one row lost its unit and the column ragged again.
    assert.doesNotMatch(html, new RegExp(`class="consulting-item-price">${NGN}[\\d,]+<`), `${label}: no advisory price is missing its /hr unit`);
  }
});
check('services list: no double border at the outer edges', () => {
  // King verdict (2026-11-30 screenshot): the list showed a rule above 01 and
  // a rule below 04 that duplicated the section edges — a double border.
  // The list now draws exactly one rule per gap: no top rule on 01, and no
  // bottom rule on 04 (the packages section already carries its own top edge).
  const svcSrc = read('src/pages/services.astro');
  assert.doesNotMatch(svcSrc, /\.service-item:first-child\s*\{[^}]*border-top/, 'item 01 must not draw its own top border');
  assert.match(svcSrc, /\.service-item:last-child\s*\{[^}]*border-bottom:0/, 'item 04 must not draw its own bottom border');
  const svcCss = pages.get('services');
  assert.doesNotMatch(svcCss, /\.service-item:first-child\{[^}]*border-top/, 'built page drops the :first-child top rule');
  assert.match(svcCss, /\.service-item:last-child\{border-bottom:0\}|\.service-item:last-child\{[^}]*border-bottom:0/, 'built page drops the last item bottom rule');
  // The three inner gaps must still be ruled.
  assert.match(svcCss, /\.service-item\{border-bottom:1px solid var\(--border\)\}/, 'inner gaps keep a single rule');
  // Removing the outer rules left the section's padding as bare strips at both
  // ends of the list: 87 CSS px below item 04 (the overview's bottom padding had
  // been pairing with item 04's bottom rule) and 87 CSS px above item 01 (hero
  // bottom padding + overview top padding + trigger top padding). The trigger's
  // own 32px is the item rhythm the list uses internally, so the SECTION must
  // contribute no padding at all — `padding-block:0` — and the packages section
  // supplies its own top edge.
  //
  // Each assertion below is EXACT, not a substring. An earlier version matched
  // /padding-block:0/ and a planted `.services-overview{...padding-block:0;padding-block:48px}`
  // still passed 46/46, because the first declaration satisfied the match while
  // the second (the live one) won the cascade. Pin the whole declaration list.
  const overviewRule = (css) => css.match(/\.services-overview\{([^}]*)\}/);
  const srcRule = overviewRule(svcSrc);
  const builtRule = overviewRule(svcCss);
  assert.ok(srcRule, 'source carries the .services-overview rule');
  assert.ok(builtRule, 'built page carries the .services-overview rule');
  for (const [label, decls] of [['source', srcRule[1]], ['built', builtRule[1]]]) {
    assert.equal((decls.match(/padding-block/g) || []).length, 1, `${label}: exactly one padding-block, no dead declaration`);
    assert.match(decls, /(?:^|;)padding-block:0(?:;|$)/, `${label}: the one padding-block is 0`);
    assert.doesNotMatch(decls, /padding-block:(?!0(?:;|$))/, `${label}: no non-zero padding-block`);
    assert.doesNotMatch(decls, /padding-bottom:(?!0(?:;|$))/, `${label}: no non-zero padding-bottom`);
  }
  // The minified build emits the resolved cascade, so this is the form a
  // regression would actually take — and it must be rejected.
  assert.doesNotMatch(svcCss, /\.services-overview\{[^}]*padding-block:clamp\(/, 'built page drops the overview section padding');
});
check('three real work cards link to case studies; no placeholders anywhere', () => {
  for (const [page, scope] of [['work', part(pages.get('work'), 'main')], ['index', part(pages.get('index'), 'main')]]) {
    assert.equal((scope.match(/class="work-card"/g) || []).length, 3, `${page}: three cards`);
    assert.doesNotMatch(text(scope), /unnamed placeholder/);
    for (const slug of ['portfolio', 'androidscroll', 'finance']) {
      assert.ok(scope.includes(`href="${base}work/${slug}/"`), `${page}: links to ${slug}`);
    }
    assert.equal((scope.match(/Read the case study/g) || []).length, 3, `${page}: three case-study CTAs`);
  }
  const work = part(pages.get('work'), 'main');
  for (const name of ['This portfolio site', 'AndroidScroll', 'Finance blog']) assert.ok(text(work).includes(name), `work card: ${name}`);
  assert.match(text(work), /Coming soon/);
});
check('case-study nav cycles 1-2-3-1 with All Projects center', () => {
  const cycle = { 'work/portfolio': ['work/finance', 'work/androidscroll'], 'work/androidscroll': ['work/portfolio', 'work/finance'], 'work/finance': ['work/androidscroll', 'work/portfolio'] };
  for (const [name, [prev, next]] of Object.entries(cycle)) {
    const main = part(pages.get(name), 'main');
    const nav = main.match(/<nav class="case-nav"[^>]*>[\s\S]*?<\/nav>/)?.[0];
    assert.ok(nav, `${name}: case-nav exists`);
    assert.match(nav, /aria-label="Project navigation"/);
    assert.match(nav, /Continue exploring/);
    assert.ok(nav.includes(`href="${base}${prev}/"`), `${name}: prev ${prev}`);
    assert.ok(nav.includes(`href="${base}${next}/"`), `${name}: next ${next}`);
    assert.ok(nav.includes(`href="${base}work/"`), `${name}: All Projects`);
    assert.match(nav, /Previous project/);
    assert.match(nav, /Next project/);
    assert.match(nav, /All Projects/);
    for (const section of ['problem-heading', 'solution-heading', 'result-heading']) assert.ok(main.includes(`id="${section}"`), `${name}: #${section}`);
    assert.ok(main.includes(`href="${base}contact/"`), `${name}: CTA to contact`);
  }
  const finance = part(pages.get('work/finance'), 'main');
  assert.match(text(finance), /Early days/);
  assert.doesNotMatch(finance, /Built with/);
});
check('contact preview cannot submit; real email fallback', () => {
  const contact = part(pages.get('contact'), 'main');
  assert.match(contact, /<fieldset disabled/);
  assert.doesNotMatch(contact, /<form\b/);
  assert.match(contact, /href="mailto:hi@gwillchijioke.com"/);
  assert.match(text(contact), /Availability has not been confirmed/);
  for (const field of ['name', 'email', 'project-type', 'budget', 'message']) assert.ok(contact.includes(`id="contact-${field}"`));
  assert.match(contact, /<button[^>]*type="button"[^>]*disabled/);
  assert.match(read('src/pages/contact.astro'), /\.form-textarea\{resize:vertical;max-width:100%;min-height:140px/);
});
check('404 motif and real recovery routes', () => {
  const error = part(pages.get('404'), 'main');
  assert.match(error, /&lt;!-- page not found --&gt;/);
  for (const route of ['work', 'services', 'about', 'contact']) assert.ok(error.includes(`href="${base}${route}/"`));
  assert.ok(error.includes(`href="${base}"`));
  assert.match(text(error), /Go Back/);
  assert.match(text(error), /Go Home/);
});
check('shared navigation reaches all draft routes without scope interception', () => {
  assert.doesNotMatch(home, /data-scope="/);
  assert.doesNotMatch(home, /tech\.gwillchijioke\.com/);
  assert.doesNotMatch(home, /Tech Blog/);
  assert.doesNotMatch(part(home, 'footer'), /not available|leg one/);
  assert.ok(part(home, 'header').includes(`href="${base}contact/"`));
  assert.ok(home.includes('>04</span>Finance Blog'), 'drawer 04 is Finance Blog');
  assert.ok(home.includes('>05</span>Android Blog'), 'drawer 05 is Android Blog');
  assert.ok(home.includes('https://finance.gwillchijioke.com'), 'finance blog linked');
  assert.ok(home.includes('id="finance-heading"'), 'finance preview section present');
  assert.ok(home.includes('id="blog-heading"'), 'android preview section present');
  assert.equal((home.match(/class="post-card"/g) || []).length, 4, 'three live android cards + one finance hold card');
  assert.ok(home.includes('https://androidscroll.com/'), 'android cards link out');
  for (const name of ['mobile-nav', 'no-js-nav']) {
    const nav = home.match(new RegExp(`<nav class="${name}"[^>]*>[\\s\\S]*?</nav>`))?.[0];
    assert.ok(nav, `${name} exists`);
    for (const route of ['about', 'work', 'services', 'contact']) assert.ok(nav.includes(`href="${base}${route}/"`));
  }
});
check('homepage android island: RSS feed, fetch-FIRST, single-sourced feed URL', () => {
  const src = read('src/pages/index.astro');
  assert.ok(src.includes('id="android-grid"'), 'android grid has island mount id');
  // 2026-12-02 portability audit: the build-time fetch is gone, so the URL is
  // single-sourced in frontmatter and injected into the island by define:vars.
  // The old `ANDROID_FEED_URL` literal no longer exists, on purpose.
  assert.match(src, /const ANDROID_FEED = 'https:\/\/androidscroll\.com\/rss\.xml';/, 'frontmatter feed constant points at /rss.xml');
  assert.match(src, /const ALLOWED_FEED_HOST = 'androidscroll\.com';/, 'frontmatter host constant is single-sourced');
  assert.match(src, /<script is:inline(?: type="module")? define:vars=\{\{ ANDROID_FEED, ALLOWED_FEED_HOST \}\}>/, 'the island receives both constants via define:vars');
  // Neither literal may be restated inside the island: that is what made the
  // old "repoint in one line" claim false.
  const island = src.slice(src.replace(/<script is:inline(?: type="module")? define:vars/,'<script is:inline define:vars').indexOf('<script is:inline define:vars'));
  assert.equal(island.includes("'https://androidscroll.com/rss.xml'"), false, 'island does not restate the feed URL');
  assert.ok(!src.includes('wp-json'), 'the 403-blocked WP REST API is gone from the source');
  // FETCH-FIRST: the island must fetch on every load without serving a stale
  // cache ahead of the network answer.
  assert.ok(!src.includes('CACHE_TTL'), 'the ~1hr stale-first localStorage TTL is gone');
  assert.ok(!/localStorage/.test(src), 'no localStorage read/write path remains in the island');
  assert.match(src, /function fetchLive\(\)\{try\{[\s\S]{0,400}?fetch\(ANDROID_FEED/, 'fetchLive fetches immediately — no cached render before the network');
  // And the client half of the timeout story: the same guard the build side has.
  assert.match(src, /signal:AbortSignal\.timeout\(8000\)/, 'client fetch has an 8s abort, like the build side');
  assert.match(src, /cache:'no-store'/, 'the fetch bypasses the HTTP cache so every refresh is fresh');
  // RSS parsed from the live response, in the client island.
  assert.match(src, /parseRss\(xml\)/, 'island parses RSS items client-side');
  assert.match(src, /getElementsByTagName\('item'\)/, 'island reads RSS <item> nodes');
  // Silent failure preserved; build-time cards are the no-JS/offline fallback.
  assert.match(src, /built-in cards stay silently/, 'fetch failure keeps fallback silently');
  // PageSpeed: the island must never block LCP (lazy trigger + lazy dns-prefetch).
  assert.match(src, /IntersectionObserver/, 'lazy intersection trigger present');
  assert.match(src, /rootMargin:'800px'/, 'lazy rootMargin preserved');
  assert.match(src, /requestIdleCallback/, 'idle fallback present');
  assert.match(src, /8000/, '8s safety kick present');
  assert.match(src, /data-android-dns/, 'dns-prefetch injected lazily, not at parse time');
  // Safety: no innerHTML construction from feed data.
  assert.match(src, /textContent/, 'island renders via textContent (no innerHTML injection)');
  assert.ok(home.includes('id="android-grid"'), 'built homepage carries the island mount');
  assert.ok(home.includes('const ANDROID_FEED = '), 'built homepage ships the define:vars constant');
  assert.ok(home.includes('const ALLOWED_FEED_HOST = '), 'built homepage ships the host constant');
  assert.equal((home.match(/class="post-card"/g) || []).length, 4, 'build-time fallback cards intact (3 android + 1 finance)');
});
check('feed links are allowlisted: https + androidscroll.com only, both paths', () => {
  // 2026-12-01 security audit, MEDIUM: the feed's <link> became an anchor href
  // with no scheme or host check, in BOTH the build-time parser and the runtime
  // island. A poisoned feed could render an arbitrary-destination card in the
  // site's own styling (proven: https://evil-phish.example/prize rendered as a
  // normal post card). javascript: was also accepted — inert only because the
  // anchors carry target=_blank rel=noopener, which is an attribute, not a
  // security boundary anyone should rely on.
  //
  // This check proves the allowlist is PRESENT and that BOTH paths use it. It
  // cannot run the browser, so it asserts the code shape; the behavioural proof
  // (hostile feed blocked end to end) is recorded in the audit report.
  const src = read('src/pages/index.astro');

  // 1. The build-time parser is gone with the build-time fetch (2026-12-02
  //    portability audit). The island's guard is now the ONLY path that turns a
  //    feed <link> into an href, so it is asserted directly and its behaviour
  //    is unchanged: https only, on androidscroll.com or a subdomain.
  // 2. The runtime island must validate AFTER decoding (an entity-encoded
  //    `&#x6a;avascript:` only becomes `javascript:` once decode() has run).
  const island = src.slice(src.replace(/<script is:inline(?: type="module")? define:vars/,'<script is:inline define:vars').indexOf('<script is:inline define:vars'));
  assert.ok(island.length > 1000, 'island script located');
  assert.match(island, /new URL\(String\(raw\)\.trim\(\)\)/, 'island re-implements the URL parse');
  assert.match(island, /u\.protocol!=='https:'/, 'island rejects non-https');
  assert.match(island, /u\.hostname!==ALLOWED_FEED_HOST/, 'island rejects foreign hosts');
  assert.match(island, /endsWith\('\.'\+ALLOWED_FEED_HOST\)/, 'island accepts only androidscroll subdomains');
  assert.match(island, /\}\)\(decode\(/, 'island validates the DECODED link, closing the entity bypass');

  // 3. The host allowlist must be single-sourced, not a second literal that can
  //    drift from the frontmatter constant the build ships.
  assert.equal(island.includes("'androidscroll.com'"), false, 'island does not hardcode the host a second time');

  // 4. The old unguarded assignment must be gone.
  assert.equal(island.includes("var link=decode((it.getElementsByTagName('link')[0]||{}).textContent||'').trim();"), false, 'the unguarded decode-only link assignment is gone');

  // 5. Build-time cards come from the feed and must be https on the allowed host.
  //    Scope tightly to the android grid's own markup (it ends at the section's
  //    closing </section>); the adjacent finance block is a separate hardcoded
  //    card with its own host, not feed data. A fixed-width window was tried first
  //    and silently swallowed the next section — do not reintroduce that.
  const gridStart = home.indexOf('id="android-grid"');
  const gridEnd = home.indexOf('</section>', gridStart);
  assert.ok(gridStart > -1 && gridEnd > gridStart, 'the android grid is bounded by its own section');
  const feedGrid = home.slice(gridStart, gridEnd);
  const feedCards = [...feedGrid.matchAll(/<a href="([^"]+)" class="post-card"/g)].map(m => m[1]);
  assert.ok(feedCards.length >= 1, 'the android grid renders at least one build-time card');
  for (const href of feedCards) {
    assert.match(href, /^https:\/\/androidscroll\.com\//, `feed card href is https on androidscroll.com: ${href}`);
  }
});
check('pagespeed: no unused parse-time preconnect, lazy island dns-prefetch', () => {
  for (const [file, name] of routes) {
    assert.ok(!pages.get(name).includes('<link rel="preconnect"'), `${name}: no parse-time preconnect`);
    assert.ok(!pages.get(name).includes('<link rel="dns-prefetch"'), `${name}: no parse-time dns-prefetch`);
  }
  const src = read('src/pages/index.astro');
  assert.ok(!src.includes('preconnect='), 'no preconnect prop passed to Layout');
  assert.match(src, /data-android-dns/, 'island injects lazy dns-prefetch when the fetch starts');
  assert.match(src, /querySelector\('link\[data-android-dns\]'\)/, 'lazy dns-prefetch injected once');
  assert.ok(home.includes('data-android-dns'), 'built homepage ships the lazy dns-prefetch injector');
});
check('footer performs shimmer: original gradient-text animation', () => {
  const layout = read('src/layouts/Layout.astro');
  assert.ok(!layout.includes('shimmer-sweep'), 'composited sweep rewrite gone');
  assert.ok(!layout.includes('em::after'), 'no pseudo-element sweep on the shimmer');
  assert.match(layout, /animation:shimmer 7s linear infinite/, 'original shimmer animation restored');
  assert.match(layout, /@keyframes shimmer\{0%\{background-position:200% center\}100%/, 'original background-position keyframes restored');
  assert.ok(home.includes('@keyframes shimmer'), 'built homepage ships the original shimmer keyframes');
});
check('copy tells the truth about the work archive', () => {
  // 2026-12-01 cleanup audit: the footer read "Case studies still pending." on all
  // 11 pages while /work/ marked TWO case studies live and one "Coming soon" — the
  // site contradicted itself in prose, and had done since ~v0.14.5. This pins the
  // footer copy and cross-checks it against the archive it describes, so the two
  // cannot drift apart again.
  const layout = read('src/layouts/Layout.astro');
  assert.equal(layout.includes('Case studies still pending'), false, 'the stale footer claim is gone from source');
  for (const [file, name] of routes) {
    const html = pages.get(name);
    assert.equal(html.includes('Case studies still pending'), false, `${name}: built page does not carry the stale claim`);
    assert.ok(html.includes('class="footer-tagline"'), `${name}: footer tagline present`);
  }
  // The archive's own status must be what the footer implies: at least one live.
  const work = pages.get('work');
  assert.ok(work.includes('case-study-status--live'), 'the work archive really does have live case studies');
  assert.ok(work.includes('Case study live.'), 'the live status text is present');
});
check('no frozen third-party metrics in prose or stats', () => {
  // 2026-12-01 cleanup audit, the sharpest finding of the leg. Two figures about
  // AndroidScroll had rotted: the about page said "wrote 200 posts" — which
  // docs/CASE-STUDY-BRIEFS.md EXPLICITLY forbids ("contradicted by the live site;
  // 200 is the stated Dec-2026 goal — do NOT use it") — and the case study shipped
  // a stats grid of 16 guides / 54 comments / 37.7k words, frozen from a 2026-09-18
  // brief. By 2026-12-01 the live publication read 127 long guides, 56 comments,
  // 236.1k words. A static number describing someone else's live site is a claim
  // that rots; this asserts none is re-introduced.
  const SITE_WIDE = [
    [/\b200 posts\b/, '"200 posts" (forbidden by the case-study brief — 200 is a Dec-2026 goal, not a count)'],
    [/\b16 guides\b/, 'the frozen "16 guides" figure'],
    [/\b54 comments\b/, 'the frozen "54 comments" figure'],
    [/37\.7k/, 'the frozen "37.7k words" figure'],
  ];
  // Check the CLAIMS, not the comments explaining why they were removed: strip
  // // and /* */ comments from the source before testing, so the explanatory note
  // recording the old numbers does not trip the rule that forbids them.
  const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/.*$/gm, ' ');
  for (const rel of ['src/pages/about.astro', 'src/data/work.ts', 'src/pages/work/[slug].astro']) {
    const src = stripComments(read(rel));
    for (const [re, what] of SITE_WIDE) {
      assert.equal(re.test(src), false, `${rel}: ${what} must not return`);
    }
  }
  for (const [file, name] of routes) {
    const html = pages.get(name);
    for (const [re, what] of SITE_WIDE) {
      assert.equal(re.test(html), false, `${name}: built page must not carry ${what}`);
    }
  }
  // The one durable fact is still stated, so the section is not silently emptied.
  const ac = pages.get('work/androidscroll');
  assert.ok(ac.includes('Publishing since'), 'the AndroidScroll case study still states its durable fact (2019)');
  assert.ok(ac.includes('case-results-grid'), 'the results grid still renders');
  // Rendered-output half: the figures could also return as STAT CARDS, where the
  // digits and the label are separate elements (`<span class="case-result-number">
  // 16<span></span></span><span class="case-result-label">Published guides</span>`)
  // and no plain-text "16 guides" ever appears. Assert on the label text instead —
  // that is what makes a count a claim.
  const forbiddenLabels = ['Published guides', 'Reader comments', 'Words published'];
  for (const label of forbiddenLabels) {
    assert.equal(ac.includes(`case-result-label">${label}`), false, `AndroidScroll case study must not re-add a frozen "${label}" stat card`);
  }
});
check('local link targets and fragments exist', () => {
  for (const [file, name] of routes) {
    for (const m of pages.get(name).matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
      const href = m[1];
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) continue;
      const target = new URL(href, `https://staging.invalid${base}${file}`);
      assert.ok(target.pathname.startsWith(base), `${name}: staging base ${href}`);
      let path = resolve(dist, decodeURIComponent(target.pathname.slice(base.length)));
      if (existsSync(path) && statSync(path).isDirectory()) path = resolve(path, 'index.html');
      assert.ok(existsSync(path), `${name}: route exists ${href}`);
      if (target.hash) assert.ok(readFileSync(path, 'utf8').includes(`id="${decodeURIComponent(target.hash.slice(1))}"`), `${name}: fragment exists ${href}`);
    }
  }
});
check('legal smooth anchor glide: html smooth scroll + reduced-motion guard + sticky offset', () => {
  const layout = read('src/layouts/Layout.astro');
  assert.match(layout, /html\{scroll-behavior:smooth\}/, 'site-wide smooth anchor glide on html');
  assert.match(layout, /prefers-reduced-motion:reduce/, 'reduced-motion guard present');
  assert.match(layout, /scroll-behavior:auto!important/, 'reduced-motion kills smooth scroll');
  // The .legal-page block moved to src/styles/legal.css in v0.14.33 (it was
  // pasted identically into both pages). Assert the rule where it now lives,
  // AND assert both pages import that stylesheet — otherwise the extraction
  // could silently orphan one page's styles.
  const legalCss = read('src/styles/legal.css');
  assert.match(legalCss, /\.legal-block\{[^}]*scroll-margin-top:/, 'shared legal stylesheet carries the sticky-header offset');
  for (const src of ['src/pages/privacy.astro', 'src/pages/terms.astro']) {
    assert.match(read(src), /import '\.\.\/styles\/legal\.css'/, `${src}: imports the shared legal stylesheet`);
  }
  assert.ok(pages.get('privacy').includes('scroll-behavior:smooth'), 'built privacy page carries the smooth-scroll rule');
  assert.ok(pages.get('terms').includes('scroll-behavior:smooth'), 'built terms page carries the smooth-scroll rule');
  // The extraction must not have dropped the rule from the built pages either.
  for (const name of ['privacy', 'terms']) {
    assert.match(pages.get(name), /\.legal-block\{[^}]*scroll-margin-top:/, `${name}: built page carries the sticky-header offset`);
  }
});

check('claims the site cannot back are absent, and the gate can SEE them', () => {
  // The 2026-12-01 fingerprint audit found three public claims that shipped
  // while this gate was green, because it never read them. Each assertion below
  // is written to FAIL on the text that shipped before v0.14.33 — proven by
  // planting that text back and watching the gate go red (see the audit report).
  const about = pages.get('about');
  const contact = pages.get('contact');
  const privacy = pages.get('privacy');
  const services = read('src/pages/services.astro') + pages.get('services');

  // 1. An unverifiable PageSpeed score, stated as ACHIEVED on about.
  //    The old check only banned the literal /100\s*PSI/, which "100 on PageSpeed
  //    Insights mobile" evaded. Ban the claim, not one spelling of it.
  for (const [label, html] of [['about', about], ['services', pages.get('services')]]) {
    assert.doesNotMatch(html, /\b100\b[^.]{0,40}?PageSpeed Insights/i, `${label}: no achieved PageSpeed-100 score`);
    // A PageSpeed-100 figure is allowed ONLY as an explicit target. Split into
    // sentences and require "target" in the same sentence as the number —
    // services legitimately ships "PageSpeed 100 mobile score target".
    for (const sentence of html.replace(/<[^>]+>/g, ' ').split(/(?<=[.!?])\s+/)) {
      if (/PageSpeed/i.test(sentence) && /\b100\b/.test(sentence)) {
        assert.match(sentence, /target/i, `${label}: a PageSpeed 100 figure may only appear as a stated target — found: "${sentence.trim().slice(0, 120)}"`);
      }
    }
  }
  assert.match(about, /Speed measured on a real phone, not assumed/, 'about states the measurable claim instead of a score');

  // 2. About and Contact must not assert opposite availability.
  assert.doesNotMatch(about, /Available for projects/, 'about no longer asserts unconfirmed availability');
  assert.match(about, /Email for availability/, 'about defers availability to email, like contact');
  assert.match(contact, /Availability has not been confirmed/, 'contact keeps the honest line');

  // 3. The privacy TOC must not advertise the retracted analytics product while
  //    the body says there is no analytics. No check read TOC labels before.
  const toc = privacy.match(/<nav class="legal-toc"[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.ok(toc, 'privacy TOC exists');
  assert.doesNotMatch(toc, /Matomo/i, 'privacy TOC does not advertise Matomo');
  assert.match(privacy, /runs no analytics of any kind/, 'privacy body still states there is no analytics');

  // 4. No internal implementation note in a shipped meta description.
  for (const [label, src] of [['src', services], ['built', pages.get('services')]]) {
    assert.doesNotMatch(src, /honest accordion details/i, `${label}: no "honest accordion details" in the meta description`);
    assert.doesNotMatch(src, /Prices from the live theme/i, `${label}: no "live theme" internal jargon in public copy`);
  }

  // 5. The shared case-study CTA must not promise results on a page with none.
  const finance = pages.get('work/finance');
  assert.match(finance, /no results to report yet/, 'finance still reports no results');
  assert.doesNotMatch(finance, /Want results like this\?/, 'finance does not ask the reader to want results it lacks');
  assert.match(finance, /Want to build yours\?/, 'the shared CTA works whether or not the page has results');

  // 6. The contact preview helper must not claim a marking it does not use.
  assert.doesNotMatch(contact, /Required fields are marked/i, 'contact helper no longer makes a false claim about required markers');
  const contactSrc = read('src/pages/contact.astro');
  const marks = (contactSrc.match(/class="form-required"/g) || []).length;
  assert.equal(marks, 4, `all four required fields use the same asterisk marker (found ${marks})`);
  assert.match(contactSrc, /class="form-optional"/, 'the optional field is marked with the same family of marker');
});

check('copy is typographically consistent across the whole build', () => {
  // The audit found the same destination labelled "Start A Project" in the footer
  // and "Start a project" on /services/, and straight/curly apostrophes mixed in
  // headings while body copy was consistently curly. Both are asserted here.
  for (const [file, name] of routes) {
    const html = pages.get(name);
    assert.doesNotMatch(html, /Start A Project/, `${name}: no title-case "Start A Project"`);
    // A straight apostrophe between letters in rendered prose is the inconsistency.
    // (Attribute values and code are excluded because this only scans text nodes.)
    const body = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ')
      .replace(/<[^>]*>/g, ' ');
    const straight = body.match(/[A-Za-z]'[A-Za-z]/g) || [];
    assert.deepEqual(straight, [], `${name}: prose uses one apostrophe form (found straight: ${straight.join(', ')})`);
  }
  assert.match(pages.get('index'), /Start a project/, 'the sentence-case form is what ships');
});

check('case studies come from one route, not three index-sliced copies', () => {
  // The audit found three 13-line files differing only by studies[0|1|2]. They
  // are replaced by one dynamic route. Assert the shape, not just the outcome:
  // three copies could silently render the wrong study if `studies` reordered.
  const dyn = read('src/pages/work/[slug].astro');
  assert.match(dyn, /export function getStaticPaths\(\)/, 'the dynamic route declares its paths');
  assert.match(dyn, /params: \{ slug: study\.slug \}/, 'paths are keyed by the slug, not an array index');
  // Strip comments first: the file's own header explains the bug it replaced
  // and quotes "studies[0] / [1] / [2]", which is evidence, not an index.
  const dynCode = dyn.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/.*$/gm, ' ');
  assert.doesNotMatch(dynCode, /studies\[\d\]/, 'the route does not index into the studies array');
  for (const gone of ['portfolio', 'androidscroll', 'finance']) {
    assert.equal(existsSync(`src/pages/work/${gone}.astro`), false, `the ${gone} wrapper is gone`);
  }
  // Non-vacuity: all three routes are still BUILT, from that one file.
  for (const slug of ['portfolio', 'androidscroll', 'finance']) {
    const html = pages.get(`work/${slug}`);
    assert.ok(html, `${slug} still renders`);
    assert.match(html, /case-results-grid|case-result-note/, `${slug} still renders a Result section`);
  }
  // The exact titles must survive the refactor — they are per-study, not derived.
  assert.match(dyn, /Portfolio Case Study — Gwill Chijioke/, 'portfolio title is explicit');
  assert.match(dyn, /AndroidScroll Case Study — Gwill Chijioke/, 'androidscroll title is explicit');
  assert.match(dyn, /Finance Case Study — Gwill Chijioke/, 'finance title is explicit');
});

check('the same study renders the same frame URL on every page', () => {
  // The audit found the homepage hardcoding gwillchijioke.com/work/<slug> while
  // /work/ derived the host from liveUrl, so AndroidScroll read as two different
  // destinations on two pages. Both now call one frameUrl() in src/data/work.ts.
  const cardUrls = (html) => [...html.matchAll(/work-card__frame-url">([^<]*)</g)].map(m => m[1]);
  const homeUrls = new Set(cardUrls(pages.get('index')));
  const workUrls = new Set(cardUrls(pages.get('work')));
  assert.ok(homeUrls.size === 3, 'homepage renders three frame URLs');
  assert.deepEqual([...homeUrls].sort(), [...workUrls].sort(), 'homepage and /work/ show identical frame URLs');
  assert.ok(homeUrls.has('androidscroll.com'), 'the live project shows its real host');
  const src = read('src/data/work.ts');
  assert.match(src, /export function frameUrl/, 'frameUrl is a single exported source');
  assert.doesNotMatch(read('src/pages/work.astro'), /const frameUrl =/, '/work/ no longer carries a private copy');
});

check('no unreachable defensive code in the date formatters', () => {
  // The audit found two try/catch blocks that could never fire, because
  // new Date(x).toLocaleDateString() RETURNS the string "Invalid Date" instead of
  // throwing. Deleting the try/catch alone would have kept the bug; the fix tests
  // the parsed date. One formatter remains: the build-time one went with the
  // build-time fetch (2026-12-02 portability audit). The island's must keep the test.
  const src = read('src/pages/index.astro');
  assert.equal((src.match(/toLocaleDateString\('en-US'/g) || []).length, 1, 'the island date formatter is present');
  // Scope to the date formatters themselves: the island has OTHER catches
  // (decode) that legitimately return an empty string.
  const dateFormatters = [...src.matchAll(/^.*(?:function fmt).*$/gm)].map(m => m[0]);
  assert.equal(dateFormatters.length, 1, 'found the island date formatter');
  for (const fn of dateFormatters) {
    assert.doesNotMatch(fn, /catch/, 'no try/catch in a date formatter (it cannot throw)');
  }
  assert.match(src, /isNaN\(t\.getTime\(\)\)/, 'island tests the parsed date');
});

check('one legal stylesheet, imported by both legal pages', () => {
  const legalCss = read('src/styles/legal.css');
  assert.match(legalCss, /\.legal-page\{/, 'shared stylesheet defines the .legal-page root');
  for (const src of ['src/pages/privacy.astro', 'src/pages/terms.astro']) {
    const page = read(src);
    assert.match(page, /import '\.\.\/styles\/legal\.css'/, `${src}: imports the shared sheet`);
    // The page must NOT carry its own copy of the root token block any more.
    assert.doesNotMatch(page, /\.legal-page\{--bg:var\(--canvas\)/, `${src}: carries no private copy of the shared block`);
  }
  // Non-vacuity: the shared sheet is actually reaching the built pages.
  for (const name of ['privacy', 'terms']) {
    assert.match(pages.get(name), /\.legal-page\{--bg:var\(--canvas\)/, `${name}: built page ships the shared root block`);
  }
  // The self-referential no-op the audit found must not return in either place.
  assert.doesNotMatch(legalCss, /--purple:var\(--purple\)/, 'no self-referential --purple in the shared sheet');
});

check('no per-page token shadows a Layout global', () => {
  // services.astro re-declared --green with a darker value, shadowing the
  // site-wide #00c96e on that page only. It is a legitimate darker TEXT green,
  // so it now has its own name instead of hijacking the global one. The page
  // tokens moved to src/styles/tokens-page.css in the 2026-12-02 architecture
  // pass (finding N7), so the declarations are read from whichever file holds
  // them rather than assuming a location.
  const services = read('src/pages/services.astro');
  const tokenCss = read('src/styles/tokens-page.css');
  const svcTokens = services + tokenCss;
  assert.doesNotMatch(svcTokens, /--green:#00964e/, 'services no longer shadows --green');
  assert.match(svcTokens, /--green-text:#00964e/, 'the darker text green has its own name');
  assert.equal((svcTokens.match(/var\(--green-text\)/g) || []).length, 2, 'both checkmark consumers use the renamed token');
  // The page token block no longer re-declares Layout's --radius-sm either.
  assert.doesNotMatch(tokenCss, /--radius-sm:4px/, 'page tokens do not shadow the global --radius-sm');
  // And the global value is what services actually ships.
  assert.match(pages.get('services'), /--green:#00c96e/, 'services ships the site-wide --green');
});

// ---- deployment artefacts (2026-12-02 portability audit) --------------------
// sitemap/robots/manifest are generated from site+base now, but `public/` is
// copied verbatim, so before the fix these three silently kept the OLD origin
// while every built canonical moved. Proven blind: a garbage sitemap, a wrong
// start_url and `Allow: /` each left this gate at 58/58, exit 0. Each check
// below must FAIL on that planted input.
check('sitemap, robots and manifest all derive from the configured site + base', () => {
  const sitemap = read('dist/sitemap.xml');
  const robots = read('dist/robots.txt');
  const manifest = JSON.parse(read('dist/manifest.json'));

  // STAGING (2026-12-03). While the site is in staging posture the sitemap
  // endpoint returns a 404 body and robots.txt ALLOWS crawling — because a
  // `noindex` meta is only obeyed if the page is fetched, and `Disallow: /`
  // made every noindex unreadable to Googlebot. A sitemap listing ten URLs
  // under those pages was the site contradicting itself. These assertions pin
  // the CORRECTED posture, and each must fail if the old shape returns.
  // Staging is detected from the SOURCE SWITCH, not inferred from the output.
  // Inferring it from "zero <loc> entries" was a trap: a single planted URL made
  // the sitemap look like production and the check validated the wrong branch.
  // The switch is the ground truth, so it is read directly.
  const stagingSitemap = /const STAGING = true;/.test(read('src/pages/sitemap.xml.ts'));
  if (stagingSitemap) {
    // No <loc> may leak a staging URL to a crawler while noindex is on.
    assert.equal((sitemap.match(/<loc>/g) || []).length, 0, 'staging sitemap advertises zero URLs');
    assert.match(robots, /^Allow: \/\s*$/m, 'robots allows crawling so noindex can be read');
    assert.doesNotMatch(robots, /^Disallow: \/\s*$/m, 'robots does NOT block crawling (a block hides every noindex)');
    assert.doesNotMatch(robots, /^Sitemap:/m, 'robots does not advertise a sitemap in staging');
  } else {
    // Production shape: every loc absolute on the configured origin+base.
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    assert.equal(locs.length, routes.length - 1, 'sitemap lists every page except the 404');
    for (const loc of locs) {
      assert.ok(loc.startsWith(`${site}${base}`), `sitemap loc on configured origin+base: ${loc}`);
    }
    for (const [file, name] of routes) {
      if (name === '404') { assert.ok(!locs.some(l => l.endsWith('/404/') || l.endsWith('/404.html')), '404 is not in the sitemap'); continue; }
      const path = file === 'index.html' ? '' : file.replace(/index\.html$/, '');
      assert.ok(locs.includes(`${site}${base}${path}`), `sitemap includes ${name}`);
    }
    const sm = robots.match(/^Sitemap:\s*(\S+)\s*$/m);
    assert.ok(sm, 'robots.txt has a Sitemap line');
    assert.equal(sm[1], `${site}${base}sitemap.xml`, 'robots Sitemap line matches the generated sitemap URL');
  }
  // Every page must still say noindex while STAGING — the one control that
  // actually works now that crawling is permitted.
  for (const [name, html] of pages) {
    assert.match(html, /name="robots" content="noindex,nofollow"/, `${name}: noindex present`);
  }
  assert.match(robots, /^User-agent: \*\s*$/m, 'robots has a user-agent group');
  // The PWA start_url must be inside its scope, or an installed app opens to a 404.
  assert.equal(manifest.start_url, base, 'manifest start_url equals the configured base');
  assert.equal(manifest.scope, base, 'manifest scope equals the configured base (start_url must be inside it)');
  assert.ok(manifest.start_url.startsWith(manifest.scope), 'start_url is inside scope');
  // Icons the manifest promises must actually exist.
  for (const icon of manifest.icons) assert.ok(existsSync(resolve(dist, icon.src)), `manifest icon exists: ${icon.src}`);
});

check('sitemap and robots are generated, not hand-maintained copies in public/', () => {
  // The regression this guards: reintroducing a static public/sitemap.xml makes
  // the built file a verbatim copy again, and the origin drifts on the next move.
  for (const name of ['sitemap.xml', 'robots.txt', 'manifest.json']) {
    assert.equal(existsSync(resolve(root, 'public', name)), false, `public/${name} must not exist — it would shadow the generated one`);
    assert.ok(existsSync(resolve(root, 'src/pages', `${name}.ts`)), `src/pages/${name}.ts generates it`);
  }
});

check('staging switches are consistent — a half-cutover cannot ship', () => {
  // The switches that decide whether this site is indexable, asserted together
  // so a partial flip fails instead of shipping half-indexable.
  //
  // CORRECTED 2026-12-03: robots.txt must now ALLOW crawling. `Disallow: /` is a
  // crawl block, and it stops a crawler from fetching the page — which means it
  // never reads the `noindex` meta that is supposed to suppress the result. A
  // blocked URL found by a link can still be indexed, shown without a snippet.
  // The working control is noindex *with* crawling allowed, so that is what is
  // pinned here. Flipping noindex off while robots still blocked (or the reverse)
  // fails this check.
  for (const [name, html] of pages) {
    assert.match(html, /name="robots" content="noindex,nofollow"/, `${name}: staging robots meta`);
    assert.match(html, /name="deployment" content="GitHub Pages staging — not production"/, `${name}: staging deployment marker`);
  }
  assert.match(read('dist/robots.txt'), /^Allow: \/\s*$/m, 'robots.txt allows crawling so noindex is obeyed');
  assert.doesNotMatch(read('dist/robots.txt'), /^Disallow: \/\s*$/m, 'robots.txt does not block crawling');
  assert.match(read('dist/index.html'), /form-action 'none'/, 'CSP still blocks form posts (no backend exists)');
  // The switches must be driven by named constants, not scattered literals, so a
  // launch is one edit rather than several. Each carrier must be present.
  assert.match(read('src/layouts/Layout.astro'), /const STAGING = true;/, 'one named staging switch in Layout');
  assert.match(read('src/pages/robots.txt.ts'), /const STAGING = true;/, 'robots.txt.ts carries the switch');
  assert.match(read('src/pages/sitemap.xml.ts'), /const STAGING = true;/, 'sitemap.xml.ts carries the switch');
});

check('the homepage is hermetic — no third-party content baked in at build time', () => {
  // The portability audit proved offline and live builds produced DIFFERENT
  // index.html hashes because the page fetched androidscroll.com during build.
  // Pin the absence of that fetch, then pin the snapshot against an INDEPENDENT
  // expected list. Comparing source titles to built HTML (the earlier shape)
  // passes a coordinated title+link swap, because both sides move together —
  // reported by @builder and fixed here by not trusting source as its own oracle.
  const src = read('src/pages/index.astro');
  const frontmatter = src.slice(0, src.indexOf('\n---', 4));
  assert.doesNotMatch(frontmatter, /await\s+fetch\s*\(/, 'no top-level await fetch at build time');
  assert.doesNotMatch(frontmatter, /AbortSignal\.timeout/, 'the build-time network timeout is gone with the fetch');
  const html = read('dist/index.html');

  // Independent oracle: what the audit observed the homepage shipping on
  // 2026-12-02. If the snapshot is edited, this list must be edited with it —
  // deliberately, in a second place, which is the point.
  const expected = [
    ['Best Android Apps and Gear for Content Creators', 'https://androidscroll.com/best-android-apps-for-creators/'],
    ['Best Android Phones for Kids', 'https://androidscroll.com/best-android-phones-for-kids/'],
    ['Best Android Phones for Seniors', 'https://androidscroll.com/best-android-phones-for-seniors/'],
  ];
  for (const [title, link] of expected) {
    assert.ok(html.includes(title), `snapshot card title ships: ${title}`);
    assert.ok(html.includes(link), `snapshot card links to the verified permalink: ${link}`);
  }
  // Every server-rendered android card must be one of the three expected, so an
  // added or swapped card is caught even if the titles above are all present.
  // Cards are `<a …class="post-card"…>…</a>`, so slice the grid container and
  // split on the anchor open tag rather than regexing a greedy inner block.
  const gridStart = html.indexOf('id="android-grid"');
  const grid = html.slice(gridStart, html.indexOf('</section>', gridStart));
  const androidCards = grid.split('<a ').slice(1).map(s => s.slice(0, s.indexOf('</a>')));
  assert.equal(androidCards.length, 3, 'exactly three server-rendered android cards');
  for (const card of androidCards) {
    assert.ok(expected.some(([t, l]) => card.includes(t) && card.includes(l)), 'each card is an expected title+link pair, not a half-swapped one');
  }
  assert.ok(html.includes('androidscroll.com/rss.xml'), 'the runtime island still names the feed');
});

check('architecture: one Portrait, honest sizes, explicit modules, one token sheet', () => {
  // 2026-12-02 architecture audit. Each assertion below corresponds to a finding
  // whose fix would otherwise be invisible to this gate.

  // N4/N5 — the portrait exists once, and each page states its real size hint.
  const index = read('src/pages/index.astro');
  const about = read('src/pages/about.astro');
  const portrait = read('src/components/Portrait.astro');
  assert.equal((index.match(/<picture>/g) || []).length, 0, 'index.astro does not hand-roll a <picture>');
  assert.equal((about.match(/<picture>/g) || []).length, 0, 'about.astro does not hand-roll a <picture>');
  assert.ok(portrait.includes('<picture>'), 'Portrait.astro holds the only <picture>');
  // The homepage image is clamp(120px,20vw,200px), so the hint must be width-aware.
  // A flat "200px" told mobile to pick the 640w file for a ~78px slot.
  const home = pages.get('index');
  assert.match(home, /sizes="\(max-width: 1000px\) 20vw, 200px"/, 'homepage portrait hint is width-aware');
  assert.doesNotMatch(home, /sizes="200px"/, 'the flat 200px hint is gone');
  const aboutHtml = pages.get('about');
  assert.match(aboutHtml, /sizes="\(min-width:768px\) 320px, 100vw"/, 'about portrait keeps its hero hint');
  // Priority differs by position, and must stay that way.
  assert.match(aboutHtml, /<img[^>]*about-portrait-img[^>]*fetchpriority="high"/, 'about portrait is high priority (above the fold)');
  assert.match(home, /<img[^>]*about-photo[^>]*loading="lazy"/, 'homepage portrait is lazy (below the fold)');

  // N6 — module scripts are declared in source, not left to a build default.
  const scripts = [index, about, read('src/pages/404.astro'), read('src/layouts/Layout.astro')].join('\n');
  assert.doesNotMatch(scripts, /<script>(?=\s*(?:\(function|if\(|\(\(\)))/ , 'no bare <script> block remains; each is explicitly type="module"');

  // N7 — page tokens live in one stylesheet, not inline in two pages.
  const tokens = read('src/styles/tokens-page.css');
  assert.match(tokens, /\.svc-page\{/, 'services page tokens are in the shared sheet');
  assert.match(tokens, /:root\{--text:/, 'index page tokens are in the shared sheet');
  assert.doesNotMatch(index, /^:root\{--text:/m, 'index no longer carries its inline token block');
  assert.equal((index.match(/tokens-page\.css/g) || []).length, 1, 'index imports the token sheet');
  assert.equal((read('src/pages/services.astro').match(/tokens-page\.css/g) || []).length, 1, 'services imports the token sheet');

  // N9 — the trailing-slash contract is stated in config, not left implicit.
  const cfg = read('astro.config.mjs');
  assert.match(cfg, /trailingSlash:\s*['"]always['"]/, 'trailingSlash is explicit');
  assert.match(cfg, /format:\s*['"]directory['"]/, 'build.format is explicit');
});

check('edge: the RSS island bounds its scan, and result stats name their source', () => {
  // 2026-12-02 edge audit. Two findings whose fixes are invisible otherwise.

  // The island fetched a ~175-item feed and extracted every item to display 3.
  // It now scans at most the first ten, which is where the newest three must be
  // (the feed publishes newest-first). Assert the bound exists AND is a bound —
  // a regression to `items.length` restores the waste silently.
  const src = read('src/pages/index.astro');
  assert.match(src, /var lim=Math\.min\(items\.length,10\)/, 'island bounds its item scan');
  assert.match(src, /for\(var i=0;i<lim;i\+\+\)/, 'the loop uses the bound, not items.length');
  assert.doesNotMatch(src, /for\(var i=0;i<items\.length;i\+\+\)/, 'the unbounded scan is gone');
  assert.ok(read('dist/index.html').includes('Math.min(items.length,10)'), 'bound survives into the build');

  // The portfolio results grid carries four numbers measured on the WORDPRESS
  // theme. The page must say so. The audit initially misread them as claims about
  // this Astro build; the correct fix is provenance, not deletion — the numbers
  // are true and code-proven (docs/CASE-STUDY-BRIEFS.md:25).
  const portfolio = read('dist/work/portfolio/index.html');
  assert.match(portfolio, /class="case-result-note"/, 'the result grid carries a provenance note');
  assert.match(portfolio, /Measured on the WordPress theme, not this Astro port/, 'the note names the measured build');
  // The numbers themselves must stay — deleting them would discard real evidence.
  for (const n of ['5', '6.9', '−71', '16']) {
    assert.ok(portfolio.includes(`>${n}<span>`), `measured stat still renders: ${n}`);
  }
});

check('data: the copyright year is derived, and the live claims say when they were taken', () => {
  // 2026-12-03 static-vs-dynamic data audit. Four findings, all about values that
  // rot silently rather than about dynamism.

  // F1 — the footer year must be COMPUTED. It shipped as the literal `2026` on
  // all 11 pages and would have been wrong from 2027-01-01 with no cue.
  const layout = read('src/layouts/Layout.astro');
  assert.match(layout, /const year = new Date\(\)\.getFullYear\(\);/, 'copyright year is computed');
  assert.match(layout, /footer-copy">&copy; <span>\{year\}<\/span>/, 'footer renders the computed year, not a literal');
  assert.doesNotMatch(layout, /footer-copy">&copy; <span>20\d\d<\/span>/, 'no hardcoded year remains in the footer');
  const thisYear = new Date().getFullYear();
  for (const [name, html] of pages) {
    assert.ok(html.includes(`footer-copy">&copy; <span>${thisYear}</span>`), `${name}: footer year is the build year`);
  }

  // F3 — the years-of-experience value is build-computed and can be stale between
  // deploys. That is accepted, but the acceptance must be recorded in source so a
  // future reader does not "fix" it into a client value by accident.
  assert.match(read('src/pages/index.astro'), /builtAt/, 'years value is still build-computed');
  // F4 — the RSS snapshot is a committed snapshot; it must be dated in source so
  // its age is knowable without running the site.
  const index = read('src/pages/index.astro');
  assert.match(index, /observed 20\d\d-\d\d-\d\d/, 'the RSS snapshot carries the date it was observed');
  // F3's decision must stay recorded, so nobody silently converts it or forgets why it lags.
  assert.match(index, /ACCEPTED STALENESS/, 'the build-time years value records its accepted staleness');
});

check('design system: one token per meaning, one label per intent', () => {
  // 2026-12-04 design consistency audit. Four findings, each one a place where
  // the same meaning could be spelled two ways.

  const layout = read('src/layouts/Layout.astro');
  const globalRoot = layout.match(/:root\{([^}]*)\}/)?.[1] ?? '';

  // F1 — the same token name must resolve to one value site-wide. `--text-dim`
  // was #6e6e6e on the homepage and var(--muted) elsewhere; the homepage was the
  // outlier and is now on the global token.
  assert.match(globalRoot, /--text-dim:#3a3a3a|--muted:#55534f/, 'global root carries the text tokens');
  assert.doesNotMatch(globalRoot, /#6e6e6e/, 'the divergent #6e6e6e is gone from the global root');
  const tokens = read('src/styles/tokens-page.css');
  assert.doesNotMatch(tokens, /#6e6e6e/, 'no page block re-introduces the divergent --text-dim');
  // And every page that declares it must point at the same global value.
  for (const f of ['src/styles/legal.css', 'src/components/CaseStudy.astro', 'src/pages/work.astro',
                   'src/styles/tokens-page.css', 'src/pages/about.astro', 'src/pages/contact.astro']) {
    const s = read(f);
    for (const m of s.matchAll(/--text-dim:([^;}]+)/g)) {
      assert.equal(m[1].trim(), 'var(--muted)', `${f}: --text-dim resolves to the global --muted`);
    }
  }
  // F1/F3 — the shared scale lives in ONE place.
  for (const t of ['--radius-md', '--radius-lg', '--radius-full', '--t-slow', '--space-1', '--space-8', '--shadow-md', '--shadow-lg']) {
    assert.ok(globalRoot.includes(t), `${t} is defined globally`);
  }
  // No page block may re-declare what is now global (the F3 defect).
  for (const f of ['src/styles/legal.css', 'src/components/CaseStudy.astro', 'src/pages/work.astro',
                   'src/styles/tokens-page.css', 'src/pages/about.astro', 'src/pages/contact.astro']) {
    const s = read(f);
    for (const t of ['--radius-md', '--radius-lg', '--radius-full', '--t-slow', '--space-1', '--space-8', '--shadow-md', '--shadow-lg']) {
      assert.doesNotMatch(s, new RegExp(t + ':'), `${f}: ${t} is not re-declared locally`);
    }
  }
  // F4 — the code-panel palette is named, not raw hex at the point of use.
  const index = read('src/pages/index.astro');
  for (const t of ['--code-bg', '--code-bar-bg', '--code-border', '--code-rule', '--code-comment', '--code-syntax', '--code-accent', '--code-muted']) {
    assert.ok(index.includes(`${t}:`), `code palette token ${t} is declared`);
  }
  assert.doesNotMatch(index, /\.code-bar\{[^}]*background:#/, 'the code bar does not use a raw hex');
  assert.doesNotMatch(index, /\.comment\{color:#/, 'the comment does not use a raw hex');

  // F2 — one label per intent. "Get a Quote", "Get Started" and "Get in Touch"
  // all meant the same act and now share one label.
  for (const dead of ['Get a Quote', 'Get Started', 'Get in Touch', 'Contact Gwill']) {
    assert.doesNotMatch(read('src/layouts/Layout.astro') + read('src/pages/index.astro') + read('src/pages/services.astro'), new RegExp(dead), `retired label is gone: ${dead}`);
  }
  assert.ok(read('src/pages/services.astro').includes('Get a quote'), 'the unified quote label exists');

  // The 23px footer links — a real WCAG 2.2 target-size failure that only a
  // rendered browser could find (23px against a 24px minimum).
  assert.match(layout, /\.footer-legal a\{[^}]*min-height:24px/, 'footer legal links meet the 24px target minimum');
});

console.log(`${checks}/${checks} static multipage checks passed across ${routes.length} pages. Not a browser or visual test.`);
