import { expect, test } from '@playwright/test';

// Guide text is lazy-loaded; the prerendered copy must hydrate without errors and stay in the DOM.
for (const path of ['/merge-pdf', '/image-compressor', '/ssc-photo-resizer', '/age-calculator', '/all-tools']) {
  test(`${path} hydrates without console errors and keeps its guide`, async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text());
    });
    page.on('pageerror', (e) => problems.push(String(e)));
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#main-content h1')).toHaveCount(1);
    const guideHeadings = await page.locator('#main-content h2').count();
    expect(guideHeadings).toBeGreaterThan(0);
    expect(problems.filter((p) => !/favicon|analytics|Failed to load resource/i.test(p))).toEqual([]);
  });
}
