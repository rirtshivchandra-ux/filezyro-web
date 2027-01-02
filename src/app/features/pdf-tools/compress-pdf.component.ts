import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { computeCompressionRatioPercent, formatBytes, parseTargetSize } from '@filesetu/processing-core';
import type { ProcessingProgress } from '@filesetu/shared-types';
import { BrowserPdfEngineService } from '../../core/services/browser-pdf-engine.service';
import { SeoService } from '../../core/services/seo.service';
import { ToastService } from '../../core/services/toast.service';
import {
  ProcessedResultItem,
  QueuedFileItem,
  ToolWorkspaceComponent,
} from '../../shared/components/tool-workspace.component';

const PRESETS_KB = [100, 200, 300, 500, 1024, 2048];

/**
 * Compress PDF to a target size. Everything happens in the browser: see
 * BrowserPdfEngineService.compressPdf for how the size is reached and what it costs (selectable text).
 * The /compress-pdf-to-200kb and /compress-pdf-to-500kb pages are this same component with a preset.
 */
@Component({
  selector: 'app-compress-pdf',
  standalone: true,
  imports: [FormsModule, ToolWorkspaceComponent],
  template: `
    <app-tool-workspace
      [title]="pageTitle()"
      [subtitle]="pageSubtitle()"
      accept="application/pdf"
      acceptHint="PDF files up to 200 pages · Runs in your browser, nothing is uploaded"
      [multiple]="false"
      actionLabel="Compress PDF"
      executionMode="browser"
      [showComparison]="false"
      [canProcess]="files().length > 0 && targetBytes() !== null"
      [files]="files()"
      [results]="results()"
      [status]="status()"
      [progress]="progress()"
      [errorMessage]="errorMessage()"
      (filesAdded)="onFilesAdded($event)"
      (removeFile)="reset()"
      (processRequested)="process()"
      (cancelRequested)="cancel()"
      (resetRequested)="reset()"
    >
      <div tool-settings class="space-y-4">
        <div>
          <span class="fs-label">Target size</span>
          <div class="flex flex-wrap gap-1.5" role="group" aria-label="Target size presets">
            @for (kb of presets; track kb) {
              <button
                type="button"
                class="fs-btn fs-btn-secondary fs-btn-sm tabular-nums"
                [attr.aria-pressed]="targetKb() === kb"
                [attr.data-active]="targetKb() === kb"
                (click)="targetKb.set(kb)"
              >
                {{ kb >= 1024 ? kb / 1024 + ' MB' : kb + ' KB' }}
              </button>
            }
          </div>
          <div class="mt-2 flex items-center gap-2">
            <label for="pdfTargetKb" class="text-[12px] text-[var(--fs-text-muted)]">Custom (KB)</label>
            <input
              id="pdfTargetKb"
              type="number"
              min="20"
              step="10"
              inputmode="numeric"
              class="fs-input !h-8 !w-28 !text-[12px] tabular-nums"
              [ngModel]="targetKb()"
              (ngModelChange)="targetKb.set(+$event || 0)"
              [attr.aria-invalid]="targetBytes() === null"
            />
          </div>
          @if (targetBytes() === null) {
            <p class="mt-1 text-[12px] text-[var(--fs-danger)]" role="alert">Enter a size of at least 20 KB.</p>
          }
        </div>

        <label class="flex items-start gap-2 rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12.5px] text-[var(--fs-text)]">
          <input type="checkbox" class="mt-0.5 h-4 w-4 accent-[var(--fs-primary)]" [ngModel]="allowRasterize()" (ngModelChange)="allowRasterize.set($event)" />
          <span>
            <span class="font-medium">Allow converting pages to images to reach the size</span>
            <span class="mt-0.5 block text-[12px] text-[var(--fs-text-muted)]">
              Needed when a PDF is mostly scans or photos. Text in the result will look the same but cannot be selected or searched. Turn this off to keep text selectable; the file may then stay larger than your target.
            </span>
          </span>
        </label>

        @if (note(); as n) {
          <p class="rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12.5px] leading-5 text-[var(--fs-text-muted)]" role="status">{{ n }}</p>
        }
      </div>
    </app-tool-workspace>
  `,
})
export class CompressPdfComponent implements OnInit, OnDestroy {
  private readonly seo = inject(SeoService);
  private readonly route = inject(ActivatedRoute);
  private readonly engine = inject(BrowserPdfEngineService);
  private readonly toast = inject(ToastService);

  readonly presets = PRESETS_KB;
  readonly targetKb = signal<number>(200);
  readonly allowRasterize = signal(true);
  readonly targetBytes = computed(() => (this.targetKb() >= 20 ? parseTargetSize(this.targetKb(), 'kb') : null));
  readonly pageTitle = signal('Compress PDF');
  readonly pageSubtitle = signal('Reduce a PDF to the file size a form or portal asks for. Processed in your browser; the file is never uploaded.');

  readonly files = signal<QueuedFileItem[]>([]);
  readonly results = signal<ProcessedResultItem[]>([]);
  readonly status = signal<'idle' | 'processing' | 'done' | 'error'>('idle');
  readonly progress = signal<ProcessingProgress | null>(null);
  readonly errorMessage = signal<string | null>(null);
  /** Plain-language outcome of the last run (what method was used, whether the target was met). */
  readonly note = signal<string | null>(null);
  private abortController?: AbortController;

  ngOnInit(): void {
    const preset = this.route.snapshot.data['targetKb'] as number | undefined;
    if (preset) {
      this.targetKb.set(preset);
      this.pageTitle.set(`Compress PDF to ${preset} KB`);
      this.pageSubtitle.set(`Get a PDF under ${preset} KB. Processed in your browser; the file is never uploaded.`);
      this.seo.applyTool(`/compress-pdf-to-${preset}kb`);
    } else {
      this.seo.applyTool('/compress-pdf');
    }
  }

  ngOnDestroy(): void {
    this.abortController?.abort();
  }

  onFilesAdded(newFiles: File[]): void {
    const pdf = newFiles.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!pdf) {
      this.toast.show('error', 'Not a PDF', 'Choose a file with the .pdf extension.');
      return;
    }
    this.reset();
    this.files.set([{ id: pdf.name, file: pdf, previewUrl: null }]);
  }

  async process(): Promise<void> {
    const item = this.files()[0];
    const targetBytes = this.targetBytes();
    if (!item || targetBytes === null) return;
    this.abortController = new AbortController();
    this.status.set('processing');
    this.errorMessage.set(null);
    this.note.set(null);
    const start = performance.now();

    try {
      const out = await this.engine.compressPdf(
        item.file,
        { targetBytes, allowRasterize: this.allowRasterize() },
        { signal: this.abortController.signal, onProgress: (p) => this.progress.set(p) },
      );
      const blob = new Blob([out.data as BlobPart], { type: 'application/pdf' });
      const stem = item.file.name.replace(/\.pdf$/i, '');
      this.results.set([
        {
          id: `${stem}-compressed`,
          sourceName: item.file.name,
          blob,
          previewUrl: null,
          metadata: {
            fileName: `${stem}-compressed.pdf`,
            mimeType: 'application/pdf',
            format: 'pdf',
            originalSizeBytes: item.file.size,
            outputSizeBytes: out.data.length,
            compressionRatioPercent: computeCompressionRatioPercent(item.file.size, out.data.length),
            pageCount: out.pageCount,
            processingLocation: 'browser',
            processingTimeMs: Math.round(performance.now() - start),
            warnings: out.warnings,
          },
        },
      ]);
      this.note.set(this.describe(out.method, out.reachedTarget, out.data.length, this.targetLabel(), item.file.size));
      this.status.set('done');
      if (out.reachedTarget) this.toast.show('success', 'PDF compressed', `${formatBytes(item.file.size)} → ${formatBytes(out.data.length)}`);
      else this.toast.show('warning', 'Target not reached', 'This is the smallest result possible with the current options.');
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        this.status.set('idle');
      } else {
        this.status.set('error');
        this.errorMessage.set((err as Error).message || 'Compression failed.');
      }
    }
  }

  /** The target as the user typed it ("500 KB", "2 MB"), not re-derived from bytes. */
  private targetLabel(): string {
    const kb = this.targetKb();
    return kb >= 1024 && kb % 1024 === 0 ? `${kb / 1024} MB` : `${kb} KB`;
  }

  private describe(method: 'unchanged' | 'structure' | 'raster', reached: boolean, outBytes: number, target: string, origBytes: number): string {
    if (method === 'unchanged') return `This PDF is already ${formatBytes(origBytes)}, under your ${target} target, so it was left as it is.`;
    if (method === 'structure') {
      return reached
        ? `Reached ${formatBytes(outBytes)} by rewriting the file more efficiently. Nothing was converted, so text is still selectable.`
        : `Only ${formatBytes(outBytes)} was possible without converting pages to images. Turn on the option above to go further.`;
    }
    return reached
      ? `Reached ${formatBytes(outBytes)} by re-saving each page as a compressed image. Text looks the same but can no longer be selected.`
      : `The smallest possible was ${formatBytes(outBytes)}, above your ${target} target. Try a larger target, or split the PDF into parts.`;
  }

  cancel(): void {
    this.abortController?.abort();
  }

  reset(): void {
    this.abortController?.abort();
    this.files.set([]);
    this.results.set([]);
    this.status.set('idle');
    this.progress.set(null);
    this.errorMessage.set(null);
    this.note.set(null);
  }
}
