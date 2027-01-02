import { Component, inject, input } from '@angular/core';
import { I18nService, type Lang } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** English / Hindi. `compact` is a single header button (shows the other language); `full` is a labelled pair. */
@Component({
  selector: 'app-language-switcher',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    @if (variant() === 'compact') {
      <button
        type="button"
        (click)="i18n.toggle()"
        class="flex h-11 min-w-[44px] items-center justify-center rounded-[10px] border border-[var(--fs-border)] bg-[var(--fs-surface)] px-2 text-[13px] font-semibold text-[var(--fs-text-muted)] hover:border-[var(--fs-border-strong)] hover:text-[var(--fs-text)] transition-colors cursor-pointer lg:h-9"
        [attr.lang]="i18n.lang() === 'en' ? 'hi' : 'en'"
        [attr.aria-label]="'lang.switchTo' | t"
      >
        {{ 'lang.short' | t }}
      </button>
    } @else {
      <div class="flex flex-wrap items-center gap-2" role="group" [attr.aria-label]="'lang.label' | t">
        <span class="text-[12px] text-[var(--fs-text-muted)]">{{ 'footer.language' | t }}:</span>
        @for (opt of options; track opt.lang) {
          <button
            type="button"
            (click)="i18n.setLang(opt.lang)"
            [attr.lang]="opt.lang"
            [attr.aria-pressed]="i18n.lang() === opt.lang"
            class="fs-btn fs-btn-sm cursor-pointer min-h-[36px]"
            [class.fs-btn-primary]="i18n.lang() === opt.lang"
            [class.fs-btn-secondary]="i18n.lang() !== opt.lang"
          >
            {{ opt.label }}
          </button>
        }
      </div>
    }
  `,
})
export class LanguageSwitcherComponent {
  readonly i18n = inject(I18nService);
  readonly variant = input<'compact' | 'full'>('compact');
  readonly options: Array<{ lang: Lang; label: string }> = [
    { lang: 'en', label: 'English' },
    { lang: 'hi', label: 'हिन्दी' },
  ];
}
