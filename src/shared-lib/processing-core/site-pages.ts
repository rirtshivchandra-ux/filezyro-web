/**
 * Informational (non-tool) pages. One list drives the Angular routes, prerendering, the sitemap, the
 * IIS rewrite rule and the footer links, so a page can never be routable but missing from the sitemap.
 */
/** Public contact details, supplied by the site owner for publication. One place, so the page, footer and JSON-LD agree. */
export const SITE_CONTACT = {
  email: 'rirtshivchandra@gmail.com',
  /** Digits for the tel: link (India, +91). */
  phoneE164: '+918210196406',
  phoneDisplay: '+91 82101 96406',
} as const;

export interface SitePageDefinition {
  id: 'about' | 'contact' | 'privacy-policy' | 'terms-and-conditions';
  route: string;
  /** Short label used in the footer and breadcrumbs. */
  name: string;
  seoTitle: string;
  seoDescription: string;
  /** Schema.org type for the page's JSON-LD. */
  schemaType: 'AboutPage' | 'ContactPage' | 'WebPage';
  priority: string;
}

/** Date the legal pages were last revised (ISO). Shown on the pages and used as the sitemap lastmod. */
export const SITE_PAGES_UPDATED = '2027-01-02';

export const SITE_PAGES: SitePageDefinition[] = [
  {
    id: 'about',
    route: '/about',
    name: 'About FileZyro',
    seoTitle: 'About FileZyro – Free Online Image, PDF and Data Tools',
    seoDescription:
      'What FileZyro is, which tools it offers, and exactly where each one processes your files: in your browser or on the FileZyro server.',
    schemaType: 'AboutPage',
    priority: '0.5',
  },
  {
    id: 'contact',
    route: '/contact',
    name: 'Contact',
    seoTitle: 'Contact FileZyro – Support, Feedback and Bug Reports',
    seoDescription:
      'How to report a problem, suggest a tool or ask about privacy. Includes what to tell us so a bug can be reproduced quickly.',
    schemaType: 'ContactPage',
    priority: '0.5',
  },
  {
    id: 'privacy-policy',
    route: '/privacy-policy',
    name: 'Privacy Policy',
    seoTitle: 'Privacy Policy | FileZyro',
    seoDescription:
      'How FileZyro handles your files, browser storage and optional analytics, with a list of which tools process files locally and which use the server.',
    schemaType: 'WebPage',
    priority: '0.3',
  },
  {
    id: 'terms-and-conditions',
    route: '/terms-and-conditions',
    name: 'Terms & Conditions',
    seoTitle: 'Terms and Conditions | FileZyro',
    seoDescription:
      'The terms for using FileZyro: acceptable use, your responsibility for the files you process, exam-portal disclaimers and limits of liability.',
    schemaType: 'WebPage',
    priority: '0.3',
  },
];
