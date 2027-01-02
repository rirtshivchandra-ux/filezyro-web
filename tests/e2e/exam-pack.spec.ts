import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import sharp from 'sharp';

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
};

async function photo(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#b9c2c9"/>
    <path d="M90 1200 C120 880 280 800 450 800 C620 800 780 880 810 1200 Z" fill="#1d3f8a"/>
    <ellipse cx="450" cy="480" rx="180" ry="235" fill="#c99272"/></svg>`;
  const raw = await sharp(Buffer.from(svg)).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < raw.data.length; i++) raw.data[i] = Math.max(0, Math.min(255, raw.data[i] + ((Math.random() * 30) | 0) - 15));
  return sharp(raw.data, { raw: raw.info }).jpeg({ quality: 95 }).toBuffer();
}
async function signature(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="400"><rect width="1000" height="400" fill="#fbfbf8"/>
    <path d="M80 260 C180 120 240 330 330 200 S480 90 560 240 S760 150 900 210" stroke="#111" stroke-width="9" fill="none"/></svg>`;
  // Paper grain, as in a real scan: a flat synthetic image compresses below any realistic minimum KB.
  const raw = await sharp(Buffer.from(svg)).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < raw.data.length; i++) raw.data[i] = Math.max(0, Math.min(255, raw.data[i] + ((Math.random() * 16) | 0) - 8));
  return sharp(raw.data, { raw: raw.info }).jpeg({ quality: 95 }).toBuffer();
}

test.describe('Exam Form Ready Pack', () => {
  test.setTimeout(180_000);

  test('JEE Main: both files are produced, measured and pass; single and ZIP downloads work', async ({ page }) => {
    await open(page, '/exam-form-ready-pack');
    await expect(page.getByRole('heading', { level: 1, name: 'Exam Form Ready Pack' })).toBeVisible();
    await page.getByLabel('Exam or form').selectOption('jee');
    await expect(page.getByTestId('preset-info')).toHaveCount(2);
    await expect(page.getByTestId('preset-status').first()).toHaveText('Checked in official notice');
    await expect(page.getByTestId('preset-info').first()).toContainText('Year: 2027');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: await photo() });
    await page.locator('input[type=file]').first().setInputFiles({ name: 'sign.jpg', mimeType: 'image/jpeg', buffer: await signature() });
    await page.getByRole('button', { name: 'Make my files' }).click();
    await expect(page.getByTestId('pack-result-photo')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('pack-result-signature')).toBeVisible();
    await expect(page.getByTestId('pack-result-photo').locator('[data-ok="false"]')).toHaveCount(0);
    await expect(page.getByTestId('pack-result-signature').locator('[data-ok="false"]')).toHaveCount(0);
    await expect(page.getByTestId('pack-result-photo')).toContainText('413 × 531 px');
    await expect(page.getByTestId('pack-result-signature')).toContainText('413 × 177 px');

    const [one] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pack-result-photo').getByRole('button', { name: /Download/ }).click()]);
    expect(one.suggestedFilename()).toBe('jee-photo.jpg');
    const meta = await sharp(await readFile((await one.path())!)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 413, 531]);

    const [zipDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download All as ZIP' }).click()]);
    const zip = await JSZip.loadAsync(await readFile((await zipDl.path())!));
    expect(Object.keys(zip.files).sort()).toEqual(['jee-photo.jpg', 'jee-signature.jpg']);
    const sig = await zip.file('jee-signature.jpg')!.async('nodebuffer');
    expect(sig.length / 1024).toBeGreaterThanOrEqual(10);
    expect(sig.length / 1024).toBeLessThanOrEqual(100);
  });

  test('SSC CGL 2026: photo is live capture, so only the signature is made (6 × 2 cm, 10–20 KB)', async ({ page }) => {
    await open(page, '/exam-form-ready-pack');
    await page.getByLabel('Exam or form').selectOption('ssc');
    await expect(page.getByTestId('pack-live-photo')).toContainText('takes your photo live');
    await expect(page.getByTestId('preset-info')).toHaveCount(1);
    await expect(page.locator('input[type=file]')).toHaveCount(1);
    await expect(page.getByLabel(/Make the photo background white with AI/)).toHaveCount(0);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'sign.jpg', mimeType: 'image/jpeg', buffer: await signature() });
    await page.getByRole('button', { name: 'Make my files' }).click();
    const card = page.getByTestId('pack-result-signature');
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card).toContainText('472 × 157 px');
    await expect(card.locator('[data-ok="false"]')).toHaveCount(0);
    await expect(page.getByTestId('pack-result-photo')).toHaveCount(0);
  });

  test('custom sizes, a failing check is shown, AI white background runs first, Hindi labels', async ({ page }) => {
    await open(page, '/exam-form-ready-pack');
    await page.getByLabel('Exam or form').selectOption('custom');
    // a 300×400 JPEG cannot reach 400 KB → the checker must flag it, not pretend
    await page.locator('#c-photo-w').fill('300');
    await page.locator('#c-photo-h').fill('400');
    await page.locator('#c-photo-min').fill('400');
    await page.locator('#c-photo-max').fill('500');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: await photo() });
    await page.locator('input[type=file]').first().setInputFiles({ name: 's.jpg', mimeType: 'image/jpeg', buffer: await signature() });
    await page.getByLabel(/Make the photo background white with AI/).check();
    await page.getByRole('button', { name: 'Make my files' }).click();
    await expect(page.getByTestId('pack-result-photo')).toBeVisible({ timeout: 150_000 });
    await expect(page.getByTestId('pack-result-photo')).toContainText('300 × 400 px');
    const sizeCheck = page.getByTestId('pack-result-photo').locator('[data-check="size"]');
    await expect(sizeCheck).toHaveAttribute('data-ok', 'false');
    await expect(page.getByText(/At least one file does not meet a requirement/)).toBeVisible();
    // the AI step whitened the wall: top-left pixel of the downloaded photo is near white
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pack-result-photo').getByRole('button', { name: /Download/ }).click()]);
    const { data } = await sharp(await readFile((await dl.path())!)).raw().toBuffer({ resolveWithObject: true });
    expect(Math.min(data[0], data[1], data[2])).toBeGreaterThan(225);

    await page.getByRole('button', { name: 'Switch to Hindi' }).click();
    await expect(page.getByLabel('परीक्षा या फ़ॉर्म')).toBeVisible();
    await expect(page.getByRole('button', { name: 'मेरी फ़ाइलें बनाएँ' })).toBeVisible();
  });

  test('fits a phone screen', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await open(page, '/exam-form-ready-pack');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await ctx.close();
  });
});
