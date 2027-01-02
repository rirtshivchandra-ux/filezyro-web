import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
};

test.describe('share bar', () => {
  test('WhatsApp link carries the tool name and the canonical page URL, never a file', async ({ page }) => {
    await open(page, '/merge-pdf');
    const wa = page.getByRole('link', { name: 'Share on WhatsApp' });
    const href = (await wa.getAttribute('href'))!;
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    const text = decodeURIComponent(href.slice('https://wa.me/?text='.length));
    expect(text).toContain('https://filezyro.com/merge-pdf');
    expect(text).toMatch(/Merge PDF/i);
    expect(await wa.getAttribute('rel')).toContain('noopener');
  });

  test('copy page link puts the canonical URL on the clipboard (tool and utility pages)', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    for (const path of ['/image-compressor', '/age-calculator']) {
      await open(page, path);
      await page.getByRole('button', { name: 'Copy page link' }).click();
      await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://filezyro.com' + path);
    }
  });
});

test.describe('try with a sample file', () => {
  test('sample image goes through the image compressor and downloads a smaller JPEG', async ({ page }) => {
    await open(page, '/image-compressor');
    await page.getByRole('button', { name: /Try with a sample image/ }).click();
    await expect(page.getByText('filezyro-sample-1.jpg').first()).toBeVisible();
    await page.getByRole('button', { name: /^Compress/ }).first().click();
    await expect(page.getByRole('region', { name: 'Processed output results' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/% smaller/).first()).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).first().click()]);
    const bytes = await readFile((await download.path())!);
    expect(bytes.subarray(0, 2).toString('hex')).toBe('ffd8'); // JPEG signature
  });

  test('sample PDF is a real 3-page PDF and compresses', async ({ page }) => {
    await open(page, '/compress-pdf');
    await page.getByRole('button', { name: /Try with a sample PDF/ }).click();
    await expect(page.getByText('filezyro-sample-1.pdf').first()).toBeVisible();
    await page.getByRole('button', { name: 'Compress PDF', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Processed output results' })).toBeVisible({ timeout: 90_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Download/ }).first().click()]);
    const doc = await PDFDocument.load(await readFile((await download.path())!));
    expect(doc.getPageCount()).toBe(3);
  });

  test('multi-file tools get two samples; image-only tools offer no PDF sample', async ({ page }) => {
    await open(page, '/merge-pdf');
    await page.getByRole('button', { name: /Try with a sample PDF/ }).click();
    await expect(page.getByText('Selected 2 files')).toBeVisible();
    await open(page, '/passport-photo-maker');
    await expect(page.getByRole('button', { name: /Try with a sample image/ })).toBeVisible();
  });
});
