import { Component, DestroyRef, OnInit, PendingTasks, effect, inject, input, signal } from '@angular/core';
import { SeoService } from '../../core/services/seo.service';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

interface SeoFaq {
  question: string;
  answer: string;
}

interface RelatedTool {
  label: string;
  path: string;
}

export interface SeoContentPage {
  formatsHeading?: string;
  privacyHeading?: string;
  heading: string;
  intro: string;
  steps: string[];
  formats: string;
  useCases: string;
  privacy: string;
  /** What the tool does well, and where it stops. Rendered as two short lists when present. */
  benefits?: string[];
  limitations?: string[];
  faqs: SeoFaq[];
  related: RelatedTool[];
}

@Component({
  selector: 'app-seo-guide',
  standalone: true,
  imports: [RouterLink],
  template: `
    @let content = page();
      <section class="mx-auto w-full max-w-5xl px-4 pb-10 pt-2 sm:px-6 lg:px-8" aria-labelledby="tool-guide-heading">
        <div class="border-t border-[var(--fs-border)] pt-7">
          <h2 id="tool-guide-heading" class="text-lg font-semibold text-[var(--fs-text)]">{{ content.heading }}</h2>
          <p class="mt-2 max-w-3xl text-sm leading-6 text-[var(--fs-text-muted)]">{{ content.intro }}</p>

          <div class="mt-6 grid gap-6 md:grid-cols-2">
            <section>
              <h3 class="text-sm font-semibold text-[var(--fs-text)]">How to use this tool</h3>
              <ol class="mt-2 list-inside list-decimal space-y-1.5 text-sm leading-6 text-[var(--fs-text-muted)]">
                @for (step of content.steps; track step) {
                  <li>{{ step }}</li>
                }
              </ol>
            </section>
            <section>
              <h3 class="text-sm font-semibold text-[var(--fs-text)]">{{ content.formatsHeading ?? 'Supported formats' }}</h3>
              <p class="mt-2 text-sm leading-6 text-[var(--fs-text-muted)]">{{ content.formats }}</p>
            </section>
            <section>
              <h3 class="text-sm font-semibold text-[var(--fs-text)]">Common uses</h3>
              <p class="mt-2 text-sm leading-6 text-[var(--fs-text-muted)]">{{ content.useCases }}</p>
            </section>
            @if (content.benefits?.length) {
              <section>
                <h3 class="text-sm font-semibold text-[var(--fs-text)]">Benefits</h3>
                <ul class="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-6 text-[var(--fs-text-muted)]">
                  @for (b of content.benefits; track b) {
                    <li>{{ b }}</li>
                  }
                </ul>
              </section>
            }
            @if (content.limitations?.length) {
              <section>
                <h3 class="text-sm font-semibold text-[var(--fs-text)]">Limitations</h3>
                <ul class="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-6 text-[var(--fs-text-muted)]">
                  @for (l of content.limitations; track l) {
                    <li>{{ l }}</li>
                  }
                </ul>
              </section>
            }
            <section>
              <h3 class="text-sm font-semibold text-[var(--fs-text)]">{{ content.privacyHeading ?? 'File processing and privacy' }}</h3>
              <p class="mt-2 text-sm leading-6 text-[var(--fs-text-muted)]">{{ content.privacy }}</p>
            </section>
          </div>

          <section class="mt-6">
            <h3 class="text-sm font-semibold text-[var(--fs-text)]">Frequently asked questions</h3>
            <dl class="mt-2 divide-y divide-[var(--fs-border)] border-y border-[var(--fs-border)]">
              @for (faq of content.faqs; track faq.question) {
                <div class="py-3">
                  <dt class="text-sm font-medium text-[var(--fs-text)]">{{ faq.question }}</dt>
                  <dd class="mt-1 text-sm leading-6 text-[var(--fs-text-muted)]">{{ faq.answer }}</dd>
                </div>
              }
            </dl>
          </section>

          <nav class="mt-6" aria-label="Related tools">
            <h3 class="text-sm font-semibold text-[var(--fs-text)]">Related tools</h3>
            <ul class="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              @for (tool of content.related; track tool.path) {
                <li><a [routerLink]="tool.path" class="text-sm font-medium text-[var(--fs-primary)] underline-offset-4 hover:underline">{{ tool.label }}</a></li>
              }
            </ul>
          </nav>
        </div>
      </section>
  `,
})
export class SeoGuideComponent {
  private readonly seo = inject(SeoService);
  readonly page = input.required<SeoContentPage>();

  constructor() {
    // FAQPage structured data is generated from the exact questions rendered below, so markup and page text cannot drift.
    effect(() => this.seo.setFaqs(this.page().faqs));
  }
}

@Component({
  selector: 'app-seo-content',
  standalone: true,
  imports: [SeoGuideComponent],
  template: `
    @if (page(); as content) {
      <app-seo-guide [page]="content" />
    }
  `,
})
export class SeoContentComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly pendingTasks = inject(PendingTasks);
  readonly page = signal<SeoContentPage | null>(null);
  private latest = 0;

  ngOnInit(): void {
    this.load(this.router.url);
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => this.load(event.urlAfterRedirects));
  }

  /**
   * The guide text is a separate chunk. PendingTasks keeps prerender (and hydration stability)
   * waiting for it, so the static HTML still contains the full guide for crawlers.
   */
  private load(url: string): void {
    const ticket = ++this.latest;
    void this.pendingTasks.run(async () => {
      const { guideForPath } = await import('./seo-page-lookup');
      if (ticket === this.latest) this.page.set(guideForPath(url));
    });
  }
}
