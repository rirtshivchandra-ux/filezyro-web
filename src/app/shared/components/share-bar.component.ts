import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BrandConfigService } from '../../core/services/brand-config.service';
import { ToastService } from '../../core/services/toast.service';
import { LucideCheck, LucideCopy } from '../icons/lucide-icons';
import { normalizeSeoPath } from '../../core/services/seo.config';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** Shares the link to this page, never a visitor's file. */
@Component({
  selector: 'app-share-bar',
  standalone: true,
  imports: [LucideCopy, LucideCheck, TranslatePipe],
  template: `
    <div class="flex flex-wrap items-center gap-2" role="group" [attr.aria-label]="'tool.share' | t">
      <a
        [href]="whatsAppHref()"
        target="_blank"
        rel="noopener noreferrer"
        class="fs-btn fs-btn-secondary min-h-[40px] sm:min-h-[32px] sm:fs-btn-sm"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
        </svg>
        <span>{{ 'tool.shareWhatsApp' | t }}</span>
      </a>
      <button type="button" (click)="copy()" class="fs-btn fs-btn-secondary min-h-[40px] sm:min-h-[32px] sm:fs-btn-sm cursor-pointer">
        @if (copied()) {
          <svg lucideCheck [size]="14" aria-hidden="true"></svg>
          <span>{{ 'tool.linkCopied' | t }}</span>
        } @else {
          <svg lucideCopy [size]="14" aria-hidden="true"></svg>
          <span>{{ 'tool.copyLink' | t }}</span>
        }
      </button>
    </div>
  `,
})
export class ShareBarComponent {
  private readonly router = inject(Router);
  private readonly brand = inject(BrandConfigService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  /** Name shown in the WhatsApp message. */
  readonly title = input.required<string>();
  readonly copied = signal(false);

  pageUrl(): string {
    return this.brand.siteUrl.replace(/\/+$/, '') + normalizeSeoPath(this.router.url.split(/[?#]/, 1)[0]);
  }

  whatsAppHref(): string {
    const text = `${this.i18n.t('tool.whatsAppText', { title: this.title(), brand: this.brand.brandName })}\n${this.pageUrl()}`;
    return 'https://wa.me/?text=' + encodeURIComponent(text);
  }

  async copy(): Promise<void> {
    const url = this.pageUrl();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (!ok) throw new Error('copy command refused');
      }
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.toast.show('warning', this.i18n.t('tool.copyFailed'), this.i18n.t('tool.copyFailedDetail', { url }), 8000);
    }
  }
}
