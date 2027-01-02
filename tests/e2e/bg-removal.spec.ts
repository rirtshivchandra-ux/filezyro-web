import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

/** A simple "portrait": a person-shaped figure (head + shoulders, with shading) on a plain grey wall. */
async function portrait(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750">
    <defs><radialGradient id="skin" cx="45%" cy="40%" r="60%"><stop offset="0" stop-color="#e0ac85"/><stop offset="1" stop-color="#9c6b4e"/></radialGradient>
    <linearGradient id="shirt" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#1d3f8a"/><stop offset="1" stop-color="#0f2250"/></linearGradient></defs>
    <rect width="600" height="750" fill="#cfd3d6"/>
    <path d="M60 750 C80 560 190 500 300 500 C410 500 520 560 540 750 Z" fill="url(#shirt)"/>
    <rect x="255" y="400" width="90" height="120" fill="#b67c5a"/>
    <ellipse cx="300" cy="300" rx="120" ry="155" fill="url(#skin)"/>
    <path d="M180 270 C180 140 420 140 420 270 C400 190 200 190 180 270 Z" fill="#1b1410"/>
    <ellipse cx="255" cy="300" rx="14" ry="8" fill="#2a1d17"/><ellipse cx="345" cy="300" rx="14" ry="8" fill="#2a1d17"/>
    <path d="M265 380 Q300 400 335 380" stroke="#6b3b2a" stroke-width="6" fill="none"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
};

test.describe('AI background remover (U²-Netp in the browser)', () => {
  test.setTimeout(180_000);

  test('transparent: subject kept, wall removed, nothing uploaded; model comes from this site and is cached', async ({ page }) => {
    const uploads: string[] = [];
    const modelRequests: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/')) uploads.push(r.url());
      if (/\/models\/|\/ort\//.test(r.url())) modelRequests.push(new URL(r.url()).pathname);
      if (!['http://localhost', 'blob:', 'data:'].some((p) => r.url().startsWith(p))) uploads.push(r.url());
    });
    await open(page, '/remove-background');
    await expect(page.getByRole('heading', { level: 1, name: 'AI Background Remover' })).toBeVisible();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await portrait() });
    await page.getByRole('radio', { name: /Transparent/ }).click();
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    await expect(page.getByRole('region', { name: 'Processed output results' })).toBeVisible({ timeout: 150_000 });
    const firstRunMs = Date.now() - t0;

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).first().click()]);
    expect(download.suggestedFilename()).toBe('me-no-background.png');
    const png = await readFile((await download.path())!);
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([600, 750]);
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    // wall corners gone, face and shirt kept
    for (const [x, y] of [[10, 10], [590, 10], [20, 380], [580, 380]]) expect(alphaAt(x, y), `wall ${x},${y}`).toBeLessThan(60);
    for (const [x, y] of [[300, 300], [300, 650], [200, 700]]) expect(alphaAt(x, y), `subject ${x},${y}`).toBeGreaterThan(200);

    expect(uploads).toEqual([]);
    expect(modelRequests).toContain('/models/u2netp.onnx');
    expect(modelRequests.some((p) => p.startsWith('/ort/ort-wasm-simd-threaded'))).toBe(true);
    const cached = await page.evaluate(async () => !!(await (await caches.open('filezyro-models-v1')).match('/models/u2netp.onnx')));
    expect(cached).toBe(true);
    console.log(`first run (download model + runtime + inference): ${firstRunMs} ms`);

    // Second run reuses the session: white background, fast, JPEG.
    await page.getByRole('radio', { name: /^White/ }).click();
    const t1 = Date.now();
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).first().click()]);
    const secondRunMs = Date.now() - t1;
    expect(dl2.suggestedFilename()).toBe('me-no-background.jpg');
    const jpg = await sharp(await readFile((await dl2.path())!)).raw().toBuffer({ resolveWithObject: true });
    const px = (x: number, y: number) => [...jpg.data.subarray((y * jpg.info.width + x) * 3, (y * jpg.info.width + x) * 3 + 3)];
    for (const c of px(10, 10)) expect(c).toBeGreaterThan(240); // white corner
    console.log(`second run (session reused): ${secondRunMs} ms`);
  });

  test('blue and custom backgrounds; invalid custom colour is refused; before/after preview shows', async ({ page }) => {
    await open(page, '/remove-background');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await portrait() });
    await page.getByRole('radio', { name: /Custom colour/ }).click();
    await page.locator('#bgCustom').fill('green');
    await expect(page.getByRole('alert').filter({ hasText: '#ffffff' })).toBeVisible();
    await page.locator('#bgCustom').fill('#ff0000');
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).first().click()]);
    const out = await sharp(await readFile((await dl.path())!)).raw().toBuffer({ resolveWithObject: true });
    const [r, g, b] = out.data.subarray(0, 3);
    expect(r).toBeGreaterThan(230);
    expect(g).toBeLessThan(30);
    expect(b).toBeLessThan(30);
    // before/after slider has both images
    await expect(page.locator('app-comparison-slider img')).toHaveCount(2);

    await page.getByRole('radio', { name: /^Blue/ }).click();
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    const [dl3] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).first().click()]);
    const blue = await sharp(await readFile((await dl3.path())!)).raw().toBuffer({ resolveWithObject: true });
    const [br, bgc, bb] = blue.data.subarray(0, 3);
    expect(bb).toBeGreaterThan(190);
    expect(br).toBeLessThan(60);
    expect(bgc).toBeGreaterThan(80);
  });

  test('low-memory devices get a clear message instead of a crash', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'deviceMemory', { get: () => 1 }));
    await open(page, '/remove-background');
    await expect(page.getByRole('alert').filter({ hasText: 'needs about 2 GB' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove background' }).first()).toBeDisabled();
  });
});
