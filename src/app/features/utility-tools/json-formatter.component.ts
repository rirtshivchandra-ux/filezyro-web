import { Component, ElementRef, HostListener, OnDestroy, computed, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  convertJsonText, DEFAULT_JSON_TEXT_OPTIONS, fileBaseName, JsonInputError, type JsonIndent, type JsonTextMode, type JsonTextResult,
} from '@filesetu/processing-core';
import { JsonTreeComponent } from '../../shared/components/json-tree.component';
import { JsonEditorComponent } from '../../shared/components/json-editor.component';
import { CopyButtonComponent, UtilityShellComponent, downloadBlob } from '../../shared/components/utility-shell.component';

const SAMPLE_JSON = JSON.stringify(
  { id: 101, name: 'Asha Verma', active: true, address: { city: 'Pune', zip: '411001' }, skills: ['Angular', 'Node'], manager: null, note: 'Said "hello"\nthen left' },
  null,
  2,
);
/** What JSON → String produces for the sample, so String → JSON has a realistic example. */
const SAMPLE_STRING = JSON.stringify(JSON.stringify({ id: 101, name: 'Asha Verma', active: true, address: { city: 'Pune' }, skills: ['Angular', 'Node'], manager: null }));

const MODES: ReadonlyArray<{ key: JsonTextMode; label: string; hint: string; outTitle: string }> = [
  { key: 'format', label: 'Format', hint: 'Beautify JSON and check that it is valid.', outTitle: 'Formatted JSON' },
  { key: 'minify', label: 'Minify', hint: 'Remove every space and line break.', outTitle: 'Minified JSON' },
  { key: 'stringify', label: 'JSON → String', hint: 'Escape JSON so it can sit inside a string (JSON.stringify).', outTitle: 'Escaped string' },
  { key: 'parse', label: 'String → JSON', hint: 'Unescape a JSON string back to readable JSON (JSON.parse).', outTitle: 'JSON' },
];

@Component({
  selector: 'app-json-formatter',
  standalone: true,
  imports: [FormsModule, UtilityShellComponent, CopyButtonComponent, JsonEditorComponent, JsonTreeComponent],
  template: `
    <app-utility-shell slug="json-formatter" [wide]="true" note="Your text is processed in your browser and is never uploaded. Up to 10 MB is supported.">
      <div #ws data-testid="workspace" [class]="fullscreen() ? 'fixed inset-0 z-[1000] overflow-auto bg-[var(--fs-bg)] p-4' : ''">
      <div class="mb-1 flex flex-wrap gap-2" role="group" aria-label="What do you want to do">
        @for (m of modes; track m.key) {
          <button
            type="button"
            class="fs-btn fs-btn-sm"
            [class.fs-btn-primary]="mode() === m.key"
            [class.fs-btn-secondary]="mode() !== m.key"
            [attr.aria-pressed]="mode() === m.key"
            [attr.data-testid]="'mode-' + m.key"
            (click)="setMode(m.key)"
          >{{ m.label }}</button>
        }
      </div>
      <p class="mb-3 text-[12.5px] text-[var(--fs-text-muted)]">{{ current().hint }}</p>

      <div class="fs-panel mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 p-3 text-[13px]" aria-label="Options">
        @if (mode() === 'format' || mode() === 'parse') {
          <label class="flex items-center gap-1.5">Indent
            <select class="fs-select !h-8 !w-auto" aria-label="Indent" [ngModel]="indent()" (ngModelChange)="indent.set($event)">
              <option value="2">2 spaces</option><option value="4">4 spaces</option><option value="tab">Tab</option>
            </select>
          </label>
        }
        @if (mode() === 'stringify') {
          <label class="flex items-center gap-1.5"><input type="checkbox" [ngModel]="quotes()" (ngModelChange)="quotes.set($event)" /> Keep the surrounding quotes</label>
          <label class="flex items-center gap-1.5"><input type="checkbox" [ngModel]="minifyFirst()" (ngModelChange)="minifyFirst.set($event)" /> Remove whitespace first</label>
        }
        <label class="flex items-center gap-1.5"><input type="checkbox" [ngModel]="sortKeys()" (ngModelChange)="sortKeys.set($event)" /> Sort keys A–Z</label>
        <div class="ml-auto flex items-center gap-2">
          <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" data-testid="fullscreen" [attr.aria-pressed]="fullscreen()" (click)="toggleFullscreen()">{{ fullscreen() ? 'Exit full screen' : 'Full screen' }}</button>
          <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" (click)="sample()">Sample</button>
          <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" [disabled]="!text()" (click)="clear()">Clear</button>
        </div>
      </div>

      <div class="grid gap-4 lg:grid-cols-2">
        <section class="fs-panel p-4" aria-label="Input">
          <app-json-editor
            [(value)]="text"
            [title]="mode() === 'parse' ? 'String input' : 'JSON input'"
            [height]="editorHeight()"
            [error]="outcome().error"
            [placeholder]="mode() === 'parse' ? 'Paste an escaped JSON string, for example &quot;{\\&quot;a\\&quot;:1}&quot;' : 'Paste JSON here or drop a .json file'"
            (fileLoaded)="onFile($event)"
          />
        </section>

        <section class="fs-panel p-4" aria-label="Result" aria-live="polite">
          <div class="flex flex-wrap items-center gap-2 pb-2">
            <span class="text-[12.5px] font-semibold text-[var(--fs-text)]">{{ current().outTitle }}</span>
            <div class="inline-flex overflow-hidden rounded-[8px] border border-[var(--fs-border)]" role="group" aria-label="Result view">
              <button type="button" class="px-2.5 py-1 text-[12px] font-medium" data-testid="view-text" [attr.aria-pressed]="view() === 'text'"
                [style.background-color]="view() === 'text' ? 'var(--fs-primary)' : 'transparent'" [style.color]="view() === 'text' ? '#fff' : 'var(--fs-text-muted)'" (click)="viewChoice.set('text')">Text</button>
              <button type="button" class="px-2.5 py-1 text-[12px] font-medium disabled:opacity-40" data-testid="view-tree" [attr.aria-pressed]="view() === 'tree'" [disabled]="!treeAvailable()"
                [attr.title]="treeAvailable() ? 'Collapsible tree' : 'The tree needs a JSON object or array as the result'"
                [style.background-color]="view() === 'tree' ? 'var(--fs-primary)' : 'transparent'" [style.color]="view() === 'tree' ? '#fff' : 'var(--fs-text-muted)'" (click)="viewChoice.set('tree')">Tree</button>
            </div>
            <div class="ml-auto flex flex-wrap items-center gap-1.5">
              <app-copy-button [text]="outcome().result?.text ?? ''" label="Copy" [disabled]="!outcome().result" />
              <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" [disabled]="!outcome().result" data-testid="download" (click)="download()">Download</button>
              <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" [disabled]="!outcome().result" data-testid="use-as-input" (click)="useAsInput()">Use as input</button>
            </div>
          </div>
          @if (view() === 'tree' && outcome().result; as r) {
            <app-json-tree [text]="r.text" [height]="editorHeight() - 40" />
          } @else {
            <app-json-editor
              [value]="outcome().result?.text ?? ''"
              [title]="current().outTitle"
              [height]="editorHeight()"
              [readonly]="true"
              [allowUpload]="false"
              [showHeader]="false"
              placeholder="The result appears here"
            />
          }
          @if (outcome().result; as r) {
            <p class="mt-1.5 text-[12.5px] text-[var(--fs-text-muted)]" data-testid="result-info">{{ r.info }}</p>
            @for (w of r.warnings; track w) {
              <p class="mt-1 text-[12.5px] text-amber-700" role="status" data-testid="result-warning">{{ w }}</p>
            }
          }
        </section>
      </div>
      </div>
    </app-utility-shell>
  `,
})
export class JsonFormatterComponent implements OnDestroy {
  readonly modes = MODES;
  readonly mode = signal<JsonTextMode>('format');
  readonly text = signal('');
  readonly indent = signal<JsonIndent>(DEFAULT_JSON_TEXT_OPTIONS.indent);
  readonly sortKeys = signal(false);
  readonly quotes = signal(true);
  readonly minifyFirst = signal(true);
  private fileBase = 'data';

  readonly viewChoice = signal<'text' | 'tree'>('text');
  readonly fullscreen = signal(false);
  readonly editorHeight = signal(420);
  private readonly ws = viewChild<ElementRef<HTMLElement>>('ws');
  /** True when the browser's own full screen is active, as opposed to the page-filling fallback. */
  private nativeFullscreen = false;

  readonly current = computed(() => MODES.find((m) => m.key === this.mode()) ?? MODES[0]);

  readonly outcome = computed<{ result: JsonTextResult | null; error: string }>(() => {
    const input = this.text();
    if (input.trim() === '') return { result: null, error: '' };
    try {
      const result = convertJsonText(input, {
        mode: this.mode(), indent: this.indent(), sortKeys: this.sortKeys(), quotes: this.quotes(), minifyFirst: this.minifyFirst(),
      });
      return { result, error: '' };
    } catch (e) {
      return { result: null, error: e instanceof JsonInputError ? e.message : 'Could not process this text.' };
    }
  });

  /** The tree needs a JSON object or array. JSON → String produces a string, so only the text view applies. */
  readonly treeAvailable = computed(() => {
    const r = this.outcome().result;
    return !!r && this.mode() !== 'stringify' && /^\s*[[{]/.test(r.text);
  });
  readonly view = computed<'text' | 'tree'>(() => (this.viewChoice() === 'tree' && this.treeAvailable() ? 'tree' : 'text'));

  setMode(m: JsonTextMode): void {
    this.mode.set(m);
  }

  sample(): void {
    this.text.set(this.mode() === 'parse' ? SAMPLE_STRING : SAMPLE_JSON);
  }

  clear(): void {
    this.text.set('');
  }

  onFile(name: string): void {
    this.fileBase = fileBaseName(name) || 'data';
  }

  /** Chains operations, for example JSON → String and then String → JSON to check a round trip. */
  useAsInput(): void {
    const r = this.outcome().result;
    if (r) this.text.set(r.text);
  }

  /** Full screen uses the browser's full screen when it is allowed and falls back to filling the page. */
  toggleFullscreen(): void {
    if (this.fullscreen()) {
      this.closeFullscreen();
      return;
    }
    this.fullscreen.set(true);
    document.body.style.overflow = 'hidden';
    this.updateHeight();
    const el = this.ws()?.nativeElement;
    if (el?.requestFullscreen) {
      el.requestFullscreen().then(
        () => { this.nativeFullscreen = true; },
        () => { this.nativeFullscreen = false; },
      );
    }
  }

  private closeFullscreen(): void {
    this.fullscreen.set(false);
    document.body.style.overflow = '';
    if (this.nativeFullscreen && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    this.nativeFullscreen = false;
    this.updateHeight();
  }

  private updateHeight(): void {
    this.editorHeight.set(this.fullscreen() ? Math.max(280, window.innerHeight - 280) : 420);
  }

  @HostListener('window:resize')
  onResize(): void {
    if (this.fullscreen()) this.updateHeight();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.fullscreen() && !this.nativeFullscreen) this.closeFullscreen();
  }

  /** The browser left full screen (for example the user pressed Esc). */
  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    if (this.fullscreen() && this.nativeFullscreen && !document.fullscreenElement) this.closeFullscreen();
  }

  ngOnDestroy(): void {
    if (this.fullscreen() && typeof document !== 'undefined') {
      document.body.style.overflow = '';
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    }
  }

  download(): void {
    const r = this.outcome().result;
    if (!r) return;
    const mode = this.mode();
    const suffix = mode === 'format' ? 'formatted' : mode === 'minify' ? 'minified' : mode === 'stringify' ? 'string' : 'parsed';
    const isJson = mode !== 'stringify';
    downloadBlob(new Blob([r.text], { type: isJson ? 'application/json' : 'text/plain;charset=utf-8' }), `${this.fileBase}-${suffix}.${isJson ? 'json' : 'txt'}`);
  }
}
