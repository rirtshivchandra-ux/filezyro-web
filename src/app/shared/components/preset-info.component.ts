import { Component, input } from '@angular/core';
import type { GovernmentDocumentPreset } from '@filesetu/shared-types';
import { LucideExternalLink } from '../icons/lucide-icons';

/**
 * Shows a size preset and where it came from. The wording is deliberate: these are reference values taken
 * from the issuing body's published guidance, not an official rule and not a guarantee of acceptance.
 */
@Component({
  selector: 'app-preset-info',
  standalone: true,
  imports: [LucideExternalLink],
  template: `
    @let p = preset();
    <div class="space-y-1.5 rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12px]" data-testid="preset-info">
      <div class="flex items-center justify-between gap-2">
        <span class="font-semibold text-[var(--fs-text)]">{{ p.name }}</span>
        <span class="fs-tag !text-[var(--fs-text-muted)]">Reference values</span>
      </div>
      <p class="tabular-nums text-[var(--fs-text-muted)]">
        {{ p.width }} × {{ p.height }} {{ p.unit }} &#64; {{ p.dpi }} DPI · {{ p.minSizeKb ?? 0 }}–{{ p.maxSizeKb ?? '∞' }} KB {{ p.format.toUpperCase() }}
      </p>
      <p class="text-[var(--fs-text-muted)]">{{ p.notes }}</p>
      <p class="text-[11px] text-[var(--fs-text-subtle)]">
        Based on guidance from
        <a [href]="p.sourceUrl" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 font-medium text-[var(--fs-primary)] hover:underline">
          <span>{{ p.sourceName }}</span>
          <svg lucideExternalLink [size]="11" aria-hidden="true"></svg>
        </a>
        · last reviewed {{ p.lastVerifiedDate }}
      </p>
      <p class="text-[11px] text-[var(--fs-warning)]">
        Not an official rule. Sizes change between notifications, so confirm them in yours before you upload. {{ p.verificationNote }}
      </p>
    </div>
  `,
})
export class PresetInfoComponent {
  readonly preset = input.required<GovernmentDocumentPreset>();
}
