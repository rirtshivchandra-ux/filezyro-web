import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BrandConfigService } from '../../core/services/brand-config.service';
import { ToastService } from '../../core/services/toast.service';
import { LucideCheck, LucideCopy } from '../icons/lucide-icons';
import { normalizeSeoPath } from '../../core/services/seo.config';

/** Shares the link to this page, never a visitor's file. */
@Component({
  selector: 'app-share-bar',
  standalone: true,
  imports: [LucideCopy, LucideCheck],
  template: `
    <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Share this tool">
      <a
        [href]="whatsAppHref()"
        target="_blank"
        rel="noopener noreferrer"
        class="fs-btn fs-btn-secondary min-h-[40px] sm:min-h-[32px] sm:fs-btn-sm"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
        </svg>
        <span>Share on WhatsApp</span>
      </a>
      <button type="button" (click)="copy()" class="fs-btn fs-btn-secondary min-h-[40px] sm:min-h-[32px] sm:fs-btn-sm cursor-pointer">
        @if (copied()) {
          <svg lucideCheck [size]="14" aria-hidden="true"></svg>
          <span>Link copied</span>
        } @else {
          <svg lucideCopy [size]="14" aria-hidden="true"></svg>
          <span>Copy page link</span>
        }
      </button>
    </div>
  `,
})
export class ShareBarComponent {
  private readonly router = inject(Router);
  private readonly brand = inject(BrandConfigService);
  private readonly toast = inject(ToastService);

  /** Name shown in the WhatsApp message. */
  readonly title = input.required<string>();
  readonly copied = signal(false);

  pageUrl(): string {
    return this.brand.siteUrl.replace(/\/+$/, '') + normalizeSeoPath(this.router.url.split(/[?#]/, 1)[0]);
  }

  whatsAppHref(): string {
    const text = `${this.title()} - free on ${this.brand.brandName}\n${this.pageUrl()}`;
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
      this.toast.show('warning', 'Could not copy automatically', `Copy this link by hand: ${url}`, 8000);
    }
  }
}
