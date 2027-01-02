/**
 * The single definition of which URLs go in sitemap.xml. Used by generate-seo-files.mjs (to write the file)
 * and by sitemap.test.mjs (to prove no public route is missing). Pure: pass in the shared catalogs.
 *
 * Included: the home page, /all-tools, every tool in TOOL_CATALOG, every exam landing page and every site
 * page. All of them are prerendered, self-canonical and indexable. Nothing else is a public page: /api/* is
 * the server, and the not-found page is noindex.
 */
export const SITE_URL = 'https://filezyro.com';

/** Routes Angular serves that are deliberately not in the sitemap, with the reason. */
export const NOT_IN_SITEMAP = {
  '**': 'not-found page: HTTP 404 and noindex',
};

export function buildSitemapEntries({ TOOL_CATALOG, SITE_PAGES, SITE_PAGES_UPDATED, EXAM_LANDING_PAGES }) {
  // lastmod is only written where it is true: the legal/info pages carry a revision date. Tool pages omit it
  // rather than claim "modified today" on every build, which search engines learn to ignore.
  const entries = [
    { path: '/', priority: '1.0' },
    { path: '/all-tools', priority: '0.9' },
    ...TOOL_CATALOG.map((t) => ({ path: t.route, priority: t.popular ? '0.9' : '0.8' })),
    ...EXAM_LANDING_PAGES.map((p) => ({ path: p.route, priority: '0.7' })),
    ...SITE_PAGES.map((p) => ({ path: p.route, priority: p.priority, lastmod: SITE_PAGES_UPDATED })),
  ].map((e) => ({ ...e, loc: e.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${e.path}` }));

  for (const e of entries) {
    if (e.path !== '/' && !/^\/[a-z0-9-]+$/.test(e.path)) throw new Error(`Invalid sitemap path "${e.path}": lowercase letters, digits and hyphens only, no trailing slash.`);
    if (/^\/api(\/|$)/.test(e.path)) throw new Error(`API path "${e.path}" must not be in the sitemap.`);
  }
  const seen = new Set();
  for (const e of entries) {
    if (seen.has(e.loc)) throw new Error(`Duplicate sitemap URL ${e.loc} (tool catalog, landing pages or site pages).`);
    seen.add(e.loc);
  }
  return entries;
}

export function renderSitemap(entries) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries
      .map((e) => `  <url><loc>${e.loc}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}<priority>${e.priority}</priority></url>`)
      .join('\n') +
    '\n</urlset>\n'
  );
}
