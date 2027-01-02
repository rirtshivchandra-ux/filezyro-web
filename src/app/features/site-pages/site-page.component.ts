import { Component, OnInit, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SITE_PAGES, SITE_PAGES_UPDATED, TOOL_CATALOG } from '@filesetu/processing-core';
import type { ToolDefinition } from '@filesetu/shared-types';
import { BrandConfigService } from '../../core/services/brand-config.service';
import { SeoService } from '../../core/services/seo.service';
import { BreadcrumbsComponent } from '../../shared/components/breadcrumbs.component';
import { SITE_PAGE_CONTENT } from './site-page-content';

const formatDate = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * One template for About, Contact, Privacy Policy and Terms. The route's `data.sitePage` picks the
 * definition (title, description, schema type) from the shared list and the copy from site-page-content.
 */
@Component({
  selector: 'app-site-page',
  standalone: true,
  imports: [RouterLink, BreadcrumbsComponent],
  template: `
    @let c = content();
    <article class="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
      <app-breadcrumbs [trail]="[{ name: page().name }]" />
      <header class="mb-6">
        <h1 class="text-2xl font-semibold tracking-tight text-[var(--fs-text)] sm:text-3xl">{{ c.h1 }}</h1>
        <p class="mt-3 text-[15px] leading-7 text-[var(--fs-text-muted)]">{{ c.lead }}</p>
        @if (legal()) {
          <p class="mt-2 text-[12.5px] text-[var(--fs-text-subtle)]">Last updated {{ updated }}</p>
        }
      </header>

      @for (section of c.sections; track section.id) {
        <section class="mt-8" [attr.aria-labelledby]="'h-' + section.id">
          <h2 [id]="'h-' + section.id" class="text-lg font-semibold text-[var(--fs-text)]">{{ section.heading }}</h2>
          @for (block of section.blocks; track $index) {
            @switch (block.kind) {
              @case ('p') {
                <p class="mt-3 text-[14.5px] leading-7 text-[var(--fs-text-muted)]">{{ block.text }}</p>
              }
              @case ('ul') {
                <ul class="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-7 text-[var(--fs-text-muted)]">
                  @for (item of block.items; track item) {
                    <li>{{ item }}</li>
                  }
                </ul>
              }
              @case ('links') {
                <ul class="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                  @for (link of block.items; track link.path) {
                    <li>
                      <a [routerLink]="link.path" class="text-[14.5px] font-medium text-[var(--fs-primary)] underline-offset-4 hover:underline">{{ link.label }}</a>
                    </li>
                  }
                </ul>
              }
              @case ('processing') {
                <div class="mt-4 space-y-5">
                  @for (group of groups(); track group.key) {
                    <div>
                      <h3 class="text-[14px] font-semibold text-[var(--fs-text)]">{{ group.title }}</h3>
                      <p class="mt-1 text-[13.5px] leading-6 text-[var(--fs-text-muted)]">{{ group.note }}</p>
                      <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                        @for (tool of group.tools; track tool.id) {
                          <li><a [routerLink]="tool.route" class="text-[13.5px] text-[var(--fs-primary)] underline-offset-4 hover:underline">{{ tool.name }}</a></li>
                        }
                      </ul>
                    </div>
                  }
                </div>
              }
              @case ('contact') {
                <div class="mt-3 rounded-[12px] border border-[var(--fs-border)] bg-[var(--fs-surface)] p-4 text-[14.5px] leading-7 text-[var(--fs-text-muted)]">
                  <ul class="space-y-1">
                    <li>
                      Email:
                      <a [href]="'mailto:' + email()" class="font-medium text-[var(--fs-primary)] underline-offset-4 hover:underline">{{ email() }}</a>
                    </li>
                    <li>
                      Phone:
                      <a [href]="'tel:' + phoneE164()" class="font-medium text-[var(--fs-primary)] underline-offset-4 hover:underline">{{ phoneDisplay() }}</a>
                    </li>
                  </ul>
                </div>
              }
            }
          }
        </section>
      }
    </article>
  `,
})
export class SitePageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly seo = inject(SeoService);
  private readonly brand = inject(BrandConfigService);

  readonly updated = formatDate(SITE_PAGES_UPDATED);
  readonly page = computed(() => {
    const id = this.route.snapshot.data['sitePage'] as string;
    return SITE_PAGES.find((p) => p.id === id) ?? SITE_PAGES[0];
  });
  readonly content = computed(() => SITE_PAGE_CONTENT[this.page().id]);
  readonly legal = computed(() => this.page().id === 'privacy-policy' || this.page().id === 'terms-and-conditions');
  readonly email = computed(() => this.brand.contactEmail);
  readonly phoneE164 = computed(() => this.brand.contactPhoneE164);
  readonly phoneDisplay = computed(() => this.brand.contactPhoneDisplay);

  readonly groups = computed(() => {
    const byMode = (mode: ToolDefinition['processingLocation']): ToolDefinition[] =>
      TOOL_CATALOG.filter((t) => t.processingLocation === mode);
    return [
      {
        key: 'server',
        title: 'Processed on the FileZyro server',
        note: 'These tools send the file you select to the server every time.',
        tools: byMode('server'),
      },
      {
        key: 'hybrid',
        title: 'Depends on options',
        note: 'Browser-based for standard settings. Exact-size compression, physical-unit resizing with DPI, AVIF and TIFF output, watermarking, sharpening and the optional large-file PDF merge use the server.',
        tools: byMode('hybrid'),
      },
      {
        key: 'browser',
        title: 'Processed in your browser only',
        note: 'Your file or text stays on your device.',
        tools: byMode('browser'),
      },
    ].filter((g) => g.tools.length > 0);
  });

  ngOnInit(): void {
    const p = this.page();
    this.seo.updatePageMeta({
      title: p.seoTitle,
      description: p.seoDescription,
      path: p.route,
      type: p.id === 'about' ? 'about' : p.id === 'contact' ? 'contact' : 'page',
      structuredDataName: p.name,
    });
  }
}
