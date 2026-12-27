import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';

type Kind = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null' | 'more';

interface TreeRow {
  /** JSONPath-style path. Unique per node, so it also identifies the node when it is opened or closed. */
  path: string;
  depth: number;
  /** Property name, array index, or null for the root. */
  key: string | number | null;
  kind: Kind;
  /** The value for scalars, the brackets for containers. */
  text: string;
  /** For containers: "5 keys" / "3 items". */
  summary: string;
  expandable: boolean;
  open: boolean;
  /** The row that closes an open container: } or ]. */
  closing: boolean;
  comma: boolean;
}

const ROW_HEIGHT = 22;
const MAX_ROWS = 100_000;
const MAX_DEPTH = 256;
const MAX_TEXT = 300;
const SIMPLE_KEY = /^[A-Za-z_$][\w$]*$/;

function childPath(parent: string, key: string | number): string {
  if (typeof key === 'number') return `${parent}[${key}]`;
  return SIMPLE_KEY.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;
}

/**
 * Collapsible JSON viewer. Click an arrow to open or close one object or array, or use Expand all /
 * Collapse all. Only the rows on screen are drawn, so very large documents stay fast. Click a key to
 * copy its path.
 */
@Component({
  selector: 'app-json-tree',
  standalone: true,
  template: `
    <div class="flex flex-wrap items-center gap-1.5 pb-2">
      <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" data-testid="tree-expand-all" (click)="expandAll()">Expand all</button>
      <button type="button" class="fs-btn fs-btn-ghost fs-btn-sm" data-testid="tree-collapse-all" (click)="collapseAll()">Collapse all</button>
      <span class="ml-auto text-[12px] text-[var(--fs-text-muted)]" data-testid="tree-count">{{ tree().rows.length.toLocaleString('en-US') }} rows shown · click a key to copy its path</span>
    </div>
    @if (tree().invalid) {
      <p class="text-[13px] text-[var(--fs-text-muted)]">The result is not a JSON object or array, so there is nothing to expand. Use the Text view.</p>
    } @else {
      <div
        class="jt rounded-[10px] border border-[var(--fs-border)] bg-[var(--fs-surface)]"
        [style.height.px]="height()"
        role="tree"
        aria-label="JSON tree"
        tabindex="-1"
        (scroll)="onScroll($event)"
      >
        <div class="relative" [style.height.px]="tree().rows.length * rowHeight">
          <div class="absolute left-0 right-0" [style.top.px]="slice().offset">
            @for (r of slice().rows; track r.path + (r.closing ? '/end' : '')) {
              <div class="jt-row" role="treeitem" [attr.aria-level]="r.depth + 1" [attr.aria-expanded]="r.expandable ? r.open : null" [style.padding-left.px]="8 + r.depth * 18">
                @if (r.expandable) {
                  <button type="button" class="jt-tog" [attr.aria-label]="(r.open ? 'Collapse ' : 'Expand ') + (r.key ?? 'root')" data-testid="tree-toggle" (click)="toggle(r)">
                    <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" [style.transform]="r.open ? 'rotate(90deg)' : 'none'"><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  </button>
                } @else {
                  <span class="jt-tog"></span>
                }
                @if (!r.closing && r.key !== null) {
                  @if (typeof r.key === 'number') {
                    <span class="jt-idx">{{ r.key }}</span><span class="jt-p">: </span>
                  } @else {
                    <span class="jt-key" role="button" tabindex="0" title="Copy path" (click)="copyPath(r)" (keydown.enter)="copyPath(r)">"{{ r.key }}"</span><span class="jt-p">: </span>
                  }
                }
                <span [class]="'jt-' + r.kind" [title]="r.kind === 'string' && r.text.length > 40 ? r.text : ''">{{ r.text }}</span>
                @if (r.summary) { <span class="jt-sum">{{ r.summary }}</span> }
                @if (r.comma) { <span class="jt-p">,</span> }
              </div>
            }
          </div>
        </div>
      </div>
      @if (tree().truncated) {
        <p class="mt-1.5 text-[12px] text-amber-700" role="status">Showing the first {{ maxRows.toLocaleString('en-US') }} rows. Collapse some sections or use the Text view to see the rest.</p>
      }
    }
  `,
  styles: [`
    .jt{overflow:auto;font:12.5px/22px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--fs-text,#0f172a)}
    .jt-row{display:flex;align-items:center;height:22px;white-space:pre;gap:0}
    .jt-row:hover{background:var(--fs-surface-hover,#f1f5f9)}
    .jt-tog{display:inline-flex;align-items:center;justify-content:center;flex:none;width:18px;height:18px;margin-right:2px;border:0;border-radius:4px;background:transparent;color:var(--fs-text-muted,#64748b);cursor:pointer;padding:0}
    button.jt-tog:hover{background:var(--fs-border,#e2e8f0);color:var(--fs-text,#0f172a)}
    button.jt-tog:focus-visible{outline:2px solid var(--fs-primary);outline-offset:1px}
    .jt-tog svg{transition:transform .12s}
    .jt-key{color:#7c3aed;cursor:pointer;border-radius:3px}
    .jt-key:hover{text-decoration:underline}
    .jt-key:focus-visible{outline:2px solid var(--fs-primary)}
    .jt-idx{color:var(--fs-text-subtle,#94a3b8)}
    .jt-p{color:var(--fs-text-muted,#64748b)}
    .jt-sum{margin-left:8px;color:var(--fs-text-subtle,#94a3b8);font-style:italic}
    .jt-string{color:#047857;overflow:hidden;text-overflow:ellipsis}
    .jt-number{color:#b45309}
    .jt-boolean{color:#be123c}
    .jt-null{color:#64748b;font-style:italic}
    .jt-object,.jt-array,.jt-more{color:var(--fs-text,#0f172a)}
  `],
})
export class JsonTreeComponent {
  private readonly toast = inject(ToastService);

  /** The JSON text to show. */
  readonly text = input.required<string>();
  readonly height = input(420);

  readonly rowHeight = ROW_HEIGHT;
  readonly maxRows = MAX_ROWS;
  private readonly openDepth = signal(2);
  private readonly overrides = signal<ReadonlyMap<string, boolean>>(new Map());
  private readonly scrollTop = signal(0);

  private readonly root = computed<{ ok: boolean; value: unknown }>(() => {
    try {
      return { ok: true, value: JSON.parse(this.text()) };
    } catch {
      return { ok: false, value: null };
    }
  });

  readonly tree = computed<{ rows: TreeRow[]; truncated: boolean; invalid: boolean }>(() => {
    const root = this.root();
    if (!root.ok || root.value === null || typeof root.value !== 'object') return { rows: [], truncated: false, invalid: true };
    const openDepth = this.openDepth();
    const overrides = this.overrides();
    const rows: TreeRow[] = [];
    let truncated = false;

    const walk = (value: unknown, key: string | number | null, depth: number, path: string, last: boolean): void => {
      if (rows.length >= MAX_ROWS) { truncated = true; return; }
      const comma = !last;
      if (value !== null && typeof value === 'object') {
        const isArray = Array.isArray(value);
        const keys = isArray ? [] : Object.keys(value as object);
        const count = isArray ? (value as unknown[]).length : keys.length;
        const noun = isArray ? (count === 1 ? 'item' : 'items') : count === 1 ? 'key' : 'keys';
        const [o, c] = isArray ? ['[', ']'] : ['{', '}'];
        const kind: Kind = isArray ? 'array' : 'object';
        if (count === 0) {
          rows.push({ path, depth, key, kind, text: o + c, summary: '', expandable: false, open: false, closing: false, comma });
          return;
        }
        if (depth >= MAX_DEPTH) {
          rows.push({ path, depth, key, kind: 'more', text: '…', summary: 'too deeply nested to show', expandable: false, open: false, closing: false, comma });
          return;
        }
        const open = overrides.get(path) ?? depth < openDepth;
        if (!open) {
          rows.push({ path, depth, key, kind, text: `${o} … ${c}`, summary: `${count.toLocaleString('en-US')} ${noun}`, expandable: true, open: false, closing: false, comma });
          return;
        }
        rows.push({ path, depth, key, kind, text: o, summary: `${count.toLocaleString('en-US')} ${noun}`, expandable: true, open: true, closing: false, comma: false });
        if (isArray) {
          const arr = value as unknown[];
          for (let i = 0; i < arr.length && !truncated; i++) walk(arr[i], i, depth + 1, childPath(path, i), i === arr.length - 1);
        } else {
          const obj = value as Record<string, unknown>;
          for (let i = 0; i < keys.length && !truncated; i++) walk(obj[keys[i]], keys[i], depth + 1, childPath(path, keys[i]), i === keys.length - 1);
        }
        rows.push({ path, depth, key: null, kind, text: c, summary: '', expandable: false, open: false, closing: true, comma });
        return;
      }
      const scalar: Kind = value === null ? 'null' : typeof value === 'string' ? 'string' : typeof value === 'number' ? 'number' : 'boolean';
      let text = scalar === 'string' ? JSON.stringify(value) : String(value);
      if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) + '…' + (scalar === 'string' ? '"' : '');
      rows.push({ path, depth, key, kind: scalar, text, summary: '', expandable: false, open: false, closing: false, comma });
    };

    walk(root.value, null, 0, '$', true);
    return { rows, truncated, invalid: false };
  });

  /** Only the rows that fit in the viewport (plus a margin) are rendered. */
  readonly slice = computed(() => {
    const rows = this.tree().rows;
    const start = Math.max(0, Math.floor(this.scrollTop() / ROW_HEIGHT) - 10);
    const end = Math.min(rows.length, start + Math.ceil(this.height() / ROW_HEIGHT) + 24);
    return { rows: rows.slice(start, end), offset: start * ROW_HEIGHT };
  });

  constructor() {
    // A new document starts from the default view instead of inheriting the old one's open sections.
    effect(() => {
      this.text();
      untracked(() => {
        this.openDepth.set(2);
        this.overrides.set(new Map());
      });
    });
  }

  onScroll(e: Event): void {
    this.scrollTop.set((e.target as HTMLElement).scrollTop);
  }

  toggle(row: TreeRow): void {
    const next = new Map(this.overrides());
    next.set(row.path, !row.open);
    this.overrides.set(next);
  }

  expandAll(): void {
    this.openDepth.set(Number.POSITIVE_INFINITY);
    this.overrides.set(new Map());
  }

  /** Closes everything below the top level, so each property of the root shows as one line. */
  collapseAll(): void {
    this.openDepth.set(1);
    this.overrides.set(new Map());
  }

  async copyPath(row: TreeRow): Promise<void> {
    try {
      await navigator.clipboard.writeText(row.path);
      this.toast.show('success', 'Path copied', row.path);
    } catch {
      this.toast.show('warning', 'Could not copy', 'Your browser blocked clipboard access.');
    }
  }
}
