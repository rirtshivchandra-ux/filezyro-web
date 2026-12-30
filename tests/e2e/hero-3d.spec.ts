import { expect, test, type Page } from '@playwright/test';

const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

// A software GL backend, so the 3D scene can run in headless Chromium. Must be file-level (it relaunches the browser).
test.use({ launchOptions: { args: GL_ARGS } });

const hydrated = async (page: Page) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
};
const stage = (page: Page) => page.locator('.hero-stage');

test.describe('home hero: prerendered page', () => {
  test('the HTML a crawler receives has the headline and the CSS paper stack, and no canvas', async ({ request }) => {
    const html = await (await request.get('/')).text();
    expect(html).toContain('hero-title');
    expect(html).toMatch(/Free<\/span>[\s\S]*Online<\/span>[\s\S]*Image,<\/span>[\s\S]*PDF<\/span>[\s\S]*Excel<\/span>[\s\S]*Tools<\/span>/);
    expect(html).toContain('hs--pdf');
    expect(html).toContain('hs--excel');
    expect(html).toContain('hs--image');
    expect(html).not.toContain('<canvas');
    expect(html).not.toContain('three');
  });
});

test.describe('home hero: reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('shows the static hero: no canvas, no WebGL chunk, everything visible', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (r) => scripts.push(r.url()));
    await hydrated(page);
    await expect(page.locator('h1')).toContainText('Free Online Image, PDF & Excel Tools');
    await expect(stage(page)).toHaveAttribute('data-motion', 'static');
    await expect(stage(page)).toHaveAttribute('data-reason', 'reduced-motion');
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(page.locator('.hs--image')).toBeVisible();
    await expect(page.getByRole('button', { name: /Pause animation/ })).toHaveCount(0);
    // the 3D and GSAP code is never downloaded for these visitors
    await page.waitForTimeout(1500);
    expect(scripts.filter((u) => /hero-scene|home-motion/.test(u))).toEqual([]);
    // cards below the fold are not hidden waiting for an animation
    await expect(page.getByRole('heading', { name: 'Excel & data tools' })).toBeVisible();
    expect(await page.locator('[data-reveal]').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  });
});

test.describe('home hero: switched off by the visitor', () => {
  test('fs-motion=off keeps the CSS hero', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fs-motion', 'off'));
    await hydrated(page);
    await expect(stage(page)).toHaveAttribute('data-reason', 'user-off');
    await expect(page.locator('canvas')).toHaveCount(0);
  });
});

test.describe('home hero: full motion', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fs-motion', 'full'));
  });

  test('loads the 3D scene after hydration, then fades the CSS sheets out', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await hydrated(page);
    await expect(stage(page)).toHaveAttribute('data-motion', 'webgl', { timeout: 15000 });
    await expect(page.locator('canvas.hero-canvas')).toHaveCount(1);
    await expect(page.locator('canvas.hero-canvas')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('.hero-fan')).toHaveClass(/hero-fan--hidden/);
    // the canvas draws real content: it is not a single flat colour
    const box = (await page.locator('canvas.hero-canvas').boundingBox())!;
    expect(box.width).toBeGreaterThan(200);
    expect(box.height).toBeGreaterThan(200);
    const png = await page.locator('canvas.hero-canvas').screenshot();
    expect(png.length).toBeGreaterThan(20_000);
    expect(errors).toEqual([]);
  });

  test('hovering a headline word brings that sheet forward', async ({ page }) => {
    await hydrated(page);
    await expect(stage(page)).toHaveAttribute('data-motion', 'webgl', { timeout: 15000 });
    await page.locator('.hero-word[data-sheet="pdf"]').hover();
    await expect(page.locator('.hs--pdf')).toHaveClass(/is-focus/);
    await page.locator('.hero-title').hover({ position: { x: 5, y: 5 } });
    await page.mouse.move(5, 400);
    await expect(page.locator('.hs--pdf')).not.toHaveClass(/is-focus/);
  });

  test('the pause control stops the animation, is remembered, and can be reversed', async ({ page }) => {
    await hydrated(page);
    await expect(stage(page)).toHaveAttribute('data-motion', 'webgl', { timeout: 15000 });
    const btn = page.getByRole('button', { name: /animation/ });
    await expect(btn).toHaveText('Pause animation');
    await btn.click();
    await expect(btn).toHaveText('Play animation');
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /animation/ })).toHaveText('Play animation', { timeout: 15000 });
    await page.getByRole('button', { name: /animation/ }).click();
    await expect(page.getByRole('button', { name: /animation/ })).toHaveText('Pause animation');
  });

  test('leaving the page removes the canvas and coming back creates exactly one', async ({ page }) => {
    await hydrated(page);
    await expect(page.locator('canvas.hero-canvas')).toHaveCount(1, { timeout: 15000 });
    await page.getByRole('link', { name: 'All Tools' }).first().click();
    await expect(page).toHaveURL(/all-tools/);
    await expect(page.locator('canvas')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('canvas.hero-canvas')).toHaveCount(1, { timeout: 15000 });
  });

  test('cards below the fold reveal as they scroll into view and end fully visible', async ({ page }) => {
    await hydrated(page);
    await expect(stage(page)).toHaveAttribute('data-motion', 'webgl', { timeout: 15000 });
    const card = page.locator('[data-reveal]').nth(0);
    await card.scrollIntoViewIfNeeded();
    await expect(async () => {
      expect(await card.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    }).toPass({ timeout: 5000 });
    await expect(page.getByRole('heading', { name: 'Image tools', exact: true })).toBeVisible();
  });

  test('dropping a PDF on the drop box still opens the PDF tool', async ({ page }) => {
    await hydrated(page);
    await expect(stage(page)).toHaveAttribute('data-motion', 'webgl', { timeout: 15000 });
    const dt = await page.evaluateHandle(() => {
      const d = new DataTransfer();
      d.items.add(new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' }));
      return d;
    });
    const drop = page.locator('label:has(input[type=file])').first();
    await drop.dispatchEvent('dragover', { dataTransfer: dt });
    await drop.dispatchEvent('drop', { dataTransfer: dt });
    await expect(page).toHaveURL(/split-pdf/);
  });
});

test.describe('home hero: layout', () => {
  test.use({ viewport: { width: 375, height: 800 } });
  test('no horizontal overflow on a phone and the headline wraps inside the screen', async ({ page }) => {
    await hydrated(page);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    const h1 = (await page.locator('h1').boundingBox())!;
    expect(h1.x + h1.width).toBeLessThanOrEqual(375);
  });
});
