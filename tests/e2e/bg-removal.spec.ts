import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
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

/** Clicks a download button and returns the file name and bytes. */
async function download(page: Page, button: Locator): Promise<{ name: string; bytes: Buffer }> {
  const [dl] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return { name: dl.suggestedFilename(), bytes: await readFile((await dl.path())!) };
}

/** RGBA pixel reader for a PNG or JPEG. */
async function pixels(bytes: Buffer) {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { info, at: (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)] };
}

test.describe('AI background remover: preview, cached mask, progress, samples, touch-up', () => {
  test.setTimeout(240_000);
  const firstDownload = (page: Page) => page.getByRole('button', { name: 'Download', exact: true }).first();
  const afterImg = (page: Page) => page.locator('app-comparison-slider [data-layer=after] img');
  const runs = (page: Page) => page.locator('app-remove-background').getAttribute('data-inference-runs');

  /** Runs `action` and waits until the output preview has been replaced with a freshly composited image. */
  async function expectRecomposite(page: Page, action: () => Promise<void>) {
    const before = await afterImg(page).getAttribute('src');
    await action();
    await expect(afterImg(page)).not.toHaveAttribute('src', before ?? '');
  }

  test('transparent preview: removed areas show the checkerboard, not the original photo', async ({ page }) => {
    await open(page, '/remove-background');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await portrait() });
    await page.getByRole('radio', { name: /Transparent/ }).click();
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    await expect(page.getByRole('region', { name: 'Processed output results' })).toBeVisible({ timeout: 150_000 });

    const viewport = page.getByTestId('comparison-viewport');
    await expect(viewport.locator('[data-layer=before]')).toHaveAttribute('style', /inset\(0(px)? 50% 0(px)? 0(px)?\)/);
    await expect(viewport.locator('[data-layer=after]')).toHaveAttribute('style', /inset\(0(px)? 0(px)? 0(px)? 50%\)/);
    await expect(afterImg(page)).toHaveJSProperty('complete', true);

    // Top-right corner of the picture is wall (removed) and lies on the output side of the split.
    const box = (await afterImg(page).boundingBox())!;
    const clip = { x: box.x + box.width - 44, y: box.y + 6, width: 36, height: 36 };
    const whiteShare = async () => {
      const { data, info } = await sharp(await page.screenshot({ clip })).raw().toBuffer({ resolveWithObject: true });
      let white = 0;
      for (let i = 0; i < data.length; i += info.channels) if (data[i] > 245 && data[i + 1] > 245 && data[i + 2] > 245) white++;
      return white / (info.width * info.height);
    };
    // The grey wall (#cfd3d6) has no white pixels; the checkerboard is half white.
    expect(await whiteShare(), 'checkerboard shows through the transparent output').toBeGreaterThan(0.25);
    await page.locator('app-comparison-slider input[type=range]').fill('100');
    await expect(viewport.locator('[data-layer=after]')).toHaveAttribute('style', /inset\(0(px)? 0(px)? 0(px)? 100%\)/);
    expect(await whiteShare(), 'original wall on the before side').toBeLessThan(0.02);
  });

  test('changing the background reuses the cached mask: white, blue, transparent and custom without re-running the AI', async ({ page }) => {
    await open(page, '/remove-background');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await portrait() });
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    await expect(page.getByRole('region', { name: 'Processed output results' })).toBeVisible({ timeout: 150_000 });
    expect(await runs(page)).toBe('1');

    let out = await download(page, firstDownload(page));
    expect(out.name).toBe('me-no-background.jpg');
    let img = await pixels(out.bytes);
    expect(img.at(10, 10).slice(0, 3).every((c) => c > 240), 'white corner').toBe(true);
    const skin = img.at(300, 300);
    expect(skin[2], 'face kept').toBeLessThan(200);

    const note = page.getByTestId('bg-note');
    await expectRecomposite(page, () => page.getByRole('radio', { name: /^Blue/ }).click());
    await expect(note).toHaveText(/did not need to run again/);
    out = await download(page, firstDownload(page));
    img = await pixels(out.bytes);
    const [r, g, b] = img.at(10, 10);
    expect(b).toBeGreaterThan(190);
    expect(r).toBeLessThan(60);
    expect(g).toBeGreaterThan(80);
    expect(Math.abs(img.at(300, 300)[2] - skin[2]), 'same cut-out').toBeLessThan(25);

    await expectRecomposite(page, () => page.getByRole('radio', { name: /Transparent/ }).click());
    out = await download(page, firstDownload(page));
    expect(out.name).toBe('me-no-background.png');
    img = await pixels(out.bytes);
    expect(img.at(10, 10)[3]).toBeLessThan(60);
    expect(img.at(300, 300)[3]).toBeGreaterThan(200);

    await expectRecomposite(page, () => page.getByRole('radio', { name: /Custom colour/ }).click());
    await expectRecomposite(page, () => page.locator('#bgCustom').fill('#00aa44'));
    out = await download(page, firstDownload(page));
    expect(out.name).toBe('me-no-background.jpg');
    const [cr, cg, cb] = (await pixels(out.bytes)).at(10, 10);
    expect(cr).toBeLessThan(25);
    expect(Math.abs(cg - 0xaa)).toBeLessThan(20);
    expect(Math.abs(cb - 0x44)).toBeLessThan(20);

    // Pressing the button again uses the cached cut-out too.
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    await expect(page.getByTestId('bg-inference-progress')).toHaveAttribute('data-state', 'done');
    expect(await runs(page), 'the model ran once in total').toBe('1');
  });

  test('sample portraits: separate download and AI progress, batch of two, ZIP with both cut-outs', async ({ page }) => {
    await page.addInitScript(() => {
      const log: Array<{ d: string; i: string }> = [];
      (window as unknown as { __bgLog: typeof log }).__bgLog = log;
      let last = '';
      new MutationObserver(() => {
        const d = document.querySelector('[data-testid=bg-download-text]')?.textContent?.trim() ?? '';
        const i = document.querySelector('[data-testid=bg-inference-text]')?.textContent?.trim() ?? '';
        if (d && `${d}|${i}` !== last) {
          last = `${d}|${i}`;
          log.push({ d, i });
        }
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await open(page, '/remove-background');
    await page.getByRole('button', { name: 'No photo handy? Try with a sample portrait' }).click();
    await expect(page.getByText('filezyro-sample-portrait-1.jpg').first()).toBeVisible();
    await expect(page.getByText('filezyro-sample-portrait-2.jpg').first()).toBeVisible();
    await expect(page.getByTestId('bg-download-text')).toHaveText('Starts when you remove a background');
    await page.getByRole('radio', { name: /Transparent/ }).click();
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    await expect(page.getByTestId('bg-inference-text')).toHaveText('Done: 2 photo(s)', { timeout: 150_000 });
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toHaveCount(2);

    const log = await page.evaluate(() => (window as unknown as { __bgLog: Array<{ d: string; i: string }> }).__bgLog);
    const downloading = log.filter((e) => /^Downloading: [\d.]+ of 18\.5 MB$/.test(e.d));
    expect(downloading.length, JSON.stringify(log.slice(0, 8))).toBeGreaterThan(1);
    expect(downloading.every((e) => e.i === 'Waits for the model'), 'AI step waits while the model downloads').toBe(true);
    const running = log.filter((e) => /^Removing background: photo \d of 2$/.test(e.i));
    expect(running.map((e) => e.i)).toEqual(expect.arrayContaining(['Removing background: photo 1 of 2', 'Removing background: photo 2 of 2']));
    expect(running.every((e) => e.d.startsWith('Ready')), 'download finished before the AI ran').toBe(true);
    expect(await runs(page)).toBe('2');
    // The AI found a subject in both generated portraits (otherwise a warning note appears).
    await expect(page.getByTestId('bg-note')).toHaveCount(0);

    const zip = await download(page, page.getByRole('button', { name: 'Download All as ZIP' }));
    expect(zip.name).toBe('filezyro-no-background.zip');
    const archive = await JSZip.loadAsync(zip.bytes);
    expect(Object.keys(archive.files).sort()).toEqual(['filezyro-sample-portrait-1-no-background.png', 'filezyro-sample-portrait-2-no-background.png']);
    for (const name of Object.keys(archive.files)) {
      const img = await pixels(await archive.files[name].async('nodebuffer'));
      expect([img.info.width, img.info.height]).toEqual([900, 1125]);
      expect(img.at(870, 300)[3], `${name}: background removed`).toBeLessThan(60);
      expect(img.at(450, 450)[3], `${name}: face kept`).toBeGreaterThan(200);
      expect(img.at(450, 1000)[3], `${name}: shoulders kept`).toBeGreaterThan(200);
    }
  });

  test('manual erase and restore change the download; undo returns to the AI cut-out', async ({ page }) => {
    await open(page, '/remove-background');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await portrait() });
    await page.getByRole('button', { name: 'Remove background' }).first().click();
    await expect(page.getByRole('region', { name: 'Processed output results' })).toBeVisible({ timeout: 150_000 });
    const faceBefore = (await pixels((await download(page, firstDownload(page))).bytes)).at(300, 300);
    expect(faceBefore[2]).toBeLessThan(200);

    await page.getByRole('button', { name: 'Edit cut-out' }).click();
    const canvas = page.getByTestId('bg-edit-canvas');
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveJSProperty('width', 600);
    await page.getByTestId('bg-brush-size').fill('80');
    // Downloads scroll the page, so measure the canvas (after bringing it into view) before each stroke.
    const stroke = async () => {
      await canvas.scrollIntoViewIfNeeded();
      const box = (await canvas.boundingBox())!;
      const s = box.width / 600;
      const cx = box.x + 300 * s;
      const cy = box.y + 300 * s;
      await page.mouse.move(cx - 30, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 30, cy, { steps: 6 });
      await page.mouse.up();
    };

    await expectRecomposite(page, stroke); // Erase is the default brush
    await expect(page.getByTestId('bg-note')).toHaveText('Touch-up applied to the download.');
    const erased = (await pixels((await download(page, firstDownload(page))).bytes)).at(300, 300);
    expect(erased.slice(0, 3).every((c) => c > 240), `erased face is white background: ${erased}`).toBe(true);

    await page.getByRole('radio', { name: 'Restore' }).click();
    await expectRecomposite(page, stroke);
    const restored = (await pixels((await download(page, firstDownload(page))).bytes)).at(300, 300);
    expect(restored[2], `restored face: ${restored}`).toBeLessThan(200);

    // Restore also brings back wall the AI removed.
    const wallStroke = async () => {
      await canvas.scrollIntoViewIfNeeded();
      const box = (await canvas.boundingBox())!;
      const s = box.width / 600;
      await page.mouse.move(box.x + 30 * s, box.y + 30 * s);
      await page.mouse.down();
      await page.mouse.move(box.x + 60 * s, box.y + 30 * s, { steps: 4 });
      await page.mouse.up();
    };
    await expectRecomposite(page, wallStroke);
    const wall = (await pixels((await download(page, firstDownload(page))).bytes)).at(40, 30);
    expect(wall[0], `restored wall: ${wall}`).toBeLessThan(230);

    await expectRecomposite(page, () => page.getByRole('button', { name: 'Undo all touch-ups' }).click());
    const undone = (await pixels((await download(page, firstDownload(page))).bytes)).at(40, 30);
    expect(undone.slice(0, 3).every((c) => c > 240), `undo brings back the white background: ${undone}`).toBe(true);
    expect(await runs(page)).toBe('1');
  });
});
