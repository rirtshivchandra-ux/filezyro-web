/**
 * Audits the prerendered site in dist/web/browser the way a crawler sees it: raw HTML, no JavaScript.
 * Run after `pnpm build`:  node scripts/seo-audit.mjs   (exit code 1 when any check fails)
 *
 * Checks: title and description present and unique, exactly one canonical that matches the URL,
 * no noindex on indexable pages, one non-empty H1, Open Graph and Twitter tags, valid JSON-LD,
 * sitemap <-> prerendered pages parity without duplicates, 404 page is noindex and not listed,
 * robots.txt rules, and every internal link resolving to a real page or file.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'web', 'browser');
const SITE = 'https://filezyro.com';
const failures = [];
const warnings = [];
const fail = (page, msg) => failures.push(`${page}: ${msg}`);
const warn = (page, msg) => warnings.push(`${page}: ${msg}`);

if (!existsSync(root)) {
  console.error(`No build output at ${root}. Run "pnpm build" first.`);
  process.exit(1);
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'");
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])]));
const metaContent = (html, key, val) => {
  const tags = [...html.matchAll(/<meta\b[^>]*>/g)].map((m) => attrs(m[0])).filter((a) => a[key] === val);
  return tags.map((a) => a.content);
};

// ── sitemap ───────────────────────────────────────────────────────────────
const sitemapPath = path.join(root, 'sitemap.xml');
if (!existsSync(sitemapPath)) fail('sitemap.xml', 'missing from build output');
const locs = existsSync(sitemapPath) ? [...readFileSync(sitemapPath, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]) : [];
if (new Set(locs).size !== locs.length) fail('sitemap.xml', 'contains duplicate URLs');
const toRoute = (loc) => new URL(loc).pathname.replace(/\/+$/, '') || '/';
const sitemapRoutes = new Set(locs.map(toRoute));
for (const loc of locs) if (!loc.startsWith(`${SITE}/`) && loc !== SITE) fail('sitemap.xml', `unexpected host in ${loc}`);

const htmlFileFor = (route) => (route === '/' ? path.join(root, 'index.html') : path.join(root, route.slice(1), 'index.html'));

// every prerendered page (folder/index.html) should be in the sitemap
const prerendered = new Set(['/']);
(function walk(dir, rel = '') {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, `${rel}/${name}`);
    else if (name === 'index.html' && rel) prerendered.add(rel);
  }
})(root);
// A page may stay out of the sitemap only if it canonicalises to a page that is in it (preset shortcuts).
for (const r of prerendered) {
  if (sitemapRoutes.has(r)) continue;
  const html = readFileSync(htmlFileFor(r), 'utf8');
  const canon = [...html.matchAll(/<link\b[^>]*>/g)].map((m) => attrs(m[0])).filter((a) => a.rel === 'canonical');
  if (canon.length !== 1) warn(r, 'prerendered but missing from sitemap.xml');
  else if (canon[0].href === `${SITE}${r}`) fail(r, 'self-canonical page missing from sitemap.xml');
  else if (!sitemapRoutes.has(toRoute(canon[0].href))) fail(r, `canonical ${canon[0].href} is not a sitemap URL`);
}
for (const r of sitemapRoutes) if (!prerendered.has(r)) fail(r, 'in sitemap.xml but not prerendered (would be a soft 404)');

// ── per page ──────────────────────────────────────────────────────────────
const titles = new Map();
const descriptions = new Map();
const knownRoutes = new Set([...prerendered]);
const linkChecks = [];

for (const route of sitemapRoutes) {
  const file = htmlFileFor(route);
  if (!existsSync(file)) continue;
  const html = readFileSync(file, 'utf8');
  const page = route;

  const title = decode((html.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? '').trim();
  if (!title) fail(page, 'missing <title>');
  else {
    if (title.length > 70) warn(page, `title is ${title.length} chars (may be truncated in results)`);
    if (titles.has(title)) fail(page, `duplicate title with ${titles.get(title)}: "${title}"`);
    titles.set(title, page);
  }

  const desc = metaContent(html, 'name', 'description');
  if (desc.length !== 1 || !desc[0]?.trim()) fail(page, `expected exactly one meta description, found ${desc.length}`);
  else {
    if (desc[0].length < 50) warn(page, `description is short (${desc[0].length} chars)`);
    if (desc[0].length > 175) warn(page, `description is ${desc[0].length} chars (may be truncated)`);
    if (descriptions.has(desc[0])) fail(page, `duplicate description with ${descriptions.get(desc[0])}`);
    descriptions.set(desc[0], page);
  }

  const canon = [...html.matchAll(/<link\b[^>]*>/g)].map((m) => attrs(m[0])).filter((a) => a.rel === 'canonical');
  const expected = route === '/' ? `${SITE}/` : `${SITE}${route}`;
  if (canon.length !== 1) fail(page, `expected exactly one canonical, found ${canon.length}`);
  else if (canon[0].href !== expected) fail(page, `canonical is ${canon[0].href}, expected ${expected}`);

  const robots = metaContent(html, 'name', 'robots');
  if (robots.length !== 1) fail(page, `expected exactly one robots meta, found ${robots.length}`);
  else if (/noindex/i.test(robots[0])) fail(page, `robots meta blocks indexing: "${robots[0]}"`);

  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
  if (h1s.length !== 1) fail(page, `expected exactly one <h1>, found ${h1s.length}`);
  else if (!h1s[0]) fail(page, 'empty <h1>');

  for (const [k, v] of [['property', 'og:title'], ['property', 'og:description'], ['property', 'og:url'], ['property', 'og:image'], ['name', 'twitter:card'], ['name', 'twitter:title']]) {
    const found = metaContent(html, k, v);
    if (found.length !== 1 || !found[0]) fail(page, `expected one ${v}, found ${found.length}`);
  }
  const ogUrl = metaContent(html, 'property', 'og:url')[0];
  if (ogUrl && ogUrl !== expected) fail(page, `og:url is ${ogUrl}, expected ${expected}`);

  const ld = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
  if (ld.length !== 1) fail(page, `expected one JSON-LD block, found ${ld.length}`);
  for (const block of ld) {
    try {
      const data = JSON.parse(block[1]);
      if (!data['@context'] || !Array.isArray(data['@graph']) || data['@graph'].length === 0) fail(page, 'JSON-LD has no @graph');
    } catch (e) {
      fail(page, `JSON-LD does not parse: ${e.message}`);
    }
  }

  const bodyText = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  if (bodyText.split(' ').length < 120) warn(page, `only ${bodyText.split(' ').length} words of server-rendered text`);

  for (const m of html.matchAll(/<a\b[^>]*>/g)) {
    const href = attrs(m[0]).href;
    if (href && href.startsWith('/') && !href.startsWith('//')) linkChecks.push([page, href]);
  }
}

// ── internal links ────────────────────────────────────────────────────────
const fileExists = (p) => existsSync(path.join(root, p.replace(/^\//, '')));
for (const [page, href] of linkChecks) {
  const clean = href.split(/[?#]/, 1)[0];
  const route = clean.replace(/\/+$/, '') || '/';
  if (/^\/api(\/|$)/.test(route)) fail(page, `links to ${href}, which does not exist on the static site`);
  else if (!knownRoutes.has(route) && !fileExists(clean)) fail(page, `broken internal link ${href}`);
}

// ── 404 page ──────────────────────────────────────────────────────────────
const nf = path.join(root, '404.html');
if (!existsSync(nf)) fail('404.html', 'missing (unknown URLs would return the home page with status 200)');
else {
  const html = readFileSync(nf, 'utf8');
  const robots = metaContent(html, 'name', 'robots')[0] ?? '';
  if (!/noindex/i.test(robots)) fail('404.html', `must be noindex, found "${robots}"`);
  if (/rel="canonical"/.test(html)) fail('404.html', 'must not declare a canonical URL');
  if (sitemapRoutes.has('/404')) fail('404.html', 'listed in sitemap');
}

// ── robots.txt ────────────────────────────────────────────────────────────
const robotsPath = path.join(root, 'robots.txt');
if (!existsSync(robotsPath)) fail('robots.txt', 'missing');
else {
  const r = readFileSync(robotsPath, 'utf8');
  if (!/^Sitemap:\s*https:\/\/filezyro\.com\/sitemap\.xml/m.test(r)) fail('robots.txt', 'does not reference the sitemap');
  if (!/^Disallow:\s*\/api\//m.test(r)) fail('robots.txt', 'does not block /api/');
  if (/^Disallow:\s*\/\s*$/m.test(r)) fail('robots.txt', 'blocks the whole site');
}

console.log(`SEO audit: ${sitemapRoutes.size} sitemap URLs, ${prerendered.size} prerendered pages, ${linkChecks.length} internal links checked.`);
for (const w of warnings) console.log(`  warn  ${w}`);
for (const f of failures) console.log(`  FAIL  ${f}`);
console.log(failures.length ? `\n${failures.length} check(s) failed.` : '\nAll SEO checks passed.');
process.exit(failures.length ? 1 : 0);
