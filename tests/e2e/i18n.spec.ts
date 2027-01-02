import { expect, test, type Page } from '@playwright/test';

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
};

test.describe('English / Hindi', () => {
  test('prerendered HTML is English and lang="en"; switching changes the interface, html lang and og:locale', async ({ page }) => {
    await open(page, '/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
    await page.getByRole('button', { name: 'Switch to Hindi' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('navigation', { name: 'मुख्य नेविगेशन' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'सभी टूल' }).first()).toBeVisible();
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'hi_IN');
    // footer is translated too
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'गोपनीयता नीति' })).toBeVisible();
    // and back
    await page.getByRole('button', { name: 'हिन्दी में बदलें' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  });

  test('the choice is remembered and a reload hydrates cleanly', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text()));
    await open(page, '/all-tools');
    await page.getByRole('button', { name: 'Switch to Hindi' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('navigation', { name: 'मुख्य नेविगेशन' })).toBeVisible();
    expect(problems.filter((p) => !/favicon|analytics|Failed to load resource/i.test(p))).toEqual([]);
  });

  test('tool page labels, validation messages and age errors appear in Hindi', async ({ page }) => {
    await open(page, '/age-calculator');
    await page.getByRole('button', { name: 'Switch to Hindi' }).click();
    await expect(page.getByLabel(/जन्म तिथि/)).toBeVisible();
    await page.getByLabel(/जन्म तिथि/).fill('29/02/2023');
    await expect(page.getByRole('alert')).toContainText('2023 में 29 फ़रवरी नहीं होती');
    await page.getByLabel(/जन्म तिथि/).fill('31/04/2024');
    await expect(page.getByRole('alert')).toContainText('अप्रैल 2024 में 30 दिन होते हैं');
    await page.getByLabel(/जन्म तिथि/).fill('01/01/2999');
    await expect(page.getByRole('alert')).toContainText('भविष्य की नहीं');
    await page.getByLabel(/जन्म तिथि/).fill('01/01/2000');
    await page.getByLabel(/इस तारीख़ पर आयु/).fill('10/03/2024');
    await expect(page.getByText('24 वर्ष, 2 महीने, 9 दिन')).toBeVisible();

    await open(page, '/merge-pdf');
    await expect(page.getByText('शुरू करने के लिए फ़ाइलें चुनें या यहाँ छोड़ें')).toBeVisible();
    await expect(page.getByRole('link', { name: 'WhatsApp पर साझा करें' })).toBeVisible();
    await page.getByRole('button', { name: /नमूना PDF से आज़माएँ/ }).click();
    await expect(page.getByText('2 फ़ाइलें चुनी गईं')).toBeVisible();
    // an unsupported file gets a translated warning
    await page.locator('input[type=file]').first().setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(page.getByText('कुछ फ़ाइलें छोड़ दी गईं')).toBeVisible();
    await expect(page.getByText('notes.txt: यहाँ इस प्रकार की फ़ाइल समर्थित नहीं है')).toBeVisible();
  });

  test('prerendered pages stay English for crawlers even if a visitor chose Hindi', async ({ request }) => {
    const html = await (await request.get('/merge-pdf')).text();
    expect(html).toMatch(/<html[^>]*lang="en"/);
    expect(html).toContain('Primary navigation');
    expect(html).not.toContain('मुख्य नेविगेशन');
  });
});
