import type { SeoContentPage } from './seo-content.component';
import { PAGES } from './seo-pages';
import { PRIORITY_GUIDES } from './priority-guides';
import { landingGuideForPath } from '../../features/government-tools/landing-guides';

/** Guide for a route, or null. Lives in its own chunk so the guide text stays out of the initial bundle. */
export function guideForPath(url: string): SeoContentPage | null {
  const path = url.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  return PRIORITY_GUIDES[path] ?? PAGES[path] ?? landingGuideForPath(path);
}
