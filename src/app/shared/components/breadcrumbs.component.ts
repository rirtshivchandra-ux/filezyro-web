import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface Crumb {
  name: string;
  /** Site-relative path. Omit on the last crumb, which is the current page. */
  path?: string;
}

/**
 * Visible breadcrumb trail. The matching BreadcrumbList JSON-LD is written by SeoService from the same
 * page definition, so what users see and what crawlers read stay in step.
 */
@Component({
  selector: 'app-breadcrumbs',
  standalone: true,
  imports: [RouterLink],
  template: `
    <nav aria-label="Breadcrumb" class="mb-3 text-[12px] text-[var(--fs-text-muted)] print:hidden">
      <ol class="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <li><a routerLink="/" class="hover:text-[var(--fs-text)] hover:underline">Home</a></li>
        @for (crumb of trail(); track crumb.name; let last = $last) {
          <li aria-hidden="true">/</li>
          @if (!last && crumb.path) {
            <li><a [routerLink]="crumb.path" class="hover:text-[var(--fs-text)] hover:underline">{{ crumb.name }}</a></li>
          } @else {
            <li aria-current="page" class="text-[var(--fs-text)]">{{ crumb.name }}</li>
          }
        }
      </ol>
    </nav>
  `,
})
export class BreadcrumbsComponent {
  readonly trail = input.required<Crumb[]>();
}
