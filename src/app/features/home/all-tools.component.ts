import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EXAM_LANDING_META, TOOL_CATALOG } from '@filesetu/processing-core';
import type { ToolCategory, ToolDefinition } from '@filesetu/shared-types';
import { LucideArrowRight, LucideSearch } from '../../shared/icons/lucide-icons';
import { SeoService } from '../../core/services/seo.service';

@Component({
  selector: 'app-all-tools',
  standalone: true,
  imports: [RouterLink, FormsModule, LucideSearch, LucideArrowRight],
  template: `
    <div class="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div class="mb-6 flex flex-col gap-4 border-b border-[var(--fs-border)] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 class="text-2xl font-semibold text-[var(--fs-text)]">All FileZyro Tools</h1>
          <p class="mt-1 text-[13px] text-[var(--fs-text-muted)]">
            Filter by category or keyword across all image, PDF, converter, and document tools.
          </p>
        </div>

        <div class="relative w-full md:w-72">
          <svg lucideSearch [size]="15" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--fs-text-subtle)]"></svg>
          <input
            type="text"
            [(ngModel)]="query"
            placeholder="Filter tools..."
            aria-label="Filter tools"
            class="fs-input !pl-9"
          />
        </div>
      </div>

      <div class="mb-6 inline-flex flex-wrap gap-1 rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-surface-subtle)] p-1">
        @for (tab of tabs; track tab.key) {
          <button
            type="button"
            (click)="activeTab.set(tab.key)"
            class="rounded-[6px] px-3 py-1.5 text-[12.5px] font-medium transition-colors"
            [style.background-color]="activeTab() === tab.key ? 'var(--fs-surface)' : 'transparent'"
            [style.color]="activeTab() === tab.key ? 'var(--fs-text)' : 'var(--fs-text-muted)'"
          >
            {{ tab.label }}
          </button>
        }
      </div>

      <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        @for (tool of filtered(); track tool.id) {
          <a [routerLink]="tool.route" class="group fs-panel fs-card-lift flex flex-col justify-between p-4">
            <div>
              <div class="mb-2.5 flex items-center justify-between">
                <span class="fs-tag capitalize">{{ tool.category }}</span>
                <span class="text-[11px] font-medium text-[var(--fs-text-subtle)] capitalize">{{ tool.processingLocation }}</span>
              </div>
              <h2 class="text-[14px] font-semibold text-[var(--fs-text)] group-hover:text-[var(--fs-primary)] transition-colors">
                {{ tool.name }}
              </h2>
              <p class="mt-1 text-[12px] leading-relaxed text-[var(--fs-text-muted)]">{{ tool.shortDescription }}</p>
            </div>
            <div class="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-[var(--fs-primary)]">
              <span>Open tool</span>
              <svg lucideArrowRight [size]="12" class="transition-transform duration-150 group-hover:translate-x-1"></svg>
            </div>
          </a>
        }
      </div>

      <section class="mt-12" aria-labelledby="exam-sizes-heading">
        <h2 id="exam-sizes-heading" class="text-lg font-semibold text-[var(--fs-text)]">Exam and form photo &amp; signature sizes</h2>
        <p class="mt-1 max-w-3xl text-[13px] leading-6 text-[var(--fs-text-muted)]">
          Each page opens the photo or signature tool ready for that exam. Sizes are reference values: confirm them in your own notification before you upload.
        </p>
        <ul class="mt-4 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          @for (page of examPages; track page.id) {
            <li>
              <a [routerLink]="page.route" class="inline-flex min-h-[36px] items-center text-[13.5px] text-[var(--fs-primary)] underline-offset-4 hover:underline">{{ page.h1 }}</a>
            </li>
          }
        </ul>
      </section>
    </div>
  `,
})
export class AllToolsComponent implements OnInit {
  private readonly seo = inject(SeoService);
  readonly examPages = EXAM_LANDING_META;
  readonly query = signal<string>('');
  readonly activeTab = signal<'all' | ToolCategory>('all');

  readonly tabs: Array<{ key: 'all' | ToolCategory; label: string }> = [
    { key: 'all', label: 'All Tools' },
    ...(
      [
        ['image', 'Image'],
        ['pdf', 'PDF'],
        ['convert', 'Converters'],
        ['document', 'Documents'],
        ['calculator', 'Calculators'],
        ['student', 'Student'],
        ['business', 'Business'],
        ['developer', 'Developer'],
        ['government', 'Government'],
        ['assistant', 'Assistant'],
      ] as Array<[ToolCategory, string]>
    )
      .filter(([key]) => TOOL_CATALOG.some((t) => t.category === key))
      .map(([key, label]) => ({ key, label })),
  ];

  readonly filtered = computed<ToolDefinition[]>(() => {
    const tab = this.activeTab();
    const q = this.query().trim().toLowerCase();
    return TOOL_CATALOG.filter((t) => {
      if (tab !== 'all' && t.category !== tab) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.shortDescription.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  });

  ngOnInit(): void {
    this.seo.updatePageMeta({
      title: 'All File Processing Tools | FileZyro',
      description: 'Browse all FileZyro image, PDF, calculator, student, developer and Indian government document tools.',
      path: '/all-tools',
    });
  }
}
