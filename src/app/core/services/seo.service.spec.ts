import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { BRAND_CONFIG } from './brand-config.service';
import { SeoService } from './seo.service';

describe('SeoService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SeoService,
        {
          provide: BRAND_CONFIG,
          useValue: {
            brandName: 'FileZyro',
            tagline: 'Every File. Every Format. One Place.',
            apiBaseUrl: '/api/v1',
            siteUrl: 'https://filezyro.com/',
          },
        },
      ],
    });
  });

  it('sets absolute canonical and social image URLs and clears stale keywords', () => {
    const seo = TestBed.inject(SeoService);
    const document = TestBed.inject(DOCUMENT);

    seo.updatePageMeta({
      title: 'Image Resizer | FileZyro',
      description: 'Resize images online.',
      path: '/image-resizer',
      keywords: ['image resizer'],
    });

    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href'))
      .toBe('https://filezyro.com/image-resizer');
    expect(document.querySelector('meta[property="og:image"]')?.getAttribute('content'))
      .toBe('https://filezyro.com/brand-icon.png?v=4');
    expect(document.querySelector('meta[name="twitter:image"]')?.getAttribute('content'))
      .toBe('https://filezyro.com/brand-icon.png?v=4');

    seo.updatePageMeta({
      title: 'All Tools | FileZyro',
      description: 'Browse tools.',
      path: '/all-tools',
    });

    expect(document.querySelector('meta[name="keywords"]')).toBeNull();
  });

  it('updates one structured-data script for each route and omits canonicals on noindex pages', () => {
    const seo = TestBed.inject(SeoService);
    const document = TestBed.inject(DOCUMENT);

    seo.updatePageMeta({
      title: 'Free Online Image & PDF Tools | FileZyro',
      description: 'Resize images and organize PDFs.',
      path: '/',
    });

    let graph = JSON.parse(document.getElementById('filezyro-jsonld')!.textContent!)['@graph'];
    expect(graph.map((item: { '@type': string }) => item['@type']))
      .toEqual(['WebSite', 'Organization']);

    seo.updatePageMeta({
      title: 'Merge PDF Files Online | FileZyro',
      description: 'Merge PDF files online.',
      path: '/merge-pdf',
    });

    graph = JSON.parse(document.getElementById('filezyro-jsonld')!.textContent!)['@graph'];
    expect(graph.map((item: { '@type': string }) => item['@type']))
      .toEqual(['WebApplication', 'BreadcrumbList']);
    expect(document.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(1);
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href'))
      .toBe('https://filezyro.com/merge-pdf');

    seo.updatePageMeta({
      title: 'Page not found | FileZyro',
      description: 'The requested page does not exist.',
      path: '/404',
      robots: 'noindex, nofollow',
      canonical: null,
    });

    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content'))
      .toBe('noindex, nofollow');
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
  });

  it('builds a Home > Name trail for information pages and Home > All tools > Name for tools', () => {
    const seo = TestBed.inject(SeoService);
    const document = TestBed.inject(DOCUMENT);
    const trail = () =>
      JSON.parse(document.getElementById('filezyro-jsonld')!.textContent!)['@graph']
        .find((n: { '@type': string }) => n['@type'] === 'BreadcrumbList')
        .itemListElement.map((i: { name: string }) => i.name);

    seo.updatePageMeta({ title: 'About FileZyro | FileZyro', description: 'About.', path: '/about', type: 'about' });
    expect(trail()).toEqual(['Home', 'About FileZyro']);

    seo.updatePageMeta({ title: 'Merge PDF | FileZyro', description: 'Merge.', path: '/merge-pdf' });
    expect(trail()).toEqual(['Home', 'All tools', 'Merge PDF']);
  });

  it('normalises canonicals: no query, hash or trailing slash, and never more than one link', () => {
    const seo = TestBed.inject(SeoService);
    const document = TestBed.inject(DOCUMENT);
    const stale = document.createElement('link');
    stale.setAttribute('rel', 'canonical');
    stale.setAttribute('href', 'https://filezyro.com/stale');
    document.head.append(stale, stale.cloneNode() as HTMLLinkElement);

    seo.updatePageMeta({ title: 'Merge | FileZyro', description: 'Merge.', path: '/merge-pdf/?utm=1#top' });

    const links = document.querySelectorAll('link[rel="canonical"]');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://filezyro.com/merge-pdf');
  });

  it('adds FAQPage data from the rendered questions, replaces it on the next page and escapes markup', () => {
    const seo = TestBed.inject(SeoService);
    const document = TestBed.inject(DOCUMENT);
    const types = () =>
      JSON.parse(document.getElementById('filezyro-jsonld')!.textContent!)['@graph'].map((n: { '@type': string }) => n['@type']);

    seo.updatePageMeta({ title: 'A | FileZyro', description: 'A.', path: '/a-tool' });
    seo.setFaqs([{ question: 'Is it free?', answer: 'Yes </script><b>bold</b>' }]);
    expect(types()).toEqual(['WebApplication', 'BreadcrumbList', 'FAQPage']);
    expect(document.getElementById('filezyro-jsonld')!.textContent).not.toContain('</script>');

    seo.updatePageMeta({ title: 'B | FileZyro', description: 'B.', path: '/b-tool' });
    expect(types()).toEqual(['WebApplication', 'BreadcrumbList']);
  });
});
