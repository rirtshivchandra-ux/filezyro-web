import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

test.describe('mobile search', () => {
  test('home filter shows its results under the input, inside the visible screen', async ({ page }) => {
    await page.goto('/');
    const input = page.getByLabel('Filter FileZyro tools');
    await input.scrollIntoViewIfNeeded();
    await input.fill('pdf');
    const results = page.getByRole('region', { name: 'Matching tools' });
    await expect(results).toBeVisible();
    const box = (await results.boundingBox())!;
    const inputBox = (await input.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(inputBox.y + inputBox.height - 1);
    // Whole box stays on screen horizontally and its first row is reachable without scrolling the page away.
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    const first = results.getByRole('link').first();
    await expect(first).toBeInViewport();
    await first.click();
    await expect(page).not.toHaveURL(/\/$/);
  });

  test('"Show all" jumps to the full list and Escape clears the filter', async ({ page }) => {
    await page.goto('/');
    const input = page.getByLabel('Filter FileZyro tools');
    await input.fill('pdf');
    await page.getByRole('button', { name: /Show all \d+ matches/ }).click();
    await expect(page.locator('#tool-results')).toBeInViewport();
    await input.fill('zzzz-nothing');
    await expect(page.getByRole('region', { name: 'Matching tools' })).toContainText('No tools match');
    await input.press('Escape');
    await expect(page.getByRole('region', { name: 'Matching tools' })).toHaveCount(0);
  });

  test('navbar search dialog fits the phone screen', async ({ page }) => {
    await page.goto('/merge-pdf');
    await page.getByRole('button', { name: 'Search tools' }).click();
    const dialog = page.getByRole('dialog', { name: 'Search FileZyro tools' });
    await expect(dialog).toBeVisible();
    await page.getByRole('textbox', { name: 'Search tools' }).fill('pdf');
    const panel = dialog.locator('.fs-popover');
    const b = (await panel.boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(0);
    // Leaves room for an on-screen keyboard: the panel ends in the top ~60% of a 667px screen.
    expect(b.y + b.height).toBeLessThanOrEqual(667 * 0.62);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});
