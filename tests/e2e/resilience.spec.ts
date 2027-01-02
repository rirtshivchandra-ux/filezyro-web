import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

const open = async (page: Page, path: string) => {
  const res = await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
  return res;
};

const portrait = () => sharp({ create: { width: 600, height: 800, channels: 3, background: '#c99272' } }).jpeg().toBuffer();

test.describe('resilience: pages do not depend on the processing API', () => {
  test('with the API unreachable, a server tool page still renders fully and processing fails with a readable message', async ({ page }) => {
    await page.route('**/api/**', (route) => route.abort('connectionrefused'));
    const res = await open(page, '/passport-photo-maker');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: await portrait() });
    await page.getByRole('button', { name: 'Generate Passport Photo' }).first().click();
    await expect(page.getByRole('alert').filter({ hasText: /.{10,}/ }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Processing complete')).toHaveCount(0);

    // Unrelated tools are unaffected.
    const other = await open(page, '/word-counter');
    expect(other?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('the edge Worker’s 502 JSON is shown to the user as its message', async ({ page }) => {
    await page.route('**/api/**', (route) =>
      route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ statusCode: 502, errorCode: 'API_UNREACHABLE', message: 'The processing server is not reachable right now. Please try again in a minute.', requestId: 'cf-test-ray' }),
      }),
    );
    await open(page, '/passport-photo-maker');
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: await portrait() });
    await page.getByRole('button', { name: 'Generate Passport Photo' }).first().click();
    await expect(page.getByText('The processing server is not reachable right now').first()).toBeVisible({ timeout: 20_000 });
  });

  test('unknown URLs are a real 404 with noindex, not a soft 404', async ({ page }) => {
    for (const path of ['/no-such-tool', '/word-counter/extra', '/Word-Counter']) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    }
  });
});
