/**
 * Derives apps/web/public/sitemap.xml and the IIS "Serve prerendered Angular routes" rewrite rule
 * from the shared tool catalog, so registering a tool in packages/processing-core is the only step
 * needed to make it prerendered, routable on IIS and listed in the sitemap.
 *
 * Requires packages/processing-core to be built (pnpm build:shared).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { buildSitemapEntries, renderSitemap, SITE_URL } from './sitemap-entries.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(rootDir, 'public');
const siteUrl = SITE_URL;

const { TOOL_CATALOG, SITE_PAGES, SITE_PAGES_UPDATED, EXAM_LANDING_PAGES } = await import(pathToFileURL(path.join(rootDir, '.shared-build', 'processing-core', 'index.js')).href);

const toolSlugs = TOOL_CATALOG.map((t) => t.route.replace(/^\//, ''));
const pageSlugs = SITE_PAGES.map((p) => p.route.replace(/^\//, ''));
const landingSlugs = EXAM_LANDING_PAGES.map((p) => p.route.replace(/^\//, ''));
const slugs = [...toolSlugs, ...pageSlugs, ...landingSlugs];
const seen = new Set(['', 'all-tools']);
for (const slug of slugs) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`Invalid route "/${slug}": use lowercase letters, digits and hyphens only.`);
  if (seen.has(slug)) throw new Error(`Duplicate route "/${slug}" (tool catalog or site pages).`);
  seen.add(slug);
}

// ── sitemap.xml ───────────────────────────────────────────────────────────
// Which URLs are listed lives in sitemap-entries.mjs, shared with scripts/sitemap.test.mjs.
const entries = buildSitemapEntries({ TOOL_CATALOG, SITE_PAGES, SITE_PAGES_UPDATED, EXAM_LANDING_PAGES });
const sitemap = renderSitemap(entries);
writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemap, 'utf8');

// ── robots.txt ────────────────────────────────────────────────────────────
// The API and its Swagger docs are not pages; keep crawlers out of them and point at the sitemap.
writeFileSync(
  path.join(publicDir, 'robots.txt'),
  ['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /version.json', '', `Sitemap: ${siteUrl}/sitemap.xml`, ''].join('\n'),
  'utf8',
);

// ── web.config rewrite rule ───────────────────────────────────────────────
const configPath = path.join(publicDir, 'web.config');
const config = readFileSync(configPath, 'utf8');
const ruleRe = /(<rule name="Serve prerendered Angular routes"[\s\S]*?<match url=")[^"]*(")/;
if (!ruleRe.test(config)) throw new Error('Could not find the "Serve prerendered Angular routes" rule in web.config.');
const pattern = `^(${['all-tools', ...slugs].join('|')})/?$`;
// Function replacer: the pattern ends in "$", which a string replacement would misread as a back-reference.
const updated = config.replace(ruleRe, (_m, before, after) => `${before}${pattern}${after}`);
if (!updated.includes(`<match url="${pattern}"`)) throw new Error('web.config rewrite rule was not updated correctly.');
writeFileSync(configPath, updated, 'utf8');

console.log(`Generated sitemap.xml (${entries.length} URLs) and web.config rewrite rule (${slugs.length + 1} routes).`);
