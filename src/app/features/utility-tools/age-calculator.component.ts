import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { calculateAge, compareDates, formatDmyDate, parseDmyDate, type CalendarDate, type DmyParseResult } from '@filesetu/processing-core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import type { TranslationKey } from '../../core/i18n/en';
import { CopyButtonComponent, UtilityShellComponent } from '../../shared/components/utility-shell.component';

const INDIAN = 'en-IN'; // lakh/crore digit grouping, e.g. 1,00,000

@Component({
  selector: 'app-age-calculator',
  standalone: true,
  imports: [FormsModule, UtilityShellComponent, CopyButtonComponent, TranslatePipe],
  template: `
    <app-utility-shell slug="age-calculator">
      <div class="fs-panel p-4">
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="fs-label" for="age-dob">{{ 'age.dob' | t }} <span class="font-normal text-[var(--fs-text-subtle)]">(DD/MM/YYYY)</span></label>
            <input
              id="age-dob"
              class="fs-input tabular-nums"
              type="text"
              inputmode="numeric"
              autocomplete="bday"
              [placeholder]="'age.placeholder' | t"
              maxlength="10"
              [attr.aria-invalid]="dobError() ? 'true' : null"
              [attr.aria-describedby]="dobError() ? 'age-dob-error' : null"
              [ngModel]="dob()"
              (ngModelChange)="dob.set($event)"
              (blur)="dob.set(tidy(dob()))"
            />
            @if (dobError(); as e) {
              <p id="age-dob-error" class="mt-1 text-[12px] text-[var(--fs-danger,#dc2626)]" role="alert">{{ e }}</p>
            }
          </div>
          <div>
            <label class="fs-label" for="age-at">{{ 'age.asOf' | t }} <span class="font-normal text-[var(--fs-text-subtle)]">{{ 'age.asOfHint' | t }}</span></label>
            <input
              id="age-at"
              class="fs-input tabular-nums"
              type="text"
              inputmode="numeric"
              [placeholder]="'age.placeholder' | t"
              maxlength="10"
              [attr.aria-invalid]="asOfError() ? 'true' : null"
              [attr.aria-describedby]="asOfError() ? 'age-at-error' : null"
              [ngModel]="asOf()"
              (ngModelChange)="asOf.set($event)"
              (blur)="asOf.set(tidy(asOf()))"
            />
            @if (asOfError(); as e) {
              <p id="age-at-error" class="mt-1 text-[12px] text-[var(--fs-danger,#dc2626)]" role="alert">{{ e }}</p>
            }
          </div>
        </div>

        <div class="mt-5 rounded-[10px] border border-[var(--fs-border)] bg-[var(--fs-surface-subtle)] p-4" aria-live="polite">
          @if (result(); as r) {
            <p class="text-[12px] text-[var(--fs-text-muted)]">{{ 'age.age' | t }}</p>
            <p class="mt-1 text-2xl font-semibold text-[var(--fs-text)] sm:text-3xl">{{ headline() }}</p>
            <dl class="mt-4 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
              <div><dt class="text-[var(--fs-text-muted)]">{{ 'age.totalMonths' | t }}</dt><dd class="font-semibold tabular-nums">{{ r.totalMonths.toLocaleString(indian) }}</dd></div>
              <div><dt class="text-[var(--fs-text-muted)]">{{ 'age.totalWeeks' | t }}</dt><dd class="font-semibold tabular-nums">{{ r.totalWeeks.toLocaleString(indian) }}</dd></div>
              <div><dt class="text-[var(--fs-text-muted)]">{{ 'age.totalDays' | t }}</dt><dd class="font-semibold tabular-nums">{{ r.totalDays.toLocaleString(indian) }}</dd></div>
              <div><dt class="text-[var(--fs-text-muted)]">{{ 'age.totalHours' | t }}</dt><dd class="font-semibold tabular-nums">{{ r.totalHours.toLocaleString(indian) }}</dd></div>
            </dl>
            <p class="mt-4 text-[13px] text-[var(--fs-text-muted)]">
              {{ bornOn() }}
              @if (r.daysUntilBirthday === 0) {
                <strong class="text-[var(--fs-text)]">{{ 'age.happyBirthday' | t }}</strong>
              } @else {
                {{ 'age.nextBirthday' | t }} <strong class="text-[var(--fs-text)]">{{ nextBirthdayText() }}</strong>
                {{ r.daysUntilBirthday === 1 ? ('age.dayAway' | t) : ('age.daysAway' | t: { n: r.daysUntilBirthday }) }}
              }
            </p>
            <div class="mt-3"><app-copy-button [text]="headline()" [label]="'age.copy' | t" /></div>
          } @else {
            <p class="text-[13px] text-[var(--fs-text-muted)]">{{ 'age.choose' | t }}</p>
          }
        </div>
      </div>
    </app-utility-shell>
  `,
})
export class AgeCalculatorComponent {
  private readonly i18n = inject(I18nService);
  readonly indian = INDIAN;
  readonly dob = signal('');
  readonly asOf = signal('');

  /** Today in the visitor's own time zone, read when the calculation runs (never during prerender). */
  private today(): CalendarDate {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }

  private readonly parsedDob = computed(() => (this.dob().trim() ? parseDmyDate(this.dob()) : null));
  private readonly parsedAsOf = computed(() => (this.asOf().trim() ? parseDmyDate(this.asOf()) : null));

  readonly dobError = computed(() => {
    const p = this.parsedDob();
    if (!p) return '';
    if ('error' in p) return this.message(p);
    return compareDates(p.date, this.today()) > 0 ? this.i18n.t('age.err.future') : '';
  });
  readonly asOfError = computed(() => {
    const p = this.parsedAsOf();
    if (!p) return '';
    if ('error' in p) return this.message(p);
    const b = this.parsedDob();
    if (b && 'date' in b && compareDates(b.date, p.date) > 0) return this.i18n.t('age.err.before');
    return '';
  });

  readonly result = computed(() => {
    const b = this.parsedDob();
    if (!b || 'error' in b || this.dobError() || this.asOfError()) return null;
    const a = this.parsedAsOf();
    if (a && 'error' in a) return null;
    return calculateAge(b.date, a ? a.date : this.today());
  });
  readonly dobText = computed(() => {
    const b = this.parsedDob();
    return b && 'date' in b ? formatDmyDate(b.date) : '';
  });
  readonly headline = computed(() => {
    const r = this.result();
    if (!r) return '';
    if (this.i18n.isHindi()) return this.i18n.t('age.headline', { y: r.years, m: r.months, d: r.days });
    const p = (n: number, u: string) => `${n} ${u}${n === 1 ? '' : 's'}`;
    return `${p(r.years, 'year')}, ${p(r.months, 'month')}, ${p(r.days, 'day')}`;
  });
  readonly nextBirthdayText = computed(() => {
    const r = this.result();
    return r ? formatDmyDate(r.nextBirthday) : '';
  });

  /** A parse failure in the visitor's language (the parser's English text is the fallback). */
  private message(p: Extract<DmyParseResult, { error: string }>): string {
    const a = p.params ?? {};
    return this.i18n.t(('age.err.' + p.code) as TranslationKey, {
      month: a.month ?? '',
      year: a.year ?? '',
      day: a.day ?? '',
      max: a.max ?? '',
      monthName: a.month ? new Date(Date.UTC(2001, a.month - 1, 1)).toLocaleDateString(this.i18n.locale(), { month: 'long', timeZone: 'UTC' }) : '',
    });
  }

  /** "Born on 01/01/2000, a Saturday." in the chosen language; the weekday comes from Intl. */
  readonly bornOn = computed(() => {
    const b = this.parsedDob();
    if (!b || !('date' in b)) return '';
    const d = b.date;
    const weekday = new Date(Date.UTC(d.year, d.month - 1, d.day)).toLocaleDateString(this.i18n.locale(), { weekday: 'long', timeZone: 'UTC' });
    return this.i18n.t('age.bornOn', { date: formatDmyDate(d), weekday });
  });

  /** Turns "15081995" or "5/8/1995" into "15/08/1995" once it is a real date; leaves anything else for the error message. */
  tidy(value: string): string {
    const digits = /^\d{8}$/.test(value.trim()) ? `${value.trim().slice(0, 2)}/${value.trim().slice(2, 4)}/${value.trim().slice(4)}` : value;
    const p = parseDmyDate(digits);
    return 'date' in p ? formatDmyDate(p.date) : value;
  }
}
