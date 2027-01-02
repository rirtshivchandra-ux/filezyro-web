import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Cheap, automatic accessibility floor across every page in the sitemap (not a substitute for a screen-reader pass).
const paths = [...readFileSync('public/sitemap.xml', 'utf8').matchAll(/<loc>https:\/\/filezyro\.com([^<]*)<\/loc>/g)].map((m) => m[1] || '/');

test.describe('accessibility basics', () => {
  for (const path of paths) {
    test(`${path}: form controls, buttons, images and links have names; page has a language`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'networkidle' });
      const problems = await page.evaluate(() => {
        const out: string[] = [];
        const nameOf = (el: Element): string => {
          const h = el as HTMLElement;
          const aria = h.getAttribute('aria-label')?.trim();
          if (aria) return aria;
          const by = h.getAttribute('aria-labelledby');
          if (by) {
            const t = by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
            if (t) return t;
          }
          const id = h.id;
          if (id) {
            const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
            if (l?.textContent?.trim()) return l.textContent.trim();
          }
          const wrap = h.closest('label');
          if (wrap?.textContent?.trim()) return wrap.textContent.trim();
          return (h.getAttribute('title') ?? h.textContent ?? '').trim();
        };
        const visible = (el: Element): boolean => {
          const r = (el as HTMLElement).getBoundingClientRect();
          const s = getComputedStyle(el);
          return s.visibility !== 'hidden' && s.display !== 'none' && (r.width > 0 || r.height > 0 || (el as HTMLInputElement).type === 'file');
        };
        for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea')) {
          const type = (el as HTMLInputElement).type;
          if (type === 'file' || visible(el)) if (!nameOf(el)) out.push(`unlabelled <${el.tagName.toLowerCase()} type=${type}> ${(el as HTMLElement).outerHTML.slice(0, 120)}`);
        }
        for (const el of document.querySelectorAll('button, [role=button]')) if (visible(el) && !nameOf(el)) out.push(`button without name: ${(el as HTMLElement).outerHTML.slice(0, 120)}`);
        for (const el of document.querySelectorAll('a[href]')) if (visible(el) && !nameOf(el)) out.push(`link without name: ${(el as HTMLElement).outerHTML.slice(0, 120)}`);
        for (const el of document.querySelectorAll('img')) if (!el.hasAttribute('alt')) out.push(`img without alt: ${el.outerHTML.slice(0, 100)}`);
        if (!document.documentElement.lang) out.push('html has no lang');
        return out;
      });
      expect(problems).toEqual([]);
    });
  }
});
