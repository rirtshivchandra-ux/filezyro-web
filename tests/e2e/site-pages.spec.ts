import { expect, test } from '@playwright/test';

const PAGES = [
  { path: '/about', h1: 'About FileZyro', title: /About FileZyro/ },
  { path: '/contact', h1: 'Contact FileZyro', title: /Contact FileZyro/ },
  { path: '/privacy-policy', h1: 'Privacy Policy', title: /Privacy Policy/ },
  { path: '/terms-and-conditions', h1: 'Terms and Conditions', title: /Terms and Conditions/ },
];

test.describe('site pages (about, contact, privacy, terms)', () => {
  for (const p of PAGES) {
    test(`${p.path} is served as real prerendered HTML with its own metadata`, async ({ request }) => {
      const res = await request.get(p.path);
      expect(res.status()).toBe(200);
      const html = await res.text();
      // Crawlers see this without running JavaScript.
      expect(html).toMatch(new RegExp(`<h1[^>]*>\\s*${p.h1}\\s*</h1>`));
      expect(html).toMatch(p.title);
      expect(html).toContain(`<link rel="canonical" href="https://filezyro.com${p.path}"`);
      expect(html).not.toMatch(/content="noindex/);
    });

    test(`${p.path} works on direct load and refresh, with a breadcrumb`, async ({ page }) => {
      await page.goto(p.path);
      await expect(page.getByRole('heading', { level: 1, name: p.h1 })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: p.h1 })).toBeVisible();
    });
  }

  test('the footer links to all four pages and each link navigates', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    for (const p of PAGES) await expect(footer.locator(`a[href="${p.path}"]`)).toBeVisible();
    await footer.locator('a[href="/privacy-policy"]').click();
    await expect(page).toHaveURL(/\/privacy-policy$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
  });

  test('the privacy policy lists tools by where they really process files', async ({ page }) => {
    await page.goto('/privacy-policy');
    const main = page.locator('#main-content');
    // The heading's parent <div> holds that group's heading, note and list of tool links.
    const group = (title: string) => main.getByRole('heading', { name: title }).locator('xpath=..');
    await expect(main.getByRole('heading', { name: 'Processed on the FileZyro server' })).toBeVisible();
    await expect(group('Processed on the FileZyro server').getByRole('link', { name: 'Passport Photo Maker' })).toBeVisible();
    // Browser-only tools must not appear in the server group, and vice versa.
    await expect(group('Processed in your browser only').getByRole('link', { name: 'Passport Photo Maker' })).toHaveCount(0);
    await expect(group('Processed in your browser only').getByRole('link', { name: 'Word & Character Counter' })).toBeVisible();
    await expect(group('Processed on the FileZyro server').getByRole('link', { name: 'Word & Character Counter' })).toHaveCount(0);
  });

  test('contact shows the owner-supplied email and phone as working links', async ({ page }) => {
    await page.goto('/contact');
    const main = page.locator('#main-content');
    await expect(main.locator('a[href="mailto:rirtshivchandra@gmail.com"]')).toBeVisible();
    await expect(main.locator('a[href="tel:+918210196406"]')).toHaveText('+91 82101 96406');
  });

  test('contact details are in the prerendered HTML and the organisation JSON-LD', async ({ request }) => {
    const contact = await (await request.get('/contact')).text();
    expect(contact).toContain('rirtshivchandra@gmail.com');
    expect(contact).toContain('tel:+918210196406');
    const home = await (await request.get('/')).text();
    expect(home).toContain('"contactPoint"');
    expect(home).toContain('+918210196406');
  });

  test('an unknown URL is a real 404 that is not indexable', async ({ request }) => {
    const res = await request.get('/definitely-not-a-page');
    expect(res.status()).toBe(404);
    expect(await res.text()).toMatch(/noindex/);
  });

  test('robots.txt blocks the API and points to the sitemap that lists the new pages', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap: https://filezyro.com/sitemap.xml');
    const sitemap = await (await request.get('/sitemap.xml')).text();
    for (const p of PAGES) expect(sitemap).toContain(`<loc>https://filezyro.com${p.path}</loc>`);
  });
});
