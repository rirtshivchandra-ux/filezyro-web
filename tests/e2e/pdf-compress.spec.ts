import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';

/** A PDF whose pages are noisy photographs, so it is large and genuinely needs recompression. */
async function photoPdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const w = 1400;
    const h = 1000;
    const raw = Buffer.alloc(w * h * 3);
    for (let p = 0; p < raw.length; p++) raw[p] = (Math.random() * 256) | 0;
    const jpeg = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
    const img = await doc.embedJpg(jpeg);
    const page = doc.addPage([420, 300]);
    page.drawImage(img, { x: 0, y: 0, width: 420, height: 300 });
  }
  return Buffer.from(await doc.save());
}

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
};

test.describe('Compress PDF', () => {
  test('/compress-pdf-to-200kb brings a photo-heavy PDF under 200 KB and the result still opens', async ({ page }) => {
    const source = await photoPdf(3);
    expect(source.length).toBeGreaterThan(400 * 1024); // the test file really is big
    await open(page, '/compress-pdf-to-200kb');
    await expect(page.getByRole('heading', { level: 1, name: 'Compress PDF to 200 KB' })).toBeVisible();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: source });
    await page.getByRole('button', { name: 'Compress PDF', exact: true }).click();

    await expect(page.getByText(/re-saving each page as a compressed image/)).toBeVisible({ timeout: 90_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Download/ }).first().click()]);
    expect(download.suggestedFilename()).toBe('scan-compressed.pdf');
    const bytes = await readFile((await download.path())!);
    expect(bytes.length).toBeLessThanOrEqual(200 * 1024);
    expect(bytes.length).toBeGreaterThan(5 * 1024); // not an empty shell
    // Each page must carry real image data: a blank canvas would JPEG down to a few hundred bytes.
    const images = bytes.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? [];
    expect(images.length).toBe(3);
    expect(bytes.length).toBeGreaterThan(30 * 1024);
    const out = await PDFDocument.load(bytes);
    expect(out.getPageCount()).toBe(3);
    const size = out.getPage(0).getSize();
    expect(Math.round(size.width)).toBe(420);
    expect(Math.round(size.height)).toBe(300);
    await expect(page.getByText(/% smaller/).first()).toBeVisible();
  });

  test('a PDF already under the target is returned untouched and says so', async ({ page }) => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    await open(page, '/compress-pdf-to-500kb');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'tiny.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
    await page.getByRole('button', { name: 'Compress PDF', exact: true }).click();
    await expect(page.getByText(/under your 500 KB target, so it was left as it is/)).toBeVisible({ timeout: 30_000 });
  });

  test('with image conversion switched off it keeps the file and explains why the target was missed', async ({ page }) => {
    const source = await photoPdf(2);
    await open(page, '/compress-pdf-to-200kb');
    await page.getByLabel(/Allow converting pages to images/).uncheck();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: source });
    await page.getByRole('button', { name: 'Compress PDF', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: /without converting pages to images/ })).toBeVisible({ timeout: 60_000 });
  });

  test('a damaged or password-protected file gives a clear error, not a crash', async ({ page }) => {
    await open(page, '/compress-pdf');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 this is not really a pdf') });
    await page.getByRole('button', { name: 'Compress PDF', exact: true }).click();
    await expect(page.getByText(/could not be read as a PDF/)).toBeVisible({ timeout: 30_000 });
  });

  test('a custom target below the minimum is rejected before processing', async ({ page }) => {
    await open(page, '/compress-pdf');
    await page.getByLabel('Custom (KB)').fill('5');
    await expect(page.getByText('Enter a size of at least 20 KB.')).toBeVisible();
  });
});
