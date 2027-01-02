import { expect, test } from '@playwright/test';

/**
 * Crawls sitemap.xml on the built site the way a search engine does (raw HTML, no JavaScript): every URL must
 * answer 200 without redirecting, declare exactly one canonical equal to its own sitemap URL, and be indexable.
 */
test('every sitemap URL returns 200 directly, with a matching canonical and no noindex', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs.length).toBeGreaterThanOrEqual(70);
  expect(locs).toContain('https://filezyro.com/compress-pdf-to-200kb');
  expect(locs).toContain('https://filezyro.com/compress-pdf-to-500kb');

  const problems: string[] = [];
  for (const loc of locs) {
    const { pathname } = new URL(loc);
    const res = await request.get(pathname, { maxRedirects: 0 });
    if (res.status() !== 200) {
      problems.push(`${pathname}: HTTP ${res.status()}`);
      continue;
    }
    const html = await res.text();
    const canon = [...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*>/g)].map((m) => /href="([^"]+)"/.exec(m[0])?.[1]);
    if (canon.length !== 1 || canon[0] !== loc) problems.push(`${pathname}: canonical ${JSON.stringify(canon)}`);
    const robots = /<meta\b[^>]*name="robots"[^>]*content="([^"]*)"/.exec(html)?.[1] ?? '';
    if (/noindex/i.test(robots) || /noindex/i.test(res.headers()['x-robots-tag'] ?? '')) problems.push(`${pathname}: noindex`);
  }
  expect(problems).toEqual([]);
});
