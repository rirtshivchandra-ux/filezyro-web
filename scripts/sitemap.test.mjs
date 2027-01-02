/**
 * Sitemap completeness: every public route Angular serves must be in sitemap.xml, and the sitemap must list
 * nothing else. Runs in `pnpm test:shared` (after build:shared), no browser or server needed.
 *
 * Routes are read from src/app/app.routes.ts itself (literal `path: '...'` entries plus the generated exam
 * landing and site pages), so a new hand-written route that is not registered in the tool catalog, and
 * therefore neither prerendered nor listed, fails here.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NOT_IN_SITEMAP, SITE_URL, buildSitemapEntries, renderSitemap } from './sitemap-entries.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shared = await import(pathToFileURL(path.join(root, '.shared-build', 'processing-core', 'index.js')).href);
const entries = buildSitemapEntries(shared);
const sitemapPaths = new Set(entries.map((e) => e.path));

/** Public routes from app.routes.ts: [{ path, redirect }] (redirect = has redirectTo). */
export function routesFromSource(source) {
  const out = [];
  const re = /path:\s*'([^']*)'/g;
  const hits = [...source.matchAll(re)];
  hits.forEach((m, i) => {
    const body = source.slice(m.index, hits[i + 1]?.index ?? source.length);
    out.push({ path: m[1] === '' ? '/' : m[1] === '**' ? '**' : `/${m[1]}`, redirect: /redirectTo\s*:/.test(body.split(/\n\s*\},?\s*\n/)[0]) });
  });
  return out;
}

export function missingFromSitemap(routes, listed) {
  return routes.filter((r) => !r.redirect && !(r.path.replace(/^\//, '') in NOT_IN_SITEMAP) && r.path !== '**' && !listed.has(r.path)).map((r) => r.path);
}

const source = readFileSync(path.join(root, 'src', 'app', 'app.routes.ts'), 'utf8');
const literal = routesFromSource(source);
// app.routes.ts spreads these two lists into routes; include them as served routes too.
const generated = [...shared.EXAM_LANDING_PAGES, ...shared.SITE_PAGES].map((p) => ({ path: p.route, redirect: false }));
const served = [...literal, ...generated];

test('every public Angular route is in the sitemap (missing routes are reported by name)', () => {
  assert.ok(literal.length >= 40, `parsed only ${literal.length} routes from app.routes.ts`);
  assert.deepEqual(missingFromSitemap(served, sitemapPaths), []);
});

test('the check really catches a missing route', () => {
  const fake = [...served, { path: '/brand-new-tool', redirect: false }, { path: '/old-name', redirect: true }];
  assert.deepEqual(missingFromSitemap(fake, sitemapPaths), ['/brand-new-tool']);
});

test('the sitemap lists only routes Angular serves, and never redirects', () => {
  const servedPaths = new Set(served.filter((r) => !r.redirect).map((r) => r.path));
  const redirects = new Set(served.filter((r) => r.redirect).map((r) => r.path));
  for (const p of sitemapPaths) {
    assert.ok(servedPaths.has(p), `${p} is in the sitemap but has no route (would be a 404)`);
    assert.ok(!redirects.has(p), `${p} is a redirect and must not be in the sitemap`);
  }
});

test('every hand-written tool route is in the tool catalog, so it is also prerendered', () => {
  const catalog = new Set(shared.TOOL_CATALOG.map((t) => t.route));
  const handWritten = literal.filter((r) => !r.redirect && r.path !== '**' && r.path !== '/' && r.path !== '/all-tools');
  assert.deepEqual(handWritten.filter((r) => !catalog.has(r.path)).map((r) => r.path), []);
});

test('sitemap URLs are HTTPS, non-www, slash-free, unique, and contain no API paths', () => {
  const locs = entries.map((e) => e.loc);
  assert.equal(new Set(locs).size, locs.length, 'duplicate URLs');
  for (const loc of locs) {
    const u = new URL(loc);
    assert.equal(u.protocol, 'https:', loc);
    assert.equal(u.host, 'filezyro.com', loc);
    assert.ok(u.pathname === '/' || !u.pathname.endsWith('/'), `${loc} has a trailing slash`);
    assert.ok(!/^\/api(\/|$)/.test(u.pathname), `${loc} is an API path`);
    assert.equal(u.search + u.hash, '', `${loc} has a query or fragment`);
  }
  assert.ok(locs.includes(`${SITE_URL}/compress-pdf-to-200kb`) && locs.includes(`${SITE_URL}/compress-pdf-to-500kb`));
});

test('the committed public/sitemap.xml is up to date with the routes', () => {
  const committed = readFileSync(path.join(root, 'public', 'sitemap.xml'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(committed, renderSitemap(entries), 'run "pnpm build" (or node scripts/generate-seo-files.mjs) and commit public/sitemap.xml');
});
