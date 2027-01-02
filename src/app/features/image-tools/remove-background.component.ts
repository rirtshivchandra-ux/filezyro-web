import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { computeCompressionRatioPercent, type BackgroundChoice } from '@filesetu/processing-core';
import type { ProcessingProgress } from '@filesetu/shared-types';
import { BackgroundRemovalService } from '../../core/services/background-removal.service';
import { SeoService } from '../../core/services/seo.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ProcessedResultItem, QueuedFileItem, ToolWorkspaceComponent } from '../../shared/components/tool-workspace.component';

type BgKey = 'transparent' | 'white' | 'blue' | 'custom';

/** AI background remover: U²-Netp in the browser. Photos never leave the device. */
@Component({
  selector: 'app-remove-background',
  standalone: true,
  imports: [FormsModule, ToolWorkspaceComponent, TranslatePipe],
  template: `
    <app-tool-workspace
      title="AI Background Remover"
      subtitle="Remove a photo's background and replace it with white, blue, any colour or transparency. The AI model runs in your browser; photos are not uploaded."
      accept="image/jpeg,image/png,image/webp"
      acceptHint="JPEG, PNG or WebP · up to 10 photos · processed on this device"
      [multiple]="true"
      [actionLabel]="'bg.action' | t"
      executionMode="browser"
      [showComparison]="true"
      [canProcess]="files().length > 0 && support().ok && !colourError()"
      [files]="files()"
      [results]="results()"
      [status]="status()"
      [progress]="progress()"
      [errorMessage]="errorMessage()"
      (filesAdded)="onFilesAdded($event)"
      (removeFile)="removeFile($event)"
      (processRequested)="process()"
      (cancelRequested)="cancelled = true"
      (resetRequested)="reset()"
      (downloadAllZipRequested)="downloadZip()"
    >
      <div tool-settings class="space-y-4">
        @if (!support().ok) {
          <p class="rounded-[8px] border border-amber-500/40 bg-[var(--fs-warning-muted)] p-3 text-[12.5px] text-[var(--fs-warning)]" role="alert">
            {{ supportReason() }}
          </p>
        }
        <div>
          <span class="fs-label" id="bg-choice-label">{{ 'bg.background' | t }}</span>
          <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="bg-choice-label">
            @for (opt of options; track opt.key) {
              <button
                type="button"
                role="radio"
                class="fs-btn fs-btn-secondary fs-btn-sm"
                [attr.aria-checked]="choice() === opt.key"
                [attr.data-active]="choice() === opt.key"
                (click)="choice.set(opt.key)"
              >
                <span class="inline-block h-3.5 w-3.5 rounded-full border border-[var(--fs-border-strong)]" [style.background]="opt.swatch" aria-hidden="true"></span>
                {{ opt.label | t }}
              </button>
            }
          </div>
          @if (choice() === 'custom') {
            <div class="mt-2 flex items-center gap-2">
              <label for="bgCustom" class="text-[12px] text-[var(--fs-text-muted)]">{{ 'bg.customColour' | t }}</label>
              <input id="bgCustomPicker" type="color" class="h-8 w-10 cursor-pointer rounded border border-[var(--fs-border)]" [ngModel]="custom()" (ngModelChange)="custom.set($event)" [attr.aria-label]="'bg.customColour' | t" />
              <input id="bgCustom" type="text" class="fs-input !h-8 !w-28 !text-[12px] font-mono" [ngModel]="custom()" (ngModelChange)="custom.set($event)" [attr.aria-invalid]="!!colourError()" />
            </div>
            @if (colourError()) {
              <p class="mt-1 text-[12px] text-[var(--fs-danger)]" role="alert">{{ colourError() }}</p>
            }
          }
        </div>
        <p class="rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12px] leading-5 text-[var(--fs-text-muted)]">
          {{ 'bg.firstUse' | t }}
        </p>
        @if (note(); as n) {
          <p class="rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12.5px] leading-5 text-[var(--fs-text-muted)]" role="status">{{ n }}</p>
        }
      </div>
    </app-tool-workspace>
  `,
})
export class RemoveBackgroundComponent implements OnInit, OnDestroy {
  private readonly seo = inject(SeoService);
  private readonly bg = inject(BackgroundRemovalService);
  private readonly i18n = inject(I18nService);

  readonly options: Array<{ key: BgKey; label: 'bg.transparent' | 'bg.white' | 'bg.blue' | 'bg.custom'; swatch: string }> = [
    { key: 'white', label: 'bg.white', swatch: '#ffffff' },
    { key: 'transparent', label: 'bg.transparent', swatch: 'repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 50% / 8px 8px' },
    { key: 'blue', label: 'bg.blue', swatch: '#1e6fd9' },
    { key: 'custom', label: 'bg.custom', swatch: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)' },
  ];
  readonly choice = signal<BgKey>('white');
  readonly custom = signal('#f2f2f2');
  readonly files = signal<QueuedFileItem[]>([]);
  readonly results = signal<ProcessedResultItem[]>([]);
  readonly status = signal<'idle' | 'processing' | 'done' | 'error'>('idle');
  readonly progress = signal<ProcessingProgress | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly note = signal<string | null>(null);
  /** Checked in the browser only; during prerender it reads as supported so no warning is baked into the HTML. */
  readonly support = signal<{ ok: boolean; reason?: string }>({ ok: true });
  readonly supportReason = computed(() => this.support().reason ?? '');
  readonly colourError = computed(() => (this.choice() === 'custom' && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(this.custom().trim()) ? this.i18n.t('bg.badColour') : ''));
  cancelled = false;
  private urls: string[] = [];

  ngOnInit(): void {
    this.seo.applyTool('/remove-background');
    if (typeof window !== 'undefined') this.support.set(this.bg.support());
  }

  ngOnDestroy(): void {
    this.urls.forEach((u) => URL.revokeObjectURL(u));
  }

  private url(blob: Blob): string {
    const u = URL.createObjectURL(blob);
    this.urls.push(u);
    return u;
  }

  onFilesAdded(list: File[]): void {
    const room = 10 - this.files().length;
    const add = list.slice(0, Math.max(0, room)).map((file, i) => ({ id: `${Date.now()}-${i}-${file.name}`, file, previewUrl: this.url(file) }));
    this.files.update((f) => [...f, ...add]);
    if (list.length > room) this.note.set(this.i18n.t('bg.tooMany'));
  }

  removeFile(id: string): void {
    this.files.update((f) => f.filter((x) => x.id !== id));
  }

  private background(): BackgroundChoice {
    const c = this.choice();
    return c === 'custom' ? { custom: this.custom() } : c;
  }

  async process(): Promise<void> {
    const items = this.files();
    if (!items.length) return;
    this.cancelled = false;
    this.status.set('processing');
    this.errorMessage.set(null);
    this.note.set(null);
    this.results.set([]);
    const warnings: string[] = [];
    try {
      if (this.bg.state() !== 'ready') {
        this.progress.set({ stage: 'preparing', percent: null, message: this.i18n.t('bg.loadingModel') });
      }
      const out: ProcessedResultItem[] = [];
      for (const [i, item] of items.entries()) {
        if (this.cancelled) break;
        this.progress.set({ stage: 'processing', percent: Math.round((i / items.length) * 100), message: this.i18n.t('bg.working', { n: i + 1, total: items.length }) });
        await new Promise((r) => setTimeout(r, 30)); // let the progress paint before the model blocks the thread
        const res = await this.bg.remove(item.file, this.background());
        const ext = res.blob.type === 'image/png' ? 'png' : 'jpg';
        const stem = item.file.name.replace(/\.[^.]+$/, '');
        if (res.foreground < 0.02 || res.foreground > 0.98) warnings.push(this.i18n.t('bg.noSubject', { name: item.file.name }));
        out.push({
          id: `${item.id}-nobg`,
          sourceName: item.file.name,
          blob: res.blob,
          previewUrl: this.url(res.blob),
          metadata: {
            fileName: `${stem}-no-background.${ext}`,
            mimeType: res.blob.type,
            format: ext,
            originalSizeBytes: item.file.size,
            outputSizeBytes: res.blob.size,
            compressionRatioPercent: computeCompressionRatioPercent(item.file.size, res.blob.size),
            outputDimensions: { width: res.width, height: res.height },
            processingLocation: 'browser',
            processingTimeMs: res.inferenceMs,
            warnings: [],
          },
        });
        this.results.set([...out]);
      }
      if (this.cancelled) {
        this.status.set(out.length ? 'done' : 'idle');
        return;
      }
      this.progress.set({ stage: 'optimizing', percent: 100, message: '' });
      this.status.set('done');
      if (warnings.length) this.note.set(warnings.join(' '));
    } catch (err) {
      this.status.set('error');
      this.errorMessage.set((err as Error).message || this.i18n.t('bg.failed'));
    }
  }

  async downloadZip(): Promise<void> {
    const { downloadEntriesAsZip } = await import('../../shared/utils/zip-download');
    await downloadEntriesAsZip(this.results().map((r) => ({ fileName: r.metadata.fileName, data: r.blob })), 'filezyro-no-background.zip');
  }

  reset(): void {
    this.cancelled = true;
    this.files.set([]);
    this.results.set([]);
    this.status.set('idle');
    this.progress.set(null);
    this.errorMessage.set(null);
    this.note.set(null);
  }
}
