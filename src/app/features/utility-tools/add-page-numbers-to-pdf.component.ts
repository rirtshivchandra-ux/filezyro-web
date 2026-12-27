import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { placeLabel, planPageNumbers, selectPages, type PageNumberFormat, type PageRotation, type PageSelection } from '@filesetu/processing-core';
import { BrowserPdfEngineService } from '../../core/services/browser-pdf-engine.service';
import { FileDropComponent } from '../../shared/components/file-drop.component';
import { UtilityShellComponent, downloadBlob, parseNumber } from '../../shared/components/utility-shell.component';

const PREVIEW_WIDTH = 230;

interface PagePreview { dataUrl: string | null; widthPt: number; heightPt: number }

@Component({
  selector: 'app-add-page-numbers-to-pdf',
  standalone: true,
  imports: [FormsModule, UtilityShellComponent, FileDropComponent],
  template: `
    <app-utility-shell slug="add-page-numbers-to-pdf" note="Your PDF is processed in your browser and is never uploaded.">
      @if (!file()) {
        @if (error()) { <p class="mb-2 text-[13px] text-[var(--fs-danger,#dc2626)]" role="alert">{{ error() }}</p> }
        <app-file-drop accept=".pdf,application/pdf" [maxSizeMb]="100" label="Drop a PDF here or click to choose" hint="PDF up to 100 MB. Encrypted PDFs are not supported." (filesSelected)="onFile($event)" />
      } @else {
        <div class="fs-panel p-4">
          <div class="flex flex-wrap items-center gap-2">
            <p class="text-[13px]"><strong>{{ file()!.name }}</strong> <span class="text-[var(--fs-text-muted)]">· {{ pages() }} page{{ pages() === 1 ? '' : 's' }}</span></p>
            <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm ml-auto" (click)="clear()">Choose another file</button>
          </div>

          <div class="mt-4 grid gap-6 lg:grid-cols-[1fr_auto]">
            <div>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class="sm:col-span-2">
                  <label class="fs-label" for="pn-pages">Which pages get a number?</label>
                  <select id="pn-pages" class="fs-select" [ngModel]="selection()" (ngModelChange)="selection.set($event)">
                    <option value="all">All {{ pages() }} page{{ pages() === 1 ? '' : 's' }}</option>
                    <option value="skip-first" [disabled]="pages() < 2">All pages except the first (for a cover page)</option>
                    <option value="custom">Only the pages I choose…</option>
                  </select>
                </div>
                @if (selection() === 'custom') {
                  <div class="sm:col-span-2">
                    <label class="fs-label" for="pn-range">Custom pages <span class="font-normal text-[var(--fs-text-subtle)]">for example 2-5, 8 or 4-</span></label>
                    <input id="pn-range" class="fs-input" type="text" autocomplete="off" placeholder="2-5, 8" [ngModel]="range()" (ngModelChange)="range.set($event)" />
                  </div>
                }
                <div>
                  <label class="fs-label" for="pn-start">Start numbering at <span class="font-normal text-[var(--fs-text-subtle)]">number shown on the first numbered page</span></label>
                  <input id="pn-start" class="fs-input" type="text" inputmode="numeric" [ngModel]="start()" (ngModelChange)="start.set($event)" />
                </div>
                <div><label class="fs-label" for="pn-fmt">Format</label>
                  <select id="pn-fmt" class="fs-select" [ngModel]="format()" (ngModelChange)="format.set($event)">
                    <option value="n">1, 2, 3</option><option value="page-n">Page 1</option><option value="n-of-total">1 / 10</option><option value="page-n-of-total">Page 1 of 10</option><option value="dash-n-dash">- 1 -</option>
                  </select></div>
                <div><label class="fs-label" for="pn-v">Vertical position</label>
                  <select id="pn-v" class="fs-select" [ngModel]="vertical()" (ngModelChange)="vertical.set($event)"><option value="bottom">Bottom</option><option value="top">Top</option></select></div>
                <div><label class="fs-label" for="pn-h">Horizontal position</label>
                  <select id="pn-h" class="fs-select" [ngModel]="horizontal()" (ngModelChange)="horizontal.set($event)"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></div>
                <div><label class="fs-label" for="pn-size">Font size (pt)</label>
                  <input id="pn-size" class="fs-input" type="text" inputmode="numeric" [ngModel]="size()" (ngModelChange)="size.set($event)" /></div>
                <div><label class="fs-label" for="pn-margin">Margin from edge (pt)</label>
                  <input id="pn-margin" class="fs-input" type="text" inputmode="numeric" [ngModel]="margin()" (ngModelChange)="margin.set($event)" /></div>
              </div>

              @if (selectionError()) {
                <p class="mt-3 text-[13px] text-[var(--fs-danger,#dc2626)]" role="alert" data-testid="pn-selection-error">{{ selectionError() }}</p>
              } @else {
                <div class="mt-4 rounded-[10px] bg-[var(--fs-surface-subtle)] p-3 text-[12.5px]" data-testid="pn-summary">
                  <p class="font-semibold text-[var(--fs-text)]">{{ summary() }}</p>
                  <ul class="mt-1.5 space-y-0.5 text-[var(--fs-text-muted)]">
                    @for (row of examples(); track row.key) {
                      <li>{{ row.text }}</li>
                    }
                  </ul>
                </div>
              }
              <p class="mt-2 text-[12px] text-[var(--fs-text-muted)]">First label: <strong data-testid="pn-sample">{{ sample() }}</strong></p>
              @if (error()) { <p class="mt-2 text-[13px] text-[var(--fs-danger,#dc2626)]" role="alert">{{ error() }}</p> }
              @if (settingsError() && !selectionError()) { <p class="mt-2 text-[13px] text-[var(--fs-danger,#dc2626)]">{{ settingsError() }}</p> }
              <div class="mt-4">
                <button type="button" class="fs-btn fs-btn-primary" [disabled]="busy() || !!settingsError()" (click)="apply()">{{ busy() ? 'Adding numbers…' : 'Add page numbers & download' }}</button>
              </div>
              @if (done()) { <p class="mt-2 text-[13px] text-emerald-700" role="status">Done – your numbered PDF was downloaded.</p> }
            </div>

            <figure class="mx-auto lg:mx-0" aria-label="Preview of the numbered page">
              <div class="relative overflow-hidden rounded-[6px] border border-[var(--fs-border)] bg-white shadow-sm" data-testid="pn-preview"
                [style.width.px]="previewWidth" [style.height.px]="previewHeight()">
                @if (preview()?.dataUrl; as src) { <img [src]="src" alt="" class="absolute inset-0 h-full w-full select-none" draggable="false" /> }
                @if (overlay(); as o) {
                  <span class="absolute whitespace-nowrap rounded-[2px] font-sans leading-none text-neutral-900 ring-1 ring-[var(--fs-primary)]/60" data-testid="pn-overlay" [style]="o.style">{{ o.label }}</span>
                }
              </div>
              <figcaption class="mt-1.5 text-center text-[12px] text-[var(--fs-text-muted)]">{{ previewCaption() }}</figcaption>
            </figure>
          </div>
        </div>
      }
    </app-utility-shell>
  `,
})
export class AddPageNumbersToPdfComponent {
  private readonly engine = inject(BrowserPdfEngineService);

  readonly previewWidth = PREVIEW_WIDTH;
  readonly file = signal<File | null>(null);
  readonly pages = signal(0);
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly error = signal('');
  readonly format = signal<PageNumberFormat>('n');
  readonly vertical = signal<'top' | 'bottom'>('bottom');
  readonly horizontal = signal<'left' | 'center' | 'right'>('center');
  readonly size = signal('12');
  readonly margin = signal('28');
  readonly start = signal('1');
  readonly selection = signal<PageSelection>('all');
  readonly range = signal('');
  /** Size of page 1, used for the preview until the real page has been drawn. */
  private readonly firstPageSize = signal({ w: 595, h: 842 });
  readonly preview = signal<PagePreview | null>(null);
  private previewToken = 0;

  private readonly targets = computed(() => selectPages(this.selection(), this.range(), this.pages()));
  readonly selectionError = computed(() => {
    const t = this.targets();
    return typeof t === 'string' ? t : '';
  });
  readonly pageList = computed<number[]>(() => {
    const t = this.targets();
    return typeof t === 'string' ? [] : t;
  });

  readonly settingsError = computed(() => {
    const s = parseNumber(this.size());
    const m = parseNumber(this.margin());
    const st = parseNumber(this.start());
    if (this.selectionError()) return this.selectionError();
    if (s === null || s < 6 || s > 72) return 'Font size must be between 6 and 72.';
    if (m === null || m < 0 || m > 300) return 'Margin must be between 0 and 300.';
    if (st === null || !Number.isInteger(st) || st < 0 || st > 100000) return 'The first number must be a whole number of 0 or more.';
    return '';
  });

  /** The label for every numbered page, built once so the preview and the download always agree. */
  readonly plan = computed(() => planPageNumbers(this.format(), this.pageList(), parseNumber(this.start()) ?? 1));
  readonly sample = computed(() => this.plan()[0]?.label ?? '');

  readonly summary = computed(() => {
    const n = this.pageList().length;
    const total = this.pages();
    if (n === total) return `Every page will be numbered (${total} page${total === 1 ? '' : 's'}).`;
    return `${n} of ${total} pages will be numbered.`;
  });

  /** A few lines such as "Page 2 → Page 1 of 3", including pages that stay blank. */
  readonly examples = computed(() => {
    const plan = this.plan();
    const total = this.pages();
    const shown = new Set(this.pageList());
    const rows: Array<{ key: string; text: string }> = [];
    const blank = Array.from({ length: total }, (_, i) => i + 1).filter((p) => !shown.has(p));
    if (blank.length) {
      const list = blank.length <= 4 ? blank.join(', ') : blank.slice(0, 3).join(', ') + `, … (${blank.length} pages)`;
      rows.push({ key: 'blank', text: `No number on page${blank.length === 1 ? '' : 's'} ${list}` });
    }
    const pick = plan.length <= 4 ? plan : [plan[0], plan[1], plan[plan.length - 1]];
    pick.forEach((p, i) => {
      if (plan.length > 4 && i === 2) rows.push({ key: 'gap', text: '…' });
      rows.push({ key: 'p' + p.page, text: `Page ${p.page} gets "${p.label}"` });
    });
    return rows;
  });

  readonly previewPage = computed(() => this.pageList()[0] ?? 0);
  readonly previewCaption = computed(() => (this.previewPage() ? `How page ${this.previewPage()} will look` : 'Choose pages to see a preview'));
  private readonly previewSize = computed(() => {
    const p = this.preview();
    return p ? { w: p.widthPt, h: p.heightPt } : this.firstPageSize();
  });
  readonly previewHeight = computed(() => Math.round((PREVIEW_WIDTH * this.previewSize().h) / this.previewSize().w));

  /** The label drawn over the page image, positioned the same way the download will position it. */
  readonly overlay = computed<{ label: string; style: Record<string, string> } | null>(() => {
    const label = this.sample();
    const size = parseNumber(this.size());
    const margin = parseNumber(this.margin());
    if (!label || size === null || margin === null || size < 6 || margin < 0) return null;
    const k = PREVIEW_WIDTH / this.previewSize().w;
    const fontPx = Math.max(4, size * k);
    const marginPx = margin * k;
    const style: Record<string, string> = { 'font-size': fontPx + 'px' };
    if (this.horizontal() === 'left') style['left'] = marginPx + 'px';
    else if (this.horizontal() === 'right') style['right'] = marginPx + 'px';
    else { style['left'] = '50%'; style['transform'] = 'translateX(-50%)'; }
    if (this.vertical() === 'top') style['top'] = marginPx + 'px';
    else style['bottom'] = Math.max(0, marginPx - fontPx * 0.2) + 'px';
    return { label, style };
  });

  constructor() {
    // Draw the real page behind the preview label. A stale answer is ignored when the choice changes meanwhile.
    effect(() => {
      const f = this.file();
      const page = this.previewPage();
      if (!f || !page) { untracked(() => this.preview.set(null)); return; }
      const token = ++this.previewToken;
      void this.engine.renderPagePreview(f, page, PREVIEW_WIDTH * 2).then(
        (p) => { if (token === this.previewToken) this.preview.set(p); },
        () => { if (token === this.previewToken) this.preview.set(null); },
      );
    });
  }

  async onFile(files: File[]): Promise<void> {
    this.error.set('');
    this.done.set(false);
    try {
      const { PDFDocument } = await import('pdf-lib');
      const doc = await PDFDocument.load(await files[0].arrayBuffer());
      const first = doc.getPage(0).getSize();
      this.firstPageSize.set({ w: first.width, h: first.height });
      this.pages.set(doc.getPageCount());
      this.selection.set('all');
      this.range.set('');
      this.file.set(files[0]);
    } catch (e) {
      const msg = (e as Error).message ?? '';
      this.error.set(/encrypt/i.test(msg) ? 'This PDF is password-protected. Remove the password first.' : 'This file could not be read as a PDF. It may be damaged.');
      this.file.set(null);
    }
  }

  clear(): void {
    this.file.set(null);
    this.pages.set(0);
    this.preview.set(null);
    this.done.set(false);
    this.error.set('');
  }

  async apply(): Promise<void> {
    const f = this.file();
    if (!f || this.settingsError()) return;
    this.busy.set(true);
    this.error.set('');
    this.done.set(false);
    try {
      const { PDFDocument, StandardFonts, degrees, rgb } = await import('pdf-lib');
      const doc = await PDFDocument.load(await f.arrayBuffer());
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const size = parseNumber(this.size()) ?? 12;
      const margin = parseNumber(this.margin()) ?? 28;
      for (const item of this.plan()) {
        const page = doc.getPage(item.page - 1);
        const box = page.getCropBox();
        const rot = (((page.getRotation().angle % 360) + 360) % 360) as PageRotation;
        const p = placeLabel({
          pageWidth: box.width, pageHeight: box.height, rotation: rot,
          textWidth: font.widthOfTextAtSize(item.label, size), fontSize: size, margin,
          horizontal: this.horizontal(), vertical: this.vertical(),
        });
        page.drawText(item.label, { x: box.x + p.x, y: box.y + p.y, size, font, color: rgb(0.1, 0.1, 0.1), rotate: degrees(p.angle) });
      }
      const bytes = await doc.save();
      downloadBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), f.name.replace(/\.pdf$/i, '') + '-numbered.pdf');
      this.done.set(true);
    } catch {
      this.error.set('Could not add page numbers to this PDF. It may be damaged or restricted.');
    } finally {
      this.busy.set(false);
    }
  }
}
