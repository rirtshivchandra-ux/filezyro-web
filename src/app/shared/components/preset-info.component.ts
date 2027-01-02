import { Component, input } from '@angular/core';
import type { GovernmentDocumentPreset } from '@filesetu/shared-types';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LucideExternalLink } from '../icons/lucide-icons';

/**
 * Shows a size preset and where it came from. "Checked in official notice" appears only for presets whose
 * values were read in the linked notice (verificationStatus 'verified'); everything else is labelled
 * "Reference values". Neither is a guarantee of acceptance, and both tell the visitor to confirm in their notice.
 */
@Component({
  selector: 'app-preset-info',
  standalone: true,
  imports: [LucideExternalLink, TranslatePipe],
  template: `
    @let p = preset();
    @let verified = p.verificationStatus === 'verified';
    <div class="space-y-1.5 rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12px]" data-testid="preset-info" [attr.data-status]="p.verificationStatus">
      <div class="flex items-center justify-between gap-2">
        <span class="font-semibold text-[var(--fs-text)]">{{ p.name }}</span>
        <span class="fs-tag shrink-0" [style.color]="verified ? 'var(--fs-success)' : 'var(--fs-text-muted)'" data-testid="preset-status">
          {{ (verified ? 'preset.verified' : 'preset.reference') | t }}
        </span>
      </div>
      <p class="tabular-nums text-[var(--fs-text-muted)]">
        {{ p.width }} × {{ p.height }} {{ p.unit }} &#64; {{ p.dpi }} DPI · {{ kb(p) }} {{ p.format.toUpperCase() }}
      </p>
      <p class="text-[var(--fs-text-muted)]">{{ p.notes }}</p>
      @if (p.liveCapture) {
        <p class="font-medium text-[var(--fs-text)]" data-testid="preset-live">
          {{ (p.liveCapture === 'capture-only' ? 'preset.liveCaptureOnly' : 'preset.liveUploadAndCapture') | t }}
        </p>
      }
      @if (p.backgroundRequirement) {
        <p class="text-[var(--fs-text-muted)]">{{ 'preset.background' | t: { value: p.backgroundRequirement } }}</p>
      }
      <p class="text-[11px] text-[var(--fs-text-subtle)]">
        {{ 'preset.source' | t }}
        <a [href]="p.sourceUrl" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 font-medium text-[var(--fs-primary)] hover:underline">
          <span>{{ p.sourceName }}</span>
          <svg lucideExternalLink [size]="11" aria-hidden="true"></svg>
        </a>
        @if (p.examYear) {
          · {{ 'preset.year' | t: { year: p.examYear } }}
        }
        · {{ 'preset.checked' | t: { date: p.lastVerifiedDate } }}
      </p>
      <p class="text-[11px]" [style.color]="verified ? 'var(--fs-text-muted)' : 'var(--fs-warning)'">
        {{ (verified ? 'preset.verifiedNote' : 'preset.referenceNote') | t }} {{ p.verificationNote }}
      </p>
    </div>
  `,
})
export class PresetInfoComponent {
  readonly preset = input.required<GovernmentDocumentPreset>();

  kb(p: GovernmentDocumentPreset): string {
    if (p.minSizeKb && p.maxSizeKb) return `${p.minSizeKb}–${p.maxSizeKb} KB`;
    if (p.maxSizeKb) return `≤ ${p.maxSizeKb} KB`;
    if (p.minSizeKb) return `≥ ${p.minSizeKb} KB`;
    return '';
  }
}
