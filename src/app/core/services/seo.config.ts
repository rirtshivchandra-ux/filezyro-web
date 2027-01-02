/**
 * Central SEO configuration. Every page goes through SeoService, which reads these defaults, so
 * robots policy, social image and page-type rules live in one place instead of in each component.
 */
export const SEO_DEFAULTS = {
  /** Indexable pages. `max-image-preview:large` lets Google show the full preview image. */
  robotsIndex: 'index,follow,max-image-preview:large',
  /** Used by the 404 page and anything else that must stay out of the index. */
  robotsNoIndex: 'noindex, nofollow',
  socialImagePath: '/brand-icon.png?v=4',
  twitterCard: 'summary',
  ogType: 'website',
  defaultLocale: 'en_US',
} as const;

export type SeoPageType = 'home' | 'collection' | 'tool' | 'about' | 'contact' | 'page';

export interface SeoBreadcrumb {
  name: string;
  /** Site-relative path, e.g. `/all-tools`. */
  path: string;
}

export interface SeoFaq {
  question: string;
  answer: string;
}

/** Schema.org node type for the page's main entity, by page type. */
export const SCHEMA_TYPE_BY_PAGE: Record<Exclude<SeoPageType, 'home'>, string> = {
  collection: 'CollectionPage',
  tool: 'WebApplication',
  about: 'AboutPage',
  contact: 'ContactPage',
  page: 'WebPage',
};

/** Pages in this list are informational, so they get a Home > Name trail rather than Home > All tools > Name. */
export const INFO_PAGE_TYPES: ReadonlySet<SeoPageType> = new Set(['about', 'contact', 'page']);

/** Normalises a path for use as a canonical URL: no query, no hash, no trailing slash (except "/"). */
export function normalizeSeoPath(path: string): string {
  const clean = (path.split(/[?#]/, 1)[0] || '/').replace(/\/{2,}/g, '/');
  const withSlash = clean.startsWith('/') ? clean : `/${clean}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : '/';
}
