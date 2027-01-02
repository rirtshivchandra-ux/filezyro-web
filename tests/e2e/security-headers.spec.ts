import { expect, test, type Page } from '@playwright/test';

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
};

test.describe('response headers (from public/_headers)', () => {
  test('pages carry a CSP and the basic hardening headers; hashed assets are immutable; config revalidates', async ({ request }) => {
    const page = await request.get('/merge-pdf');
    const h = page.headers();
    expect(h['content-security-policy']).toContain("default-src 'self'");
    expect(h['content-security-policy']).toContain("object-src 'none'");
    expect(h['content-security-policy']).not.toContain('__CSP_');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['cache-control']).toBeUndefined(); // HTML: platform default (revalidate)

    const html = await (await request.get('/')).text();
    const chunk = /\/(chunk-[A-Z0-9]+\.js)/.exec(html)?.[1] ?? /(main-[A-Z0-9]+\.js)/.exec(html)![1];
    expect((await request.get('/' + chunk)).headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    expect((await request.get('/version.json')).headers()['cache-control']).toBe('no-cache');
    expect((await request.get('/runtime-config.js')).headers()['cache-control']).toBe('no-cache');
  });

  test('no Content-Security-Policy violation while using client tools, server tools, the 3D hero, workers and external rates', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (m) => /Content Security Policy|violates the following/i.test(m.text()) && violations.push(m.text()));
    page.on('pageerror', (e) => /Content Security Policy|unsafe-eval/i.test(String(e)) && violations.push(String(e)));

    await open(page, '/');
    await open(page, '/image-compressor'); // server tool, blob previews
    await page.getByRole('button', { name: /Try with a sample image/ }).click();
    await expect(page.getByText('filezyro-sample-1.jpg').first()).toBeVisible();
    await open(page, '/compress-pdf'); // pdf.js worker + pdf-lib, in the browser
    await page.getByRole('button', { name: /Try with a sample PDF/ }).click();
    await page.getByRole('button', { name: 'Compress PDF', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Processed output results' })).toBeVisible({ timeout: 90_000 });
    await open(page, '/excel-to-json'); // SheetJS
    await open(page, '/currency-converter'); // Frankfurter
    await page.waitForTimeout(1500);
    await open(page, '/qr-code-generator');
    await open(page, '/json-formatter');
    expect(violations).toEqual([]);
  });
});
