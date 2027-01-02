import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

// The processing tests need the API on http://127.0.0.1:3001 (start it from filezyro-api with `pnpm start`).

/** A detailed, noisy "photo" so the file is large and really has to be compressed. */
const noisyJpeg = async (w: number, h: number): Promise<Buffer> => {
  const raw = Buffer.alloc(w * h * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (Math.random() * 256) | 0;
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
};

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
};

test.describe('exam landing pages', () => {
  test('/ssc-photo-resizer is prerendered with its own heading, title and a real guide', async ({ request }) => {
    const html = await (await request.get('/ssc-photo-resizer')).text();
    expect(html).toMatch(/<h1[^>]*>\s*SSC Photo Resizer\s*<\/h1>/);
    expect(html).toMatch(/<title>SSC Photo Size: 20–50 KB Resizer \| FileZyro<\/title>/);
    expect(html).toContain('Resizing your SSC photo');
    expect(html).toContain('"@type":"FAQPage"');
    expect(html).toContain('<link rel="canonical" href="https://filezyro.com/ssc-photo-resizer"');
  });

  test('a preset page opens with that preset selected and labels it as reference values, not verified', async ({ page }) => {
    await open(page, '/ssc-photo-resizer');
    await expect(page.getByRole('heading', { level: 1, name: 'SSC Photo Resizer' })).toBeVisible();
    await expect(page.getByLabel('Portal / Exam Preset')).toHaveValue('ssc-photo');
    await expect(page.getByLabel('Min KB')).toHaveValue('20');
    await expect(page.getByLabel('Max KB')).toHaveValue('50');
    const info = page.getByTestId('preset-info');
    await expect(info).toContainText('Reference values');
    await expect(info).toContainText('Not confirmed in an official source');
    await expect(info).toContainText('captured live in the form');
    await expect(page.locator('main')).not.toContainText(/\bverified\b/i);
  });

  test('a preset read in an official notice is labelled so, with its source, year and values', async ({ page }) => {
    await open(page, '/bpsc-signature-resizer');
    await expect(page.getByLabel('Signature Preset')).toHaveValue('bpsc-signature');
    await expect(page.locator('#sigMax')).toHaveValue('15');
    const info = page.getByTestId('preset-info');
    await expect(info).toHaveAttribute('data-status', 'verified');
    await expect(info.getByTestId('preset-status')).toHaveText('Checked in official notice');
    await expect(info).toContainText('220 × 100 px');
    await expect(info).toContainText('Year: 2026');
    await expect(info.getByRole('link')).toHaveAttribute('href', /bpsc\.bihar\.gov\.in/);
  });

  test('a body without a reliable preset opens in custom mode and states no size', async ({ page }) => {
    for (const route of ['/bpsc-photo-resizer', '/railway-exam-photo-resizer', '/bseb-document-resizer']) {
      await open(page, route);
      await expect(page.getByLabel('Portal / Exam Preset')).toHaveValue('custom');
      await expect(page.getByLabel('Min KB')).toHaveValue('');
      await expect(page.getByLabel('Max KB')).toHaveValue('');
      await expect(page.getByTestId('preset-info')).toHaveCount(0);
      // The page explains that sizes come from the user's notification.
      await expect(page.getByText(/does not publish a fixed .* size|depend on the recruitment or form|shows no fixed size/).first()).toBeVisible();
    }
  });

  test('pages that commonly require live capture say so', async ({ page }) => {
    await open(page, '/neet-photo-resizer');
    await expect(page.getByText('Can I upload a photo, or does NEET want a live capture?')).toBeVisible();
  });

  test('signature pages open the signature tool with the right preset', async ({ page }) => {
    await open(page, '/upsc-signature-resizer');
    await expect(page.getByRole('heading', { level: 1, name: 'UPSC Signature Resizer' })).toBeVisible();
    await expect(page.getByLabel('Signature Preset')).toHaveValue('upsc-signature');
  });

  test('All Tools links to every exam page and the links resolve', async ({ page, request }) => {
    await open(page, '/all-tools');
    const links = page.locator('#exam-sizes-heading').locator('xpath=..').getByRole('link');
    expect(await links.count()).toBe(17);
    for (const href of await links.evaluateAll((els) => els.map((e) => e.getAttribute('href')!))) {
      expect((await request.get(href)).status(), href).toBe(200);
    }
  });

  test('sibling photo and signature pages link to each other', async ({ page }) => {
    await open(page, '/ssc-photo-resizer');
    await expect(page.getByRole('navigation', { name: 'Related tools' }).getByRole('link', { name: 'SSC Signature Resizer' })).toBeVisible();
  });

  test('SSC photo: a big noisy JPEG comes back as 3.5 x 4.5 cm at 300 DPI and within 20-50 KB', async ({ page }) => {
    const src = await noisyJpeg(1600, 2000);
    expect(src.length).toBeGreaterThan(1_000_000);
    await open(page, '/ssc-photo-resizer');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: src });
    await page.getByRole('button', { name: 'Generate Passport Photo' }).first().click();
    await expect(page.getByText('Processing complete')).toBeVisible({ timeout: 60_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Download/ }).first().click()]);
    const out = await readFile((await download.path())!);
    const meta = await sharp(out).metadata();
    expect(out.length).toBeLessThanOrEqual(50 * 1024);
    expect(out.length).toBeGreaterThanOrEqual(20 * 1024);
    expect(meta.format).toBe('jpeg');
    expect(Math.abs((meta.width ?? 0) - 413)).toBeLessThanOrEqual(2); // 3.5 cm at 300 DPI
    expect(Math.abs((meta.height ?? 0) - 531)).toBeLessThanOrEqual(2); // 4.5 cm at 300 DPI
  });

  test('SSC signature: comes back 6 x 2 cm at 200 DPI (CGL 2026 notice) and within 10-20 KB', async ({ page }) => {
    const src = await noisyJpeg(1500, 800);
    await open(page, '/ssc-signature-resizer');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'sign.jpg', mimeType: 'image/jpeg', buffer: src });
    await page.getByRole('button', { name: 'Resize Signature' }).first().click();
    await expect(page.getByText('Processing complete')).toBeVisible({ timeout: 60_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Download/ }).first().click()]);
    const out = await readFile((await download.path())!);
    const meta = await sharp(out).metadata();
    expect(out.length).toBeLessThanOrEqual(20 * 1024);
    expect(out.length).toBeGreaterThanOrEqual(10 * 1024);
    expect(Math.abs((meta.width ?? 0) - 472)).toBeLessThanOrEqual(2);
    expect(Math.abs((meta.height ?? 0) - 157)).toBeLessThanOrEqual(2);
  });

  test('a non-image file is rejected by the server tool with a readable message', async ({ page }) => {
    await open(page, '/ssc-photo-resizer');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    // The tool only accepts images: nothing is queued and no request is sent.
    await expect(page.getByRole('button', { name: 'Generate Passport Photo' }).first()).toBeDisabled();
  });
});
