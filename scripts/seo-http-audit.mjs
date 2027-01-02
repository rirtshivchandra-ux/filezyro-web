/**
 * HTTP SEO audit: fetches every URL in sitemap.xml the way a crawler does (raw HTML, no JavaScript) and
 * writes a CSV report. Works against production or a local server.
 *
 *   node scripts/seo-http-audit.mjs                                   # https://filezyro.com
 *   node scripts/seo-http-audit.mjs --base http://127.0.0.1:4200      # local build (node scripts/serve-static.mjs)
 *   options: --out <file.csv>  --paths /a,/b (extra URLs to audit)  --no-variants  --concurrency 4  --strict
 *
 * Per URL: status, response time, redirect chain and final URL, title and meta description (present, unique),
 * exactly one canonical equal to the preferred URL, robots meta and X-Robots-Tag, one H1, amount of
 * server-rendered text in <main>, internal links (each checked once), JSON-LD validity (FAQPage, BreadcrumbList).
 * Site level: robots.txt vs sitemap, duplicate sitemap entries, soft-404 probe, HTTP/www/trailing-slash variants.
 * With --strict the exit code is 1 when any URL has an error.
 */
import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

const PREFERRED = 'https://filezyro.com';
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : dflt;
};
const flag = (name) => args.includes(`--${name}`);
const BASE = opt('base', PREFERRED).replace(/\/+$/, '');
const OUT = opt('out', `seo-report-${new URL(BASE).hostname.replace(/[^a-z0-9.-]/gi, '_')}.csv`);
const CONCURRENCY = Math.max(1, Number(opt('concurrency', 4)));
const EXTRA = (opt('paths', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const isProduction = BASE === PREFERRED;
const MIN_MAIN_WORDS = 150;
const UA = 'Mozilla/5.0 (compatible; FileZyro-SEO-Audit/1.0)';

// ── helpers ───────────────────────────────────────────────────────────────
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' ');
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1].toLowerCase(), decode(m[2])]));
const metas = (html, key, val) => [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0])).filter((a) => (a[key] ?? '').toLowerCase() === val).map((a) => a.content ?? '');
const text = (html) => decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>|<[^>]+>/gi, ' ')).replace(/\s+/g, ' ').trim();
const words = (s) => (s ? s.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0);
const toBase = (url) => { const u = new URL(url); return `${BASE}${u.pathname}${u.search}`; };
const toPreferred = (url) => { const u = new URL(url); return `${PREFERRED}${u.pathname === '/' ? '/' : u.pathname.replace(/\/+$/, '')}`; };

async function get(url, { method = 'GET', maxRedirects = 10 } = {}) {
  const chain = [];
  let current = url;
  const t0 = performance.now();
  for (let i = 0; i <= maxRedirects; i++) {
    let res;
    try {
      res = await fetch(current, { method, redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html,*/*' }, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      return { error: e.cause?.code || e.name || String(e), chain, ms: Math.round(performance.now() - t0), url: current };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      chain.push({ status: res.status, from: current });
      current = new URL(res.headers.get('location'), current).toString();
      await res.arrayBuffer().catch(() => {});
      continue;
    }
    const body = method === 'HEAD' ? '' : await res.text();
    return { status: res.status, headers: res.headers, body, chain, url: current, ms: Math.round(performance.now() - t0) };
  }
  return { error: 'TOO_MANY_REDIRECTS', chain, url: current, ms: Math.round(performance.now() - t0) };
}

async function pool(items, worker) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await worker(items[i], i); }
  }));
  return out;
}

const FIX = {
  STATUS: 'Serve the page with HTTP 200, or remove it from sitemap.xml if it should not exist.',
  FETCH: 'Check hosting/DNS: the URL could not be fetched.',
  REDIRECT: 'List the final URL in sitemap.xml and link to it directly; sitemap URLs must not redirect.',
  TITLE: 'Give the page its own <title> (about 30–65 characters).',
  TITLE_DUP: 'Make the title unique to this page.',
  DESC: 'Add one meta description (about 70–160 characters) that describes this page.',
  DESC_DUP: 'Write a description unique to this page.',
  CANONICAL: 'Output exactly one <link rel="canonical"> pointing to the preferred https://filezyro.com URL of this page.',
  NOINDEX: 'Remove noindex (meta robots or X-Robots-Tag) from pages meant to be indexed, or drop them from the sitemap.',
  H1: 'Render exactly one non-empty <h1> on the server.',
  THIN: 'Server-render the tool description, steps and FAQ inside <main> so crawlers see real content without JavaScript.',
  SOFT404: 'The page looks like a not-found page; return a real 404 status or render the real content.',
  JSONLD: 'Fix the JSON-LD block so it parses and uses valid schema.org types.',
  LINKS: 'Fix or remove broken internal links.',
  NOLINKS: 'Add crawlable <a href> links to related tools and the category page.',
  SLOW: 'Response took over 3 s; check caching/CDN for this URL.',
  ROBOTS_BLOCK: 'robots.txt blocks a URL that is in the sitemap; allow it or remove it from the sitemap.',
};

// ── sitemap + robots ──────────────────────────────────────────────────────
const siteIssues = [];
const sm = await get(`${BASE}/sitemap.xml`);
if (sm.error || sm.status !== 200) {
  console.error(`Cannot read ${BASE}/sitemap.xml (${sm.error ?? sm.status}).`);
  process.exit(2);
}
const locs = [...sm.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => decode(m[1]));
const dupLocs = locs.filter((l, i) => locs.indexOf(l) !== i);
if (dupLocs.length) siteIssues.push(`sitemap has duplicate URLs: ${[...new Set(dupLocs)].join(' ')}`);
for (const l of locs) if (!l.startsWith(`${PREFERRED}/`) && l !== PREFERRED) siteIssues.push(`sitemap URL not on the preferred host: ${l}`);
for (const l of locs) if (l !== PREFERRED + '/' && /\/$/.test(l)) siteIssues.push(`sitemap URL has a trailing slash: ${l}`);

const rb = await get(`${BASE}/robots.txt`);
const disallow = [];
if (rb.status === 200) {
  let applies = false;
  for (const raw of rb.body.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const [k, ...rest] = line.split(':');
    const v = rest.join(':').trim();
    if (/^user-agent$/i.test(k)) applies = v === '*';
    else if (applies && /^disallow$/i.test(k) && v) disallow.push(v);
  }
  if (!/^sitemap:\s*https:\/\/filezyro\.com\/sitemap\.xml/im.test(rb.body)) siteIssues.push('robots.txt does not reference https://filezyro.com/sitemap.xml');
} else siteIssues.push(`robots.txt returned ${rb.status ?? rb.error}`);
const blocked = (path) => disallow.some((d) => path.startsWith(d.replace(/\*$/, '')));

// ── per URL ───────────────────────────────────────────────────────────────
const targets = [...new Set([...locs, ...EXTRA.map((p) => `${PREFERRED}${p.startsWith('/') ? p : `/${p}`}`)])];
const linkCache = new Map();
async function checkLink(path) {
  if (!linkCache.has(path)) linkCache.set(path, get(`${BASE}${path}`, { method: 'GET' }).then((r) => r.status ?? 0));
  return linkCache.get(path);
}

const rows = await pool(targets, async (loc) => {
  const issues = [];
  const add = (code, msg, severity = 'error') => issues.push({ code, msg, severity });
  const preferred = toPreferred(loc);
  const inSitemap = locs.includes(loc);
  const path = new URL(loc).pathname;
  const r = await get(toBase(loc));
  const row = { url: loc, status: r.status ?? r.error, ms: r.ms, redirects: r.chain.length, finalUrl: r.url ? toPreferred(r.url) : '', canonical: '', title: '', description: '', robots: '', xRobots: '', h1: '', words: 0, links: 0, jsonld: '', ssr: '' };
  if (r.error) { add('FETCH', `fetch failed: ${r.error}`); return { ...row, issues }; }
  if (r.chain.length) add('REDIRECT', `redirects ${r.chain.map((c) => c.status).join('→')} to ${row.finalUrl}`, inSitemap ? 'error' : 'warn');
  if (r.status !== 200) add('STATUS', `HTTP ${r.status}`);
  if (r.ms > 3000) add('SLOW', `${r.ms} ms`, 'warn');
  if (inSitemap && blocked(path)) add('ROBOTS_BLOCK', 'disallowed by robots.txt');

  const html = r.body;
  row.xRobots = r.headers.get('x-robots-tag') ?? '';
  row.title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? '').trim();
  if (!row.title) add('TITLE', 'missing <title>');
  else if (row.title.length > 70) add('TITLE', `title is ${row.title.length} chars`, 'warn');

  const d = metas(html, 'name', 'description');
  row.description = d[0] ?? '';
  if (d.length !== 1 || !row.description.trim()) add('DESC', `${d.length} meta descriptions`);
  else if (row.description.length < 50 || row.description.length > 175) add('DESC', `description is ${row.description.length} chars`, 'warn');

  const canon = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0])).filter((a) => (a.rel ?? '').toLowerCase() === 'canonical');
  row.canonical = canon.map((c) => c.href).join(' | ');
  if (canon.length !== 1) add('CANONICAL', `${canon.length} canonical tags`);
  else if (canon[0].href !== preferred && !(path === '/' && canon[0].href === `${PREFERRED}/`)) {
    // A URL outside the sitemap may deliberately canonicalise to a sitemap page (e.g. preset shortcuts).
    if (!inSitemap && locs.includes(canon[0].href)) add('CANONICAL', `canonicalises to ${canon[0].href} (not in sitemap, as intended)`, 'info');
    else add('CANONICAL', `canonical ${canon[0].href} ≠ ${preferred}`);
  }

  const rm = metas(html, 'name', 'robots');
  row.robots = rm.join(' | ');
  if (/noindex/i.test(row.robots) || /noindex/i.test(row.xRobots)) add('NOINDEX', `noindex (${row.robots || row.xRobots})`);

  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => text(m[1]));
  row.h1 = h1s.join(' | ');
  if (h1s.length !== 1 || !h1s[0]) add('H1', `${h1s.length} <h1> (expected one non-empty)`);

  const main = (html.match(/<main\b[\s\S]*?<\/main>/i) ?? [html])[0];
  row.words = words(text(main));
  const notFoundish = /not\s+found|404/i.test(row.title) || /page (you|was) (are looking|not found)/i.test(text(main).slice(0, 400));
  row.ssr = notFoundish ? 'not-found template' : row.words >= MIN_MAIN_WORDS ? 'ok' : row.words > 0 ? 'thin' : 'empty';
  if (notFoundish) add('SOFT404', 'content looks like a not-found page');
  else if (row.words < MIN_MAIN_WORDS) add('THIN', `${row.words} words of server-rendered text in <main>`, row.words < 60 ? 'error' : 'warn');

  const hrefs = [...new Set([...main.matchAll(/<a\b[^>]*>/gi)].map((m) => attrs(m[0]).href).filter((h) => h && h.startsWith('/') && !h.startsWith('//')).map((h) => h.split(/[?#]/, 1)[0]))];
  row.links = hrefs.length;
  if (hrefs.length < 3) add('NOLINKS', `${hrefs.length} internal links in <main>`, 'warn');
  const broken = [];
  for (const h of hrefs) { const s = await checkLink(h); if (s !== 200) broken.push(`${h} (${s})`); }
  if (broken.length) add('LINKS', `broken internal links: ${broken.join(', ')}`);

  const types = [];
  for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      const nodes = Array.isArray(data['@graph']) ? data['@graph'] : [data];
      if (!data['@context']) add('JSONLD', 'JSON-LD without @context');
      for (const n of nodes) {
        types.push(n['@type']);
        if (n['@type'] === 'FAQPage') {
          const q = n.mainEntity ?? [];
          if (!q.length || q.some((x) => x['@type'] !== 'Question' || !x.name || x.acceptedAnswer?.['@type'] !== 'Answer' || !x.acceptedAnswer?.text)) add('JSONLD', 'FAQPage has an invalid Question/Answer');
        }
        if (n['@type'] === 'BreadcrumbList') {
          const items = n.itemListElement ?? [];
          if (!items.length || items.some((x, i) => x.position !== i + 1 || !x.name)) add('JSONLD', 'BreadcrumbList positions/names invalid');
        }
      }
    } catch (e) { add('JSONLD', `JSON-LD does not parse: ${e.message}`); }
  }
  row.jsonld = types.flat().join(' ');
  return { ...row, issues };
});

// duplicates across pages
const dup = (key, code) => {
  const seen = new Map();
  for (const r of rows) if (r[key]) { if (seen.has(r[key])) { r.issues.push({ code, msg: `same ${key} as ${seen.get(r[key])}`, severity: 'error' }); } else seen.set(r[key], r.url); }
};
dup('title', 'TITLE_DUP');
dup('description', 'DESC_DUP');

// ── site-level probes ─────────────────────────────────────────────────────
const probes = [];
const nf = await get(`${BASE}/__seo-audit-missing-${Date.now()}`);
probes.push({ check: 'unknown URL returns 404', ok: nf.status === 404, detail: `${nf.status ?? nf.error}${nf.chain.length ? ` after ${nf.chain.length} redirect(s)` : ''}` });
if (nf.status === 404) probes.push({ check: '404 page is noindex', ok: /noindex/i.test(metas(nf.body, 'name', 'robots').join(' ')), detail: metas(nf.body, 'name', 'robots').join(' ') || 'no robots meta' });

if (!flag('no-variants')) {
  const sample = ['/', ...(locs.slice(1, 3).map((l) => new URL(l).pathname))];
  const variantBases = isProduction ? ['http://filezyro.com', 'http://www.filezyro.com', 'https://www.filezyro.com'] : [];
  for (const vb of variantBases) for (const p of sample) {
    const v = await get(`${vb}${p}`, { maxRedirects: 5 });
    const permanent = v.chain.length > 0 && v.chain.every((c) => c.status === 301 || c.status === 308);
    const lands = v.url && toPreferred(v.url) === toPreferred(`${PREFERRED}${p}`) && v.status === 200;
    probes.push({ check: `${vb}${p} → ${PREFERRED}${p} (permanent)`, ok: permanent && lands, detail: v.error ? v.error : `${v.chain.map((c) => c.status).join('→') || 'no redirect'} → ${v.status} ${v.url}` });
  }
  const slashPath = locs[1] ? new URL(locs[1]).pathname : null;
  if (slashPath) {
    const s = await get(`${BASE}${slashPath}/`, { maxRedirects: 3 });
    const permanent = s.chain.length > 0 && s.chain.every((c) => c.status === 301 || c.status === 308);
    probes.push({ check: `trailing slash ${slashPath}/ redirects permanently`, ok: permanent && s.status === 200, detail: `${s.chain.map((c) => c.status).join('→') || 'no redirect'} → ${s.status}` , severity: 'warn' });
  }
}

// ── report ────────────────────────────────────────────────────────────────
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const header = ['url', 'status_code', 'response_ms', 'redirects', 'final_url', 'canonical', 'title', 'description', 'robots_meta', 'x_robots_tag', 'h1', 'ssr_status', 'main_words', 'internal_links', 'jsonld_types', 'issues', 'recommended_fixes'];
const lines = [header.join(',')];
for (const r of rows) {
  const fixes = [...new Set(r.issues.map((i) => FIX[i.code]).filter(Boolean))];
  lines.push([r.url, r.status, r.ms, r.redirects, r.finalUrl, r.canonical, r.title, r.description, r.robots, r.xRobots, r.h1, r.ssr, r.words, r.links, r.jsonld, r.issues.map((i) => `[${i.severity}] ${i.msg}`).join('; '), fixes.join(' ')].map(csv).join(','));
}
lines.push('');
lines.push(['site check', 'result', 'detail'].map(csv).join(','));
for (const p of probes) lines.push([p.check, p.ok ? 'pass' : p.severity === 'warn' ? 'warn' : 'fail', p.detail].map(csv).join(','));
for (const s of siteIssues) lines.push([s, 'fail', ''].map(csv).join(','));
writeFileSync(OUT, '\uFEFF' + lines.join('\r\n'), 'utf8');

const errors = rows.filter((r) => r.issues.some((i) => i.severity === 'error'));
const warnsOnly = rows.filter((r) => !errors.includes(r) && r.issues.some((i) => i.severity === 'warn'));
const avg = Math.round(rows.reduce((a, r) => a + (r.ms || 0), 0) / Math.max(1, rows.length));
console.log(`HTTP SEO audit of ${BASE}: ${rows.length} URLs (${locs.length} from sitemap), average ${avg} ms.`);
console.log(`  ${rows.length - errors.length - warnsOnly.length} clean, ${warnsOnly.length} with warnings only, ${errors.length} with errors.`);
for (const r of rows) for (const i of r.issues) console.log(`  ${i.severity === 'error' ? 'FAIL' : i.severity === 'info' ? 'info' : 'warn'}  ${new URL(r.url).pathname}  ${i.msg}`);
for (const p of probes) console.log(`  ${p.ok ? 'pass' : p.severity === 'warn' ? 'warn' : 'FAIL'}  ${p.check}: ${p.detail}`);
for (const s of siteIssues) console.log(`  FAIL  ${s}`);
console.log(`Report: ${OUT}`);
process.exit(flag('strict') && (errors.length || siteIssues.length || probes.some((p) => !p.ok && p.severity !== 'warn')) ? 1 : 0);
