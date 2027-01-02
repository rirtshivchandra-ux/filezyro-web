import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  EXAM_PACKS,
  checkOutput,
  formatBytes,
  presetById,
  requirementFromPreset,
  type OutputCheck,
  type OutputRequirement,
} from '@filesetu/processing-core';
import type { GovernmentDocumentPreset } from '@filesetu/shared-types';
import { BackgroundRemovalService } from '../../core/services/background-removal.service';
import { FileProcessingApiService } from '../../core/services/file-processing-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import type { TranslationKey } from '../../core/i18n/en';
import { FileDropComponent } from '../../shared/components/file-drop.component';
import { PresetInfoComponent } from '../../shared/components/preset-info.component';
import { UtilityShellComponent } from '../../shared/components/utility-shell.component';

type Kind = 'photo' | 'signature';

interface PackOutput {
  kind: Kind;
  fileName: string;
  blob: Blob;
  url: string;
  ok: boolean;
  checks: OutputCheck[];
  serverNote?: string;
}

interface CustomSpec {
  width: number;
  height: number;
  minKb: number | null;
  maxKb: number | null;
}

/**
 * Exam Form Ready Pack: pick an exam, add a photo and a signature, and get both files sized for that form,
 * each checked against the requirement (pixels, JPEG, KB range) before download. Reuses the passport-photo
 * and signature endpoints, and the in-browser AI background remover for an optional white background.
 */
@Component({
  selector: 'app-exam-form-pack',
  standalone: true,
  imports: [FormsModule, UtilityShellComponent, FileDropComponent, PresetInfoComponent, TranslatePipe],
  template: `
    <app-utility-shell slug="exam-form-ready-pack" [wide]="true" [note]="'pack.privacy' | t">
      <div class="grid gap-5 lg:grid-cols-12">
        <section class="space-y-4 lg:col-span-5" aria-labelledby="pack-step1">
          <div class="fs-panel p-4 space-y-3">
            <h2 id="pack-step1" class="text-[14px] font-semibold text-[var(--fs-text)]">1. {{ 'pack.chooseExam' | t }}</h2>
            <label class="fs-label" for="pack-exam">{{ 'pack.exam' | t }}</label>
            <select id="pack-exam" class="fs-select" [ngModel]="packId()" (ngModelChange)="selectPack($event)">
              @for (p of packs; track p.id) {
                <option [value]="p.id">{{ p.name }}</option>
              }
              <option value="custom">{{ 'pack.custom' | t }}</option>
            </select>

            @if (packId() === 'custom') {
              @for (k of kinds; track k) {
                <fieldset class="rounded-[8px] border border-[var(--fs-border)] p-3">
                  <legend class="px-1 text-[12px] font-semibold text-[var(--fs-text)]">{{ (k === 'photo' ? 'pack.photo' : 'pack.signature') | t }}</legend>
                  <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div><label class="fs-label" [for]="'c-' + k + '-w'">{{ 'pack.widthPx' | t }}</label><input class="fs-input tabular-nums" type="number" min="50" [id]="'c-' + k + '-w'" [ngModel]="custom()[k].width" (ngModelChange)="setCustom(k, 'width', $event)" /></div>
                    <div><label class="fs-label" [for]="'c-' + k + '-h'">{{ 'pack.heightPx' | t }}</label><input class="fs-input tabular-nums" type="number" min="50" [id]="'c-' + k + '-h'" [ngModel]="custom()[k].height" (ngModelChange)="setCustom(k, 'height', $event)" /></div>
                    <div><label class="fs-label" [for]="'c-' + k + '-min'">{{ 'pack.minKb' | t }}</label><input class="fs-input tabular-nums" type="number" min="0" [id]="'c-' + k + '-min'" [ngModel]="custom()[k].minKb" (ngModelChange)="setCustom(k, 'minKb', $event)" /></div>
                    <div><label class="fs-label" [for]="'c-' + k + '-max'">{{ 'pack.maxKb' | t }}</label><input class="fs-input tabular-nums" type="number" min="1" [id]="'c-' + k + '-max'" [ngModel]="custom()[k].maxKb" (ngModelChange)="setCustom(k, 'maxKb', $event)" /></div>
                  </div>
                </fieldset>
              }
              @if (customError()) {
                <p class="text-[12px] text-[var(--fs-danger)]" role="alert">{{ customError() }}</p>
              }
            } @else {
              @if (photoPreset(); as p) {
                <app-preset-info [preset]="p" />
              }
              @if (signaturePreset(); as s) {
                <app-preset-info [preset]="s" />
              }
              @if (pack()?.livePhoto) {
                <p class="rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12px] text-[var(--fs-text)]" data-testid="pack-live-photo">{{ 'pack.livePhoto' | t }}</p>
              } @else if (!photoPreset() || !signaturePreset()) {
                <p class="text-[12px] text-[var(--fs-text-muted)]">{{ 'pack.partial' | t }}</p>
              }
            }
          </div>
        </section>

        <section class="space-y-4 lg:col-span-7" aria-labelledby="pack-step2">
          <div class="fs-panel p-4 space-y-4">
            <h2 id="pack-step2" class="text-[14px] font-semibold text-[var(--fs-text)]">2. {{ 'pack.addFiles' | t }}</h2>
            <div class="grid gap-4 sm:grid-cols-2">
              @if (needs('photo')) {
                <div>
                  <p class="fs-label">{{ 'pack.photo' | t }}</p>
                  @if (photoFile(); as f) {
                    <div class="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-2.5 text-[12.5px]">
                      <span class="truncate" data-testid="pack-photo-name">{{ f.name }} · {{ size(f.size) }}</span>
                      <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" (click)="photoFile.set(null)">{{ 'tool.clear' | t }}</button>
                    </div>
                  } @else {
                    <app-file-drop accept="image/jpeg,image/png,image/webp" [maxSizeMb]="20" [label]="'pack.dropPhoto' | t" [hint]="'pack.photoHint' | t" (filesSelected)="pick(photoFile, $event)" />
                  }
                </div>
              }
              @if (needs('signature')) {
                <div>
                  <p class="fs-label">{{ 'pack.signature' | t }}</p>
                  @if (signatureFile(); as f) {
                    <div class="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-2.5 text-[12.5px]">
                      <span class="truncate" data-testid="pack-signature-name">{{ f.name }} · {{ size(f.size) }}</span>
                      <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" (click)="signatureFile.set(null)">{{ 'tool.clear' | t }}</button>
                    </div>
                  } @else {
                    <app-file-drop accept="image/jpeg,image/png,image/webp" [maxSizeMb]="20" [label]="'pack.dropSignature' | t" [hint]="'pack.signatureHint' | t" (filesSelected)="pick(signatureFile, $event)" />
                  }
                </div>
              }
            </div>

            @if (needs('photo')) {
              <label class="flex items-start gap-2 rounded-[8px] border border-[var(--fs-border)] bg-[var(--fs-bg)] p-3 text-[12.5px]">
                <input type="checkbox" class="mt-0.5 h-4 w-4 accent-[var(--fs-primary)]" [ngModel]="aiWhite()" (ngModelChange)="aiWhite.set($event)" [disabled]="!aiSupported().ok" />
                <span>
                  <span class="font-medium text-[var(--fs-text)]">{{ 'pack.aiWhite' | t }}</span>
                  <span class="mt-0.5 block text-[12px] text-[var(--fs-text-muted)]">{{ aiSupported().ok ? ('pack.aiWhiteHint' | t) : aiSupported().reason }}</span>
                </span>
              </label>
            }

            <div class="flex flex-wrap gap-2">
              <button type="button" class="fs-btn fs-btn-primary fs-btn-lg" [disabled]="!canRun()" (click)="run()">
                {{ (busy() ? 'pack.working' : 'pack.run') | t }}
              </button>
              @if (outputs().length) {
                <button type="button" class="fs-btn fs-btn-secondary fs-btn-lg" (click)="reset()">{{ 'tool.startOver' | t }}</button>
              }
            </div>
            @if (stepText()) {
              <p class="text-[12.5px] text-[var(--fs-text-muted)]" role="status" aria-live="polite">{{ stepText() }}</p>
            }
            @if (error()) {
              <p class="rounded-[8px] border border-red-500/40 bg-[var(--fs-danger-muted)] p-3 text-[12.5px] text-[var(--fs-danger)]" role="alert">{{ error() }}</p>
            }
          </div>

          @if (outputs().length) {
            <div class="fs-panel p-4 space-y-4" aria-labelledby="pack-step3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 id="pack-step3" class="text-[14px] font-semibold text-[var(--fs-text)]">3. {{ 'pack.results' | t }}</h2>
                <button type="button" class="fs-btn fs-btn-primary" (click)="downloadZip()">{{ 'tool.downloadZip' | t }}</button>
              </div>
              <div class="grid gap-4 sm:grid-cols-2">
                @for (o of outputs(); track o.kind) {
                  <article class="rounded-[10px] border p-3" [style.border-color]="o.ok ? 'rgba(22,163,74,.45)' : 'rgba(217,119,6,.55)'" [attr.data-testid]="'pack-result-' + o.kind">
                    <div class="flex items-center justify-between gap-2">
                      <h3 class="text-[13px] font-semibold text-[var(--fs-text)]">{{ (o.kind === 'photo' ? 'pack.photo' : 'pack.signature') | t }}</h3>
                      <span class="fs-tag" [style.color]="o.ok ? 'var(--fs-success)' : 'var(--fs-warning)'">{{ (o.ok ? 'pack.ready' : 'pack.notReady') | t }}</span>
                    </div>
                    <img [src]="o.url" [alt]="o.fileName" class="mx-auto my-3 max-h-48 rounded border border-[var(--fs-border)] object-contain" />
                    <ul class="space-y-1 text-[12px]">
                      @for (c of o.checks; track c.id) {
                        <li class="flex items-start gap-1.5" [attr.data-check]="c.id" [attr.data-ok]="c.ok">
                          <span aria-hidden="true" [style.color]="c.ok ? 'var(--fs-success)' : 'var(--fs-danger)'">{{ c.ok ? '✓' : '✗' }}</span>
                          <span class="text-[var(--fs-text-muted)]">{{ checkLabel(c.id) }}: <strong class="text-[var(--fs-text)]">{{ c.actual }}</strong> ({{ 'pack.required' | t }} {{ c.expected }})</span>
                        </li>
                      }
                    </ul>
                    @if (o.serverNote) {
                      <p class="mt-2 text-[11.5px] text-[var(--fs-warning)]">{{ o.serverNote }}</p>
                    }
                    <button type="button" class="fs-btn fs-btn-secondary mt-3 w-full" (click)="download(o)">{{ 'tool.download' | t }} {{ o.fileName }}</button>
                  </article>
                }
              </div>
              <p class="text-[11.5px] text-[var(--fs-text-subtle)]">{{ 'pack.disclaimer' | t }}</p>
            </div>
          }
        </section>
      </div>
    </app-utility-shell>
  `,
})
export class ExamFormPackComponent implements OnInit, OnDestroy {
  private readonly api = inject(FileProcessingApiService);
  private readonly bg = inject(BackgroundRemovalService);
  private readonly i18n = inject(I18nService);

  readonly packs = EXAM_PACKS;
  readonly kinds: Kind[] = ['photo', 'signature'];
  readonly packId = signal<string>('ssc');
  readonly custom = signal<Record<Kind, CustomSpec>>({
    photo: { width: 413, height: 531, minKb: 20, maxKb: 50 },
    signature: { width: 472, height: 236, minKb: 10, maxKb: 20 },
  });
  readonly photoFile = signal<File | null>(null);
  readonly signatureFile = signal<File | null>(null);
  readonly aiWhite = signal(false);
  readonly aiSupported = signal<{ ok: boolean; reason?: string }>({ ok: true });
  readonly busy = signal(false);
  readonly stepText = signal('');
  readonly error = signal('');
  readonly outputs = signal<PackOutput[]>([]);

  readonly pack = computed(() => EXAM_PACKS.find((p) => p.id === this.packId()));
  readonly photoPreset = computed(() => presetById(this.pack()?.photoPresetId));
  readonly signaturePreset = computed(() => presetById(this.pack()?.signaturePresetId));
  readonly customError = computed(() => {
    for (const k of this.kinds) {
      const c = this.custom()[k];
      if (!(c.width >= 50 && c.height >= 50 && c.width <= 4000 && c.height <= 4000)) return this.i18n.t('pack.err.dims');
      if (c.maxKb !== null && c.minKb !== null && c.minKb > c.maxKb) return this.i18n.t('pack.err.kb');
    }
    return '';
  });

  ngOnInit(): void {
    if (typeof window !== 'undefined') this.aiSupported.set(this.bg.support());
  }

  ngOnDestroy(): void {
    this.outputs().forEach((o) => URL.revokeObjectURL(o.url));
  }

  needs(kind: Kind): boolean {
    if (this.packId() === 'custom') return true;
    return kind === 'photo' ? !!this.photoPreset() : !!this.signaturePreset();
  }

  canRun(): boolean {
    if (this.busy() || (this.packId() === 'custom' && this.customError())) return false;
    const photoOk = !this.needs('photo') || !!this.photoFile();
    const sigOk = !this.needs('signature') || !!this.signatureFile();
    return photoOk && sigOk && (!!this.photoFile() || !!this.signatureFile());
  }

  pick(target: { set(v: File | null): void }, files: File[]): void {
    target.set(files.length ? files[0] : null);
    this.reset();
  }

  selectPack(id: string): void {
    this.packId.set(id);
    this.reset();
  }

  setCustom(kind: Kind, field: keyof CustomSpec, value: unknown): void {
    const n = value === '' || value === null ? null : Number(value);
    this.custom.update((c) => ({ ...c, [kind]: { ...c[kind], [field]: field === 'width' || field === 'height' ? n ?? 0 : n } }));
  }

  size(bytes: number): string {
    return formatBytes(bytes);
  }

  checkLabel(id: OutputCheck['id']): string {
    return this.i18n.t(('pack.check.' + id) as TranslationKey);
  }

  /** The server form fields and the requirement to check against, for a preset or the custom values. */
  private spec(kind: Kind): { fields: Record<string, string>; req: OutputRequirement; preset?: GovernmentDocumentPreset } {
    if (this.packId() !== 'custom') {
      const preset = kind === 'photo' ? this.photoPreset()! : this.signaturePreset()!;
      return {
        preset,
        req: requirementFromPreset(preset),
        fields: {
          presetId: preset.id,
          width: String(preset.width),
          height: String(preset.height),
          unit: preset.unit,
          dpi: String(preset.dpi),
          ...(preset.minSizeKb ? { minSizeKb: String(preset.minSizeKb) } : {}),
          ...(preset.maxSizeKb ? { maxSizeKb: String(preset.maxSizeKb) } : {}),
        },
      };
    }
    const c = this.custom()[kind];
    return {
      req: { widthPx: c.width, heightPx: c.height, minKb: c.minKb ?? undefined, maxKb: c.maxKb ?? undefined, format: 'jpeg' },
      fields: {
        width: String(c.width),
        height: String(c.height),
        unit: 'px',
        dpi: '300',
        ...(c.minKb ? { minSizeKb: String(c.minKb) } : {}),
        ...(c.maxKb ? { maxSizeKb: String(c.maxKb) } : {}),
      },
    };
  }

  async run(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.outputs().forEach((o) => URL.revokeObjectURL(o.url));
    this.outputs.set([]);
    const results: PackOutput[] = [];
    try {
      const photo = this.photoFile();
      if (photo && this.needs('photo')) {
        let source: Blob = photo;
        if (this.aiWhite()) {
          this.stepText.set(this.i18n.t(this.bg.state() === 'ready' ? 'pack.step.ai' : 'pack.step.aiFirst'));
          await new Promise((r) => setTimeout(r, 30));
          source = (await this.bg.remove(photo, 'white')).blob;
        }
        this.stepText.set(this.i18n.t('pack.step.photo'));
        const spec = this.spec('photo');
        results.push(await this.process('photo', '/document/passport-photo', source, photo.name, { ...spec.fields, fit: 'cover', backgroundColor: '#ffffff' }, spec.req));
      }
      const sig = this.signatureFile();
      if (sig && this.needs('signature')) {
        this.stepText.set(this.i18n.t('pack.step.signature'));
        const spec = this.spec('signature');
        results.push(await this.process('signature', '/document/signature-resize', sig, sig.name, spec.fields, spec.req));
      }
      this.outputs.set(results);
      this.stepText.set(results.every((r) => r.ok) ? this.i18n.t('pack.allReady') : this.i18n.t('pack.someNotReady'));
    } catch (err) {
      this.outputs.set(results);
      this.stepText.set('');
      this.error.set(this.explain(err));
    } finally {
      this.busy.set(false);
    }
  }

  private async process(kind: Kind, endpoint: string, file: Blob, name: string, fields: Record<string, string>, req: OutputRequirement): Promise<PackOutput> {
    const fd = new FormData();
    fd.append('file', file, name.replace(/\.[^.]+$/, '') + (file.type === 'image/png' ? '.png' : '.jpg'));
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    const res = await this.api.postMultipartBinary(endpoint, fd);
    const blob = res.blob;
    const bitmap = await createImageBitmap(blob);
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const verdict = checkOutput(req, { head, sizeBytes: blob.size, width: bitmap.width, height: bitmap.height });
    bitmap.close();
    const exam = this.packId() === 'custom' ? 'custom' : this.packId();
    return {
      kind,
      fileName: `${exam}-${kind}.jpg`,
      blob,
      url: URL.createObjectURL(blob),
      ok: verdict.ok,
      checks: verdict.checks,
      serverNote: res.metadata.warnings?.join(' ') || undefined,
    };
  }

  private explain(err: unknown): string {
    const e = err as { status?: number; message?: string; error?: unknown };
    if (e?.status === 0) return this.i18n.t('pack.err.offline');
    if (e?.status === 429) return this.i18n.t('pack.err.busy');
    return (err as Error)?.message || this.i18n.t('bg.failed');
  }

  download(o: PackOutput): void {
    const a = document.createElement('a');
    a.href = o.url;
    a.download = o.fileName;
    a.click();
  }

  async downloadZip(): Promise<void> {
    const { downloadEntriesAsZip } = await import('../../shared/utils/zip-download');
    const exam = this.packId();
    await downloadEntriesAsZip(this.outputs().map((o) => ({ fileName: o.fileName, data: o.blob })), `${exam}-form-pack.zip`);
  }

  reset(): void {
    this.outputs().forEach((o) => URL.revokeObjectURL(o.url));
    this.outputs.set([]);
    this.error.set('');
    this.stepText.set('');
  }
}
