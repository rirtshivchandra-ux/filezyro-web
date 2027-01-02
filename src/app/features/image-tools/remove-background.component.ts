import { Component, ElementRef, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  backgroundFill,
  batchPercent,
  computeCompressionRatioPercent,
  paintMask,
  paintStroke,
  type BackgroundChoice,
  type MaskBrushMode,
  type MaskRect,
} from '@filesetu/processing-core';
import type { ProcessingProgress } from '@filesetu/shared-types';
import { BackgroundRemovalService, type BgSegment } from '../../core/services/background-removal.service';
import { SeoService } from '../../core/services/seo.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ProcessedResultItem, QueuedFileItem, ToolWorkspaceComponent } from '../../shared/components/tool-workspace.component';

type BgKey = 'transparent' | 'white' | 'blue' | 'custom';

/** One processed photo: its queue item and the cached AI cut-out. */
interface Cutout {
  item: QueuedFileItem;
  segment: BgSegment;
}

/** The photo open in the touch-up editor. `display` is the photo with the current mask as alpha. */
interface EditorState {
  resultId: string;
  cutout: Cutout;
  display: ImageData;
}

/** AI background remover: U²-Netp in the browser. Photos never leave the device. */
@Component({
  selector: 'app-remove-background',
  standalone: true,
  imports: [FormsModule, ToolWorkspaceComponent, TranslatePipe],
  host: { '[attr.data-inference-runs]': 'inferenceRuns()' },
  template: `
    <app-tool-workspace
      title="AI Background Remover"
      subtitle="Remove a photo's background and replace it with white, blue, any colour or transparency. The AI model runs in your browser; photos are not uploaded."
      accept="image/jpeg,image/png,image/webp"
      acceptHint="JPEG, PNG or WebP · up to 10 photos · processed on this device"
      sampleType="portrait"
      [multiple]="true"
      [actionLabel]="'bg.action' | t"
      executionMode="browser"
      [showComparison]="true"
      [canProcess]="files().length > 0 && support().ok && !colourError() && !recolouring()"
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
                (click)="pick(opt.key)"
              >
                <span class="inline-block h-3.5 w-3.5 rounded-full border border-[var(--fs-border-strong)]" [style.background]="opt.swatch" aria-hidden="true"></span>
                {{ opt.label | t }}
              </button>
            }
          </div>
          @if (choice() === 'custom') {
            <div class="mt-2 flex items-center gap-2">
              <label for="bgCustom" class="text-[12px] text-[var(--fs-text-muted)]">{{ 'bg.customColour' | t }}</label>
              <input id="bgCustomPicker" type="color" class="h-8 w-10 cursor-pointer rounded border border-[var(--fs-border)]" [ngModel]="custom()" (ngModelChange)="setCustom($event)" [attr.aria-label]="'bg.customColour' | t" />
              <input id="bgCustom" type="text" class="fs-input !h-8 !w-28 !text-[12px] font-mono" [ngModel]="custom()" (ngModelChange)="setCustom($event)" [attr.aria-invalid]="!!colourError()" />
            </div>
            @if (colourError()) {
              <p class="mt-1 text-[12px] text-[var(--fs-danger)]" role="alert">{{ colourError() }}</p>
            }
          }
        </div>

        <!-- Two separate stages: the one-off model download, then the AI run on each photo. -->
        <div class="space-y-3 rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3" data-testid="bg-progress">
          <div data-testid="bg-download-progress" [attr.data-state]="bgState()">
            <div class="flex items-baseline justify-between gap-2 text-[12px]">
              <span class="font-medium text-[var(--fs-text)]">{{ 'bg.stepDownload' | t }}</span>
              <span class="tabular-nums text-right text-[var(--fs-text-muted)]" data-testid="bg-download-text">{{ downloadText() }}</span>
            </div>
            <div
              class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--fs-border)]"
              role="progressbar"
              [attr.aria-label]="'bg.stepDownload' | t"
              aria-valuemin="0"
              aria-valuemax="100"
              [attr.aria-valuenow]="downloadPercent()"
            >
              <div
                class="h-full rounded-full bg-[var(--fs-primary)] transition-[width] duration-200"
                [style.width.%]="downloadPercent() ?? (bgState() === 'loading' ? 30 : 0)"
                [class.animate-pulse]="downloadPercent() === null && bgState() === 'loading'"
              ></div>
            </div>
          </div>
          <div data-testid="bg-inference-progress" [attr.data-state]="inferState()">
            <div class="flex items-baseline justify-between gap-2 text-[12px]">
              <span class="font-medium text-[var(--fs-text)]">{{ 'bg.stepInference' | t }}</span>
              <span class="tabular-nums text-right text-[var(--fs-text-muted)]" data-testid="bg-inference-text">{{ inferText() }}</span>
            </div>
            <div
              class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--fs-border)]"
              role="progressbar"
              [attr.aria-label]="'bg.stepInference' | t"
              aria-valuemin="0"
              aria-valuemax="100"
              [attr.aria-valuenow]="inferPercent()"
            >
              <div class="h-full rounded-full bg-[var(--fs-primary)] transition-[width] duration-200" [style.width.%]="inferPercent()"></div>
            </div>
          </div>
          <p class="text-[11.5px] leading-5 text-[var(--fs-text-muted)]">{{ 'bg.firstUse' | t }}</p>
        </div>

        @if (note(); as n) {
          <p class="rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12.5px] leading-5 text-[var(--fs-text-muted)]" role="status" data-testid="bg-note">{{ n }}</p>
        }
      </div>

      <!-- Optional manual touch-up, below the comparison preview. -->
      <div tool-preview>
        @if (status() === 'done' && results().length > 0) {
          <section class="rounded-[10px] border border-[var(--fs-border)] bg-[var(--fs-surface)] p-3" data-testid="bg-touchup">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-[13px] font-semibold text-[var(--fs-text)]">{{ 'bg.touchUp' | t }}</h2>
              <button type="button" class="fs-btn fs-btn-secondary fs-btn-sm" [attr.aria-expanded]="!!editor()" (click)="editor() ? closeEditor() : openEditor(results()[0].id)">
                {{ (editor() ? 'bg.editClose' : 'bg.editOpen') | t }}
              </button>
            </div>
            @if (editor(); as ed) {
              <p class="mt-2 text-[12px] leading-5 text-[var(--fs-text-muted)]">{{ 'bg.touchUpHint' | t }}</p>
              <div class="mt-3 flex flex-wrap items-center gap-3">
                @if (results().length > 1) {
                  <label class="flex items-center gap-1.5 text-[12px] text-[var(--fs-text-muted)]">
                    {{ 'bg.photo' | t }}
                    <select class="fs-input !h-8 !w-auto !py-0 !text-[12px]" [ngModel]="ed.resultId" (ngModelChange)="openEditor($event)" data-testid="bg-edit-photo">
                      @for (r of results(); track r.id) {
                        <option [value]="r.id">{{ r.sourceName }}</option>
                      }
                    </select>
                  </label>
                }
                <div class="flex gap-1" role="radiogroup" [attr.aria-label]="'bg.touchUp' | t">
                  @for (m of brushModes; track m) {
                    <button type="button" role="radio" class="fs-btn fs-btn-secondary fs-btn-sm" [attr.aria-checked]="brushMode() === m" [attr.data-active]="brushMode() === m" (click)="brushMode.set(m)">
                      {{ (m === 'erase' ? 'bg.erase' : 'bg.restore') | t }}
                    </button>
                  }
                </div>
                <label class="flex items-center gap-1.5 text-[12px] text-[var(--fs-text-muted)]">
                  {{ 'bg.brush' | t }}
                  <input type="range" min="4" max="80" step="1" class="w-28" [ngModel]="brushSize()" (ngModelChange)="brushSize.set(+$event)" data-testid="bg-brush-size" />
                  <span class="w-7 tabular-nums">{{ brushSize() }}</span>
                </label>
                <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" [disabled]="!ed.cutout.segment.edited" (click)="resetEdits()">{{ 'bg.resetEdits' | t }}</button>
              </div>
              <div
                class="mt-3 flex justify-center overflow-hidden rounded-[8px] border border-[var(--fs-border)]"
                [class.fs-transparency-grid]="!editorFill()"
                [style.background-color]="editorFill()"
              >
                <canvas
                  #editCanvas
                  class="block max-h-[420px] max-w-full cursor-crosshair"
                  style="touch-action: none"
                  role="img"
                  [attr.aria-label]="'bg.editCanvas' | t"
                  data-testid="bg-edit-canvas"
                  (pointerdown)="onEditDown($event)"
                  (pointermove)="onEditMove($event)"
                  (pointerup)="onEditUp()"
                  (pointercancel)="onEditUp()"
                ></canvas>
              </div>
            }
          </section>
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
  readonly brushModes: MaskBrushMode[] = ['erase', 'restore'];
  readonly choice = signal<BgKey>('white');
  readonly custom = signal('#f2f2f2');
  readonly files = signal<QueuedFileItem[]>([]);
  readonly results = signal<ProcessedResultItem[]>([]);
  readonly status = signal<'idle' | 'processing' | 'done' | 'error'>('idle');
  readonly errorMessage = signal<string | null>(null);
  readonly note = signal<string | null>(null);
  readonly recolouring = signal(false);
  /** Current photo in the AI run: n of total and overall percent. */
  readonly inferStep = signal<{ n: number; total: number; percent: number } | null>(null);
  /** Checked in the browser only; during prerender it reads as supported so no warning is baked into the HTML. */
  readonly support = signal<{ ok: boolean; reason?: string }>({ ok: true });
  readonly supportReason = computed(() => this.support().reason ?? '');
  readonly colourError = computed(() => (this.choice() === 'custom' && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(this.custom().trim()) ? this.i18n.t('bg.badColour') : ''));
  readonly inferenceRuns = this.bg.inferenceRuns;
  readonly bgState = this.bg.state;

  readonly downloadPercent = computed<number | null>(() => {
    if (this.bg.state() === 'ready') return 100;
    const d = this.bg.download();
    if (!d) return 0;
    return d.totalBytes ? Math.min(99, Math.round((d.loadedBytes / d.totalBytes) * 100)) : null;
  });
  readonly downloadText = computed(() => {
    const state = this.bg.state();
    if (state === 'ready') return this.i18n.t('bg.modelReady');
    const d = this.bg.download();
    if (state !== 'loading' || !d) return this.i18n.t('bg.modelWaiting');
    const mb = (b: number): string => (b / 1048576).toFixed(1);
    return d.totalBytes
      ? this.i18n.t('bg.downloading', { loaded: mb(d.loadedBytes), total: mb(d.totalBytes) })
      : this.i18n.t('bg.downloadingUnknown', { loaded: mb(d.loadedBytes) });
  });
  readonly inferState = computed(() => {
    const s = this.inferStep();
    if (!s) return 'waiting';
    return s.percent >= 100 ? 'done' : 'running';
  });
  readonly inferPercent = computed(() => this.inferStep()?.percent ?? 0);
  readonly inferText = computed(() => {
    const s = this.inferStep();
    if (!s) return this.i18n.t('bg.inferenceWaiting');
    if (s.percent >= 100) return this.i18n.t('bg.inferenceDone', { total: s.total });
    return this.i18n.t('bg.working', { n: s.n, total: s.total });
  });

  /** What the workspace's status card shows: the download while loading, then the AI run. */
  readonly progress = computed<ProcessingProgress | null>(() => {
    const status = this.status();
    if (status === 'done') return { stage: 'optimizing', percent: 100, message: '' };
    if (status !== 'processing') return null;
    if (this.bg.state() === 'loading') {
      return { stage: 'preparing', percent: this.downloadPercent(), message: `${this.i18n.t('bg.stepDownload')}: ${this.downloadText()}` };
    }
    const s = this.inferStep();
    return { stage: 'processing', percent: s?.percent ?? 0, message: s ? this.i18n.t('bg.working', { n: s.n, total: s.total }) : this.i18n.t('bg.loadingModel') };
  });

  readonly editor = signal<EditorState | null>(null);
  readonly brushMode = signal<MaskBrushMode>('erase');
  readonly brushSize = signal(24);
  readonly editorFill = computed(() => {
    if (this.colourError()) return null;
    try {
      return backgroundFill(this.background());
    } catch {
      return null;
    }
  });
  private readonly editCanvas = viewChild<ElementRef<HTMLCanvasElement>>('editCanvas');

  cancelled = false;
  private readonly urls = new Set<string>();
  /** Cached cut-outs by result id, so colour changes and touch-ups never re-run the model. */
  private readonly cutouts = new Map<string, Cutout>();
  private warnings = '';
  private recolourGen = 0;
  private customTimer: ReturnType<typeof setTimeout> | null = null;
  private stroke: { x: number; y: number } | null = null;
  private drawnEditor: EditorState['display'] | null = null;

  constructor() {
    // Draw the whole photo when the editor opens (or switches photo) and its canvas exists.
    effect(() => {
      const canvas = this.editCanvas()?.nativeElement;
      const ed = this.editor();
      if (!canvas || !ed || this.drawnEditor === ed.display) return;
      this.drawnEditor = ed.display;
      canvas.width = ed.display.width;
      canvas.height = ed.display.height;
      canvas.getContext('2d')?.putImageData(ed.display, 0, 0);
    });
  }

  ngOnInit(): void {
    this.seo.applyTool('/remove-background');
    if (typeof window !== 'undefined') this.support.set(this.bg.support());
  }

  ngOnDestroy(): void {
    if (this.customTimer) clearTimeout(this.customTimer);
    this.urls.forEach((u) => URL.revokeObjectURL(u));
  }

  private url(blob: Blob): string {
    const u = URL.createObjectURL(blob);
    this.urls.add(u);
    return u;
  }

  private revoke(u: string | null | undefined): void {
    if (u && this.urls.delete(u)) URL.revokeObjectURL(u);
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

  pick(key: BgKey): void {
    this.choice.set(key);
    void this.recolour();
  }

  setCustom(value: string): void {
    this.custom.set(value);
    if (this.customTimer) clearTimeout(this.customTimer);
    this.customTimer = setTimeout(() => void this.recolour(), 250);
  }

  private toResult(cut: Cutout, blob: Blob): ProcessedResultItem {
    const { item, segment } = cut;
    const ext = blob.type === 'image/png' ? 'png' : 'jpg';
    const stem = item.file.name.replace(/\.[^.]+$/, '');
    return {
      id: `${item.id}-nobg`,
      sourceName: item.file.name,
      blob,
      previewUrl: this.url(blob),
      metadata: {
        fileName: `${stem}-no-background.${ext}`,
        mimeType: blob.type,
        format: ext,
        originalSizeBytes: item.file.size,
        outputSizeBytes: blob.size,
        compressionRatioPercent: computeCompressionRatioPercent(item.file.size, blob.size),
        outputDimensions: { width: segment.width, height: segment.height },
        processingLocation: 'browser',
        processingTimeMs: segment.inferenceMs,
        warnings: [],
      },
    };
  }

  private replaceResult(next: ProcessedResultItem): void {
    this.results.update((list) =>
      list.map((r) => {
        if (r.id !== next.id) return r;
        this.revoke(r.previewUrl);
        return next;
      }),
    );
  }

  async process(): Promise<void> {
    const items = this.files();
    if (!items.length) return;
    this.cancelled = false;
    this.recolourGen++;
    this.recolouring.set(false);
    this.closeEditor();
    this.status.set('processing');
    this.errorMessage.set(null);
    this.note.set(null);
    this.results().forEach((r) => this.revoke(r.previewUrl));
    this.results.set([]);
    this.cutouts.clear();
    this.inferStep.set(null);
    const warnings: string[] = [];
    try {
      if (this.bg.state() !== 'ready') await this.bg.load();
      const background = this.background();
      const out: ProcessedResultItem[] = [];
      const total = items.length;
      for (const [i, item] of items.entries()) {
        if (this.cancelled) break;
        this.inferStep.set({ n: i + 1, total, percent: batchPercent(i, total) });
        // Cached per file: a photo that was already processed is not run through the model again.
        const segment = await this.bg.segment(item.file, (f) => this.inferStep.set({ n: i + 1, total, percent: batchPercent(i, total, f * 0.9) }));
        const cut: Cutout = { item, segment };
        const result = this.toResult(cut, await this.bg.composite(item.file, segment, background));
        this.cutouts.set(result.id, cut);
        if (segment.foreground < 0.02 || segment.foreground > 0.98) warnings.push(this.i18n.t('bg.noSubject', { name: item.file.name }));
        out.push(result);
        this.results.set([...out]);
        this.inferStep.set({ n: i + 1, total, percent: batchPercent(i + 1, total) });
      }
      this.warnings = warnings.join(' ');
      if (this.cancelled) {
        this.status.set(out.length ? 'done' : 'idle');
        return;
      }
      this.status.set('done');
      if (this.warnings) this.note.set(this.warnings);
    } catch (err) {
      this.status.set('error');
      this.errorMessage.set((err as Error).message || this.i18n.t('bg.failed'));
    }
  }

  /** New background for every finished photo, from the cached cut-outs only (the model does not run). */
  async recolour(): Promise<void> {
    if (this.status() !== 'done' || !this.cutouts.size || this.colourError()) return;
    const gen = ++this.recolourGen;
    const background = this.background();
    this.recolouring.set(true);
    this.note.set(this.i18n.t('bg.recolouring'));
    try {
      for (const r of this.results()) {
        const cut = this.cutouts.get(r.id);
        if (!cut) continue;
        const blob = await this.bg.composite(cut.item.file, cut.segment, background);
        if (gen !== this.recolourGen) return;
        this.replaceResult(this.toResult(cut, blob));
      }
      this.note.set([this.warnings, this.i18n.t('bg.recoloured')].filter(Boolean).join(' '));
    } catch (err) {
      this.errorMessage.set((err as Error).message || this.i18n.t('bg.failed'));
    } finally {
      if (gen === this.recolourGen) this.recolouring.set(false);
    }
  }

  // --- Touch-up editor ---

  async openEditor(resultId: string): Promise<void> {
    const cutout = this.cutouts.get(resultId);
    if (!cutout) return;
    const display = await this.bg.photoPixels(cutout.item.file, cutout.segment);
    const { mask } = cutout.segment;
    for (let i = 0; i < mask.length; i++) display.data[i * 4 + 3] = mask[i];
    this.editor.set({ resultId, cutout, display });
  }

  closeEditor(): void {
    this.stroke = null;
    this.drawnEditor = null;
    this.editor.set(null);
  }

  private point(ev: PointerEvent, canvas: HTMLCanvasElement): { x: number; y: number; scale: number } {
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.width / Math.max(1, rect.width);
    return { x: (ev.clientX - rect.left) * scale, y: (ev.clientY - rect.top) * scale, scale };
  }

  onEditDown(ev: PointerEvent): void {
    const ed = this.editor();
    if (!ed) return;
    const canvas = ev.currentTarget as HTMLCanvasElement;
    ev.preventDefault();
    canvas.setPointerCapture?.(ev.pointerId);
    const p = this.point(ev, canvas);
    const seg = ed.cutout.segment;
    this.stroke = { x: p.x, y: p.y };
    this.refresh(ed, canvas, paintMask(seg.mask, seg.width, seg.height, p.x, p.y, (this.brushSize() / 2) * p.scale, this.brushMode()));
  }

  onEditMove(ev: PointerEvent): void {
    const ed = this.editor();
    if (!ed || !this.stroke) return;
    const canvas = ev.currentTarget as HTMLCanvasElement;
    const p = this.point(ev, canvas);
    const seg = ed.cutout.segment;
    this.refresh(ed, canvas, paintStroke(seg.mask, seg.width, seg.height, this.stroke, p, (this.brushSize() / 2) * p.scale, this.brushMode()));
    this.stroke = { x: p.x, y: p.y };
  }

  onEditUp(): void {
    const ed = this.editor();
    if (!ed || !this.stroke) return;
    this.stroke = null;
    ed.cutout.segment.edited = true;
    this.editor.set({ ...ed }); // same pixels; refreshes the "undo" button
    void this.applyEdit(ed);
  }

  /** Copies the painted part of the mask into the preview. */
  private refresh(ed: EditorState, canvas: HTMLCanvasElement, rect: MaskRect | null): void {
    if (!rect) return;
    const { mask, width } = ed.cutout.segment;
    const data = ed.display.data;
    for (let y = rect.y; y < rect.y + rect.height; y++) {
      for (let x = rect.x; x < rect.x + rect.width; x++) {
        const i = y * width + x;
        data[i * 4 + 3] = mask[i];
      }
    }
    canvas.getContext('2d')?.putImageData(ed.display, 0, 0, rect.x, rect.y, rect.width, rect.height);
  }

  private async applyEdit(ed: EditorState): Promise<void> {
    if (this.colourError()) return;
    const blob = await this.bg.composite(ed.cutout.item.file, ed.cutout.segment, this.background());
    this.replaceResult(this.toResult(ed.cutout, blob));
    this.note.set(this.i18n.t('bg.editSaved'));
  }

  async resetEdits(): Promise<void> {
    const ed = this.editor();
    if (!ed) return;
    this.bg.resetEdits(ed.cutout.segment);
    await this.openEditor(ed.resultId);
    const current = this.editor();
    if (current) await this.applyEdit(current);
  }

  async downloadZip(): Promise<void> {
    const { downloadEntriesAsZip } = await import('../../shared/utils/zip-download');
    await downloadEntriesAsZip(this.results().map((r) => ({ fileName: r.metadata.fileName, data: r.blob })), 'filezyro-no-background.zip');
  }

  reset(): void {
    this.cancelled = true;
    this.recolourGen++;
    this.recolouring.set(false);
    this.closeEditor();
    this.files.set([]);
    this.results().forEach((r) => this.revoke(r.previewUrl));
    this.results.set([]);
    this.cutouts.clear();
    this.status.set('idle');
    this.inferStep.set(null);
    this.errorMessage.set(null);
    this.note.set(null);
    this.warnings = '';
  }
}
