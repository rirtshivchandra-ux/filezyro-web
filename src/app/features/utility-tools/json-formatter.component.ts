import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  convertJsonText, DEFAULT_JSON_TEXT_OPTIONS, fileBaseName, JsonInputError, type JsonIndent, type JsonTextMode, type JsonTextResult,
} from '@filesetu/processing-core';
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
  imports: [FormsModule, UtilityShellComponent, CopyButtonComponent, JsonEditorComponent],
  template: `
    <app-utility-shell slug="json-formatter" [wide]="true" note="Your text is processed in your browser and is never uploaded. Up to 10 MB is supported.">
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
          <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" (click)="sample()">Sample</button>
          <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" [disabled]="!text()" (click)="clear()">Clear</button>
        </div>
      </div>

      <div class="grid gap-4 lg:grid-cols-2">
        <section class="fs-panel p-4" aria-label="Input">
          <app-json-editor
            [(value)]="text"
            [title]="mode() === 'parse' ? 'String input' : 'JSON input'"
            [height]="420"
            [error]="outcome().error"
            [placeholder]="mode() === 'parse' ? 'Paste an escaped JSON string, for example &quot;{\\&quot;a\\&quot;:1}&quot;' : 'Paste JSON here or drop a .json file'"
            (fileLoaded)="onFile($event)"
          />
        </section>

        <section class="fs-panel p-4" aria-label="Result" aria-live="polite">
          <app-json-editor
            [value]="outcome().result?.text ?? ''"
            [title]="current().outTitle"
            [height]="420"
            [readonly]="true"
            [allowUpload]="false"
            placeholder="The result appears here"
          >
            <ng-container editor-actions>
              <app-copy-button [text]="outcome().result?.text ?? ''" label="Copy" [disabled]="!outcome().result" />
              <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" [disabled]="!outcome().result" data-testid="download" (click)="download()">Download</button>
              <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" [disabled]="!outcome().result" data-testid="use-as-input" (click)="useAsInput()">Use as input</button>
            </ng-container>
          </app-json-editor>
          @if (outcome().result; as r) {
            <p class="mt-1.5 text-[12.5px] text-[var(--fs-text-muted)]" data-testid="result-info">{{ r.info }}</p>
            @for (w of r.warnings; track w) {
              <p class="mt-1 text-[12.5px] text-amber-700" role="status" data-testid="result-warning">{{ w }}</p>
            }
          }
        </section>
      </div>
    </app-utility-shell>
  `,
})
export class JsonFormatterComponent {
  readonly modes = MODES;
  readonly mode = signal<JsonTextMode>('format');
  readonly text = signal('');
  readonly indent = signal<JsonIndent>(DEFAULT_JSON_TEXT_OPTIONS.indent);
  readonly sortKeys = signal(false);
  readonly quotes = signal(true);
  readonly minifyFirst = signal(true);
  private fileBase = 'data';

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

  download(): void {
    const r = this.outcome().result;
    if (!r) return;
    const mode = this.mode();
    const suffix = mode === 'format' ? 'formatted' : mode === 'minify' ? 'minified' : mode === 'stringify' ? 'string' : 'parsed';
    const isJson = mode !== 'stringify';
    downloadBlob(new Blob([r.text], { type: isJson ? 'application/json' : 'text/plain;charset=utf-8' }), `${this.fileBase}-${suffix}.${isJson ? 'json' : 'txt'}`);
  }
}
