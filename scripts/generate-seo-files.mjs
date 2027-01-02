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

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(rootDir, 'public');
const siteUrl = 'https://filezyro.com';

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
// lastmod is only written where it is true: the legal/info pages carry a revision date. Tool pages omit it
// rather than claim "modified today" on every build, which search engines learn to ignore.
const entries = [
  { loc: `${siteUrl}/`, priority: '1.0' },
  { loc: `${siteUrl}/all-tools`, priority: '0.9' },
  // Preset shortcuts (canonicalRoute) canonicalise to another page, so only that page is listed.
  ...TOOL_CATALOG.filter((t) => !t.canonicalRoute).map((t) => ({ loc: `${siteUrl}${t.route}`, priority: t.popular ? '0.9' : '0.8' })),
  ...EXAM_LANDING_PAGES.map((p) => ({ loc: `${siteUrl}${p.route}`, priority: '0.7' })),
  ...SITE_PAGES.map((p) => ({ loc: `${siteUrl}${p.route}`, priority: p.priority, lastmod: SITE_PAGES_UPDATED })),
];
if (new Set(entries.map((e) => e.loc)).size !== entries.length) throw new Error('Duplicate URL in sitemap entries.');
const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  entries
    .map((e) => `  <url><loc>${e.loc}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}<priority>${e.priority}</priority></url>`)
    .join('\n') +
  '\n</urlset>\n';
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
