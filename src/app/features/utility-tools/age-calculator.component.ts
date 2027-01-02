import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { calculateAge, compareDates, formatDmyDate, parseDmyDate, type CalendarDate } from '@filesetu/processing-core';
import { CopyButtonComponent, UtilityShellComponent } from '../../shared/components/utility-shell.component';

const INDIAN = 'en-IN'; // lakh/crore digit grouping, e.g. 1,00,000

@Component({
  selector: 'app-age-calculator',
  standalone: true,
  imports: [FormsModule, UtilityShellComponent, CopyButtonComponent],
  template: `
    <app-utility-shell slug="age-calculator">
      <div class="fs-panel p-4">
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="fs-label" for="age-dob">Date of birth <span class="font-normal text-[var(--fs-text-subtle)]">(DD/MM/YYYY)</span></label>
            <input
              id="age-dob"
              class="fs-input tabular-nums"
              type="text"
              inputmode="numeric"
              autocomplete="bday"
              placeholder="DD/MM/YYYY"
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
            <label class="fs-label" for="age-at">Age at date <span class="font-normal text-[var(--fs-text-subtle)]">(DD/MM/YYYY, blank = today)</span></label>
            <input
              id="age-at"
              class="fs-input tabular-nums"
              type="text"
              inputmode="numeric"
              placeholder="DD/MM/YYYY"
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
            <p class="text-[12px] text-[var(--fs-text-muted)]">Age</p>
            <p class="mt-1 text-2xl font-semibold text-[var(--fs-text)] sm:text-3xl">{{ headline() }}</p>
            <dl class="mt-4 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
              <div><dt class="text-[var(--fs-text-muted)]">Total months</dt><dd class="font-semibold tabular-nums">{{ r.totalMonths.toLocaleString(indian) }}</dd></div>
              <div><dt class="text-[var(--fs-text-muted)]">Total weeks</dt><dd class="font-semibold tabular-nums">{{ r.totalWeeks.toLocaleString(indian) }}</dd></div>
              <div><dt class="text-[var(--fs-text-muted)]">Total days</dt><dd class="font-semibold tabular-nums">{{ r.totalDays.toLocaleString(indian) }}</dd></div>
              <div><dt class="text-[var(--fs-text-muted)]">Total hours</dt><dd class="font-semibold tabular-nums">{{ r.totalHours.toLocaleString(indian) }}</dd></div>
            </dl>
            <p class="mt-4 text-[13px] text-[var(--fs-text-muted)]">
              Born on {{ dobText() }}, a <strong class="text-[var(--fs-text)]">{{ r.birthWeekday }}</strong>.
              @if (r.daysUntilBirthday === 0) {
                <strong class="text-[var(--fs-text)]">Happy birthday!</strong>
              } @else {
                Next birthday: <strong class="text-[var(--fs-text)]">{{ nextBirthdayText() }}</strong>
                ({{ r.daysUntilBirthday }} {{ r.daysUntilBirthday === 1 ? 'day' : 'days' }} away).
              }
            </p>
            <div class="mt-3"><app-copy-button [text]="headline()" label="Copy age" /></div>
          } @else {
            <p class="text-[13px] text-[var(--fs-text-muted)]">Choose a date of birth to see the exact age.</p>
          }
        </div>
      </div>
    </app-utility-shell>
  `,
})
export class AgeCalculatorComponent {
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
    if ('error' in p) return p.error;
    return compareDates(p.date, this.today()) > 0 ? 'Date of birth cannot be in the future.' : '';
  });
  readonly asOfError = computed(() => {
    const p = this.parsedAsOf();
    if (!p) return '';
    if ('error' in p) return p.error;
    const b = this.parsedDob();
    if (b && 'date' in b && compareDates(b.date, p.date) > 0) return 'This date is before the date of birth.';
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
    const p = (n: number, u: string) => `${n} ${u}${n === 1 ? '' : 's'}`;
    return `${p(r.years, 'year')}, ${p(r.months, 'month')}, ${p(r.days, 'day')}`;
  });
  readonly nextBirthdayText = computed(() => {
    const r = this.result();
    return r ? formatDmyDate(r.nextBirthday) : '';
  });

  /** Turns "15081995" or "5/8/1995" into "15/08/1995" once it is a real date; leaves anything else for the error message. */
  tidy(value: string): string {
    const digits = /^\d{8}$/.test(value.trim()) ? `${value.trim().slice(0, 2)}/${value.trim().slice(2, 4)}/${value.trim().slice(4)}` : value;
    const p = parseDmyDate(digits);
    return 'date' in p ? formatDmyDate(p.date) : value;
  }
}
