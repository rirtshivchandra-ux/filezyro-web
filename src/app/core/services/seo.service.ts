import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { EXAM_LANDING_META } from '@filesetu/processing-core/landing-pages';
import { TOOL_CATALOG } from '@filesetu/processing-core/tools-catalog';
import { BrandConfigService } from './brand-config.service';
import {
  INFO_PAGE_TYPES,
  SCHEMA_TYPE_BY_PAGE,
  SEO_DEFAULTS,
  SeoBreadcrumb,
  SeoFaq,
  SeoPageType,
  normalizeSeoPath,
} from './seo.config';

export type { SeoBreadcrumb, SeoFaq, SeoPageType } from './seo.config';

export interface SeoPageConfig {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  structuredDataName?: string;
  /** Overrides the default indexable robots directive. */
  robots?: string;
  /** `null` removes the canonical link and structured data (used for 404 / noindex pages). */
  canonical?: string | null;
  /** Inferred from the path when omitted: `/` is home, `/all-tools` a collection, anything else a tool. */
  type?: SeoPageType;
  /** Breadcrumb trail after "Home". Derived from the page type when omitted. */
  breadcrumbs?: SeoBreadcrumb[];
  /** Open Graph locale, e.g. `hi_IN`. */
  locale?: string;
}

/**
 * The only place that writes document metadata. It is SSR-safe (it only touches the injected
 * DOCUMENT) and idempotent: every call replaces the previous page's tags, so client-side
 * navigation never leaves stale or duplicated canonical links, robots tags or JSON-LD behind.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly titleSvc = inject(Title);
  private readonly metaSvc = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly brand = inject(BrandConfigService);
  private readonly ldId = 'filezyro-jsonld';
  private lastGraph: Record<string, unknown>[] | null = null;

  updatePageMeta(cfg: SeoPageConfig): void {
    const siteUrl = `${this.brand.siteUrl.replace(/\/+$/, '')}/`;
    const path = normalizeSeoPath(cfg.path);
    const canonicalUrl =
      cfg.canonical === null ? null : new URL(normalizeSeoPath(cfg.canonical ?? path), siteUrl).toString();
    const socialImageUrl = new URL(SEO_DEFAULTS.socialImagePath, siteUrl).toString();

    this.titleSvc.setTitle(cfg.title);
    this.metaSvc.updateTag({ name: 'description', content: cfg.description });
    if (cfg.keywords?.length) {
      this.metaSvc.updateTag({ name: 'keywords', content: cfg.keywords.join(', ') });
    } else {
      this.metaSvc.removeTag('name="keywords"');
    }
    this.metaSvc.updateTag({ name: 'robots', content: cfg.robots ?? SEO_DEFAULTS.robotsIndex });

    this.metaSvc.updateTag({ property: 'og:title', content: cfg.title });
    this.metaSvc.updateTag({ property: 'og:description', content: cfg.description });
    this.metaSvc.updateTag({ property: 'og:type', content: SEO_DEFAULTS.ogType });
    if (canonicalUrl) {
      this.metaSvc.updateTag({ property: 'og:url', content: canonicalUrl });
    } else {
      this.metaSvc.removeTag('property="og:url"');
    }
    this.metaSvc.updateTag({ property: 'og:site_name', content: this.brand.brandName });
    this.metaSvc.updateTag({ property: 'og:locale', content: cfg.locale ?? SEO_DEFAULTS.defaultLocale });
    this.metaSvc.updateTag({ property: 'og:image', content: socialImageUrl });
    this.metaSvc.updateTag({ property: 'og:image:alt', content: `${this.brand.brandName} logo` });
    this.metaSvc.updateTag({ name: 'twitter:card', content: SEO_DEFAULTS.twitterCard });
    this.metaSvc.updateTag({ name: 'twitter:title', content: cfg.title });
    this.metaSvc.updateTag({ name: 'twitter:description', content: cfg.description });
    this.metaSvc.updateTag({ name: 'twitter:image', content: socialImageUrl });

    this.writeCanonical(canonicalUrl);

    if (!canonicalUrl) {
      this.lastGraph = null;
      this.doc.getElementById(this.ldId)?.remove();
      return;
    }

    const type: SeoPageType = cfg.type ?? (path === '/' ? 'home' : path === '/all-tools' ? 'collection' : 'tool');
    const pageName = cfg.structuredDataName ?? cfg.title.replace(/\s*[|–-]\s*FileZyro\s*$/, '');
    this.lastGraph = this.buildGraph(type, pageName, cfg, siteUrl, canonicalUrl, socialImageUrl);
    this.writeGraph();
  }

  /**
   * Applies the title, description, keywords and name of a catalogued tool. Tool pages call this instead
   * of carrying their own SEO strings, so the catalogue stays the single source of truth for every
   * tool's metadata, sitemap entry and structured data.
   */
  applyTool(route: string, overrides: Partial<SeoPageConfig> = {}): void {
    const tool = TOOL_CATALOG.find((t) => t.route === route);
    if (!tool) {
      // A missing catalogue entry is a programming error; fail visibly in development, stay quiet in production.
      if (typeof ngDevMode !== 'undefined' && ngDevMode) console.error(`SeoService.applyTool: no catalogue entry for ${route}`);
      return;
    }
    this.updatePageMeta({
      title: tool.seoTitle,
      description: tool.seoDescription,
      path: tool.route,
      ...(tool.canonicalRoute ? { canonical: tool.canonicalRoute } : {}),
      keywords: tool.keywords,
      structuredDataName: tool.name,
      ...overrides,
    });
  }

  /** Same as applyTool for the exam landing pages (their metadata is derived from the preset data). */
  applyLanding(id: string): void {
    const page = EXAM_LANDING_META.find((p) => p.id === id);
    if (!page) return;
    this.updatePageMeta({
      title: page.seoTitle,
      description: page.seoDescription,
      path: page.route,
      keywords: page.keywords,
      structuredDataName: page.h1,
      breadcrumbs: [
        { name: 'All tools', path: '/all-tools' },
        { name: page.h1, path: page.route },
      ],
    });
  }

  /**
   * Adds FAQPage structured data for the page currently shown. Called by the guide component once
   * it knows which questions it renders, so the markup always matches the visible text.
   */
  setFaqs(faqs: readonly SeoFaq[]): void {
    if (!this.lastGraph) return;
    this.lastGraph = this.lastGraph.filter((node) => node['@type'] !== 'FAQPage');
    if (faqs.length) {
      this.lastGraph.push({
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.question,
          acceptedAnswer: { '@type': 'Answer', text: f.answer },
        })),
      });
    }
    this.writeGraph();
  }

  private buildGraph(
    type: SeoPageType,
    pageName: string,
    cfg: SeoPageConfig,
    siteUrl: string,
    canonicalUrl: string,
    socialImageUrl: string,
  ): Record<string, unknown>[] {
    if (type === 'home') {
      return [
        { '@type': 'WebSite', name: this.brand.brandName, url: siteUrl },
        {
          '@type': 'Organization',
          name: this.brand.brandName,
          url: siteUrl,
          logo: socialImageUrl,
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer support',
            email: this.brand.contactEmail,
            telephone: this.brand.contactPhoneE164,
          },
        },
      ];
    }

    const main: Record<string, unknown> = {
      '@type': SCHEMA_TYPE_BY_PAGE[type],
      name: pageName,
      url: canonicalUrl,
      description: cfg.description,
    };
    if (type === 'tool') {
      main['applicationCategory'] = 'UtilitiesApplication';
      main['operatingSystem'] = 'Any';
      main['offers'] = { '@type': 'Offer', price: '0', priceCurrency: 'USD' };
    }

    const trail: SeoBreadcrumb[] =
      cfg.breadcrumbs ??
      (type === 'collection' || INFO_PAGE_TYPES.has(type)
        ? [{ name: pageName, path: normalizeSeoPath(cfg.path) }]
        : [
            { name: 'All tools', path: '/all-tools' },
            { name: pageName, path: normalizeSeoPath(cfg.path) },
          ]);
    const items = [{ name: 'Home', path: '/' }, ...trail];
    const breadcrumb = {
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: item.name,
        item: new URL(item.path, siteUrl).toString(),
      })),
    };
    return [main, breadcrumb];
  }

  private writeCanonical(canonicalUrl: string | null): void {
    // Remove every existing canonical first so a static one in index.html can never produce a duplicate.
    const existing = Array.from(this.doc.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]'));
    let canonical = existing[0] ?? null;
    existing.slice(1).forEach((el) => el.remove());
    if (!canonicalUrl) {
      canonical?.remove();
      return;
    }
    if (!canonical) {
      canonical = this.doc.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      this.doc.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalUrl);
  }

  private writeGraph(): void {
    if (!this.lastGraph) return;
    let script = this.doc.getElementById(this.ldId) as HTMLScriptElement | null;
    if (!script) {
      script = this.doc.createElement('script');
      script.id = this.ldId;
      script.type = 'application/ld+json';
      this.doc.head.appendChild(script);
    }
    // "<" is escaped so page text can never close the script element early.
    script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': this.lastGraph }).replace(/</g, '\\u003c');
  }
}
