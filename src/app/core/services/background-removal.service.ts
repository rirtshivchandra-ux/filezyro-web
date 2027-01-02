import { Injectable, signal } from '@angular/core';
import {
  BG_ASSET_BYTES,
  U2NETP_INPUT_SIZE,
  applyMaskToRgba,
  backgroundFill,
  fitWithin,
  foregroundShare,
  rgbaToU2netInput,
  saliencyToAlpha,
  type BackgroundChoice,
} from '@filesetu/processing-core';
import type { InferenceSession } from 'onnxruntime-web';

/** Served from this site (public/models), so no third-party AI service ever sees a photo. */
export const U2NETP_MODEL_URL = '/models/u2netp.onnx';
/** ONNX Runtime's WebAssembly files, copied from node_modules at build time (angular.json assets). */
const ORT_WASM_PATH = '/ort/';
const ORT_WASM_FILE = 'ort-wasm-simd-threaded.wasm';
/** Bump when the model file changes, so browsers drop the old cached copy. */
const MODEL_CACHE = 'filezyro-models-v1';

export type BgSupport = { ok: true } | { ok: false; reason: string };

/** Bytes of the AI runtime and model fetched so far, for the first-use download bar. */
export interface BgDownloadProgress {
  loadedBytes: number;
  /** Null when the server did not say how big the files are. */
  totalBytes: number | null;
}

/**
 * The AI's cut-out for one photo, kept so a new background colour (or a manual touch-up) never runs the model again.
 * `mask` is full size and editable; `aiMask` is the untouched 320×320 model output, used to undo touch-ups.
 */
export interface BgSegment {
  width: number;
  height: number;
  mask: Uint8ClampedArray;
  readonly aiMask: Uint8ClampedArray;
  /** Share of the image kept as foreground (0–1); near 0 or 1 usually means the subject was not found. */
  foreground: number;
  inferenceMs: number;
  edited: boolean;
}

export interface BgRemovalResult {
  blob: Blob;
  width: number;
  height: number;
  foreground: number;
  inferenceMs: number;
}

type Ort = typeof import('onnxruntime-web');

/**
 * Background removal with U²-Netp running in the visitor's browser through ONNX Runtime Web (WebAssembly).
 * The runtime and model load only when first used and are kept in Cache Storage; one inference session is
 * created per page visit. Each photo is segmented once ({@link segment}) and its mask cached, so changing the
 * background only re-composites ({@link composite}).
 */
@Injectable({ providedIn: 'root' })
export class BackgroundRemovalService {
  /** 'idle' → 'loading' (first use) → 'ready'. */
  readonly state = signal<'idle' | 'loading' | 'ready'>('idle');
  /** Download of the runtime and model while loading; null before loading starts. */
  readonly download = signal<BgDownloadProgress | null>(null);
  /** How many times the model has run on this page. Changing colours must not increase it. */
  readonly inferenceRuns = signal(0);

  private session: Promise<{ ort: Ort; session: InferenceSession }> | null = null;
  private readonly segments = new WeakMap<Blob, Promise<BgSegment>>();

  /** Checks the things that make the model fail or crash a tab, before downloading anything. */
  support(): BgSupport {
    if (typeof window === 'undefined') return { ok: false, reason: 'Background removal runs in the browser.' };
    if (typeof WebAssembly !== 'object' || typeof WebAssembly.instantiate !== 'function') {
      return { ok: false, reason: 'This browser does not support WebAssembly, which the AI model needs. Try a current Chrome, Edge, Firefox or Safari.' };
    }
    const canvas = document.createElement('canvas');
    if (!canvas.getContext('2d')) return { ok: false, reason: 'This browser cannot draw images on a canvas.' };
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (typeof memory === 'number' && memory < 2) {
      return { ok: false, reason: `This device reports ${memory} GB of memory; the AI model needs about 2 GB. Try on a computer or a newer phone.` };
    }
    return { ok: true };
  }

  /** Starts (or joins) loading the runtime and model. Safe to call repeatedly. */
  load(): Promise<void> {
    return this.ensureSession().then(() => undefined);
  }

  private ensureSession(): Promise<{ ort: Ort; session: InferenceSession }> {
    if (!this.session) {
      this.state.set('loading');
      this.download.set({ loadedBytes: 0, totalBytes: null });
      this.session = (async () => {
        const ort = await import('onnxruntime-web/wasm');
        ort.env.wasm.wasmPaths = ORT_WASM_PATH;
        // Threads need cross-origin isolation (COOP/COEP), which would break other features; one thread is enough for 320×320.
        ort.env.wasm.numThreads = 1;
        const version = ort.env.versions?.web ?? 'unknown';
        const [wasm, model] = await this.fetchAll([
          { url: `${ORT_WASM_PATH}${ORT_WASM_FILE}`, cacheKey: `${ORT_WASM_PATH}${ORT_WASM_FILE}?v=${version}`, what: 'AI runtime', expected: BG_ASSET_BYTES.runtime },
          { url: U2NETP_MODEL_URL, cacheKey: U2NETP_MODEL_URL, what: 'AI model', expected: BG_ASSET_BYTES.model },
        ]);
        // Hand the runtime over already downloaded, so its bytes count towards the progress bar.
        ort.env.wasm.wasmBinary = wasm;
        const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
        this.state.set('ready');
        return { ort, session };
      })().catch((err: unknown) => {
        this.session = null;
        this.state.set('idle');
        this.download.set(null);
        throw err instanceof Error ? err : new Error(String(err));
      });
    }
    return this.session;
  }

  /** Fetches the files in parallel (from Cache Storage when present), reporting the combined byte count. */
  private async fetchAll(files: Array<{ url: string; cacheKey: string; what: string; expected: number }>): Promise<Uint8Array[]> {
    const cache = typeof caches !== 'undefined' ? await caches.open(MODEL_CACHE).catch(() => null) : null;
    const sizes: Array<number | null> = files.map(() => null);
    const got: number[] = files.map(() => 0);
    const report = (): void => {
      const known = sizes.every((s) => s !== null);
      this.download.set({
        loadedBytes: got.reduce((a, b) => a + b, 0),
        totalBytes: known ? (sizes as number[]).reduce((a, b) => a + b, 0) : null,
      });
    };
    return Promise.all(
      files.map(async (f, i) => {
        const cached = await cache?.match(f.cacheKey);
        if (cached) {
          const bytes = new Uint8Array(await cached.arrayBuffer());
          sizes[i] = got[i] = bytes.length;
          report();
          return bytes;
        }
        const res = await fetch(f.url);
        if (!res.ok) throw new Error(`Could not download the ${f.what} (HTTP ${res.status}).`);
        // A compressed response's Content-Length is the compressed size, so it cannot be trusted for progress;
        // fall back to the known file size.
        const length = Number(res.headers.get('content-length')) || 0;
        sizes[i] = length && !res.headers.get('content-encoding') ? length : f.expected;
        const reader = res.body?.getReader();
        let bytes: Uint8Array;
        if (reader) {
          const parts: Uint8Array[] = [];
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value);
            got[i] += value.length;
            if ((sizes[i] ?? 0) < got[i]) sizes[i] = null; // not the file we expected: show bytes only
            report();
          }
          bytes = new Uint8Array(got[i]);
          let offset = 0;
          for (const p of parts) {
            bytes.set(p, offset);
            offset += p.length;
          }
        } else {
          bytes = new Uint8Array(await res.arrayBuffer());
        }
        sizes[i] = got[i] = bytes.length;
        report();
        await cache?.put(f.cacheKey, new Response(bytes as BlobPart, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => undefined);
        return bytes;
      }),
    );
  }

  /**
   * Finds the subject in a photo. The result is cached per file, so asking again (for another background,
   * or after a touch-up) returns the same segment without running the model.
   * `onStage` receives 0–1 as the photo is read, run through the model and turned into a mask.
   */
  segment(file: Blob, onStage?: (fraction: number) => void): Promise<BgSegment> {
    const hit = this.segments.get(file);
    if (hit) {
      onStage?.(1);
      return hit;
    }
    const job = this.runSegmentation(file, onStage).catch((err: unknown) => {
      this.segments.delete(file);
      throw err;
    });
    this.segments.set(file, job);
    return job;
  }

  /** True when this photo's cut-out is already cached. */
  hasSegment(file: Blob): boolean {
    return this.segments.has(file);
  }

  private async runSegmentation(file: Blob, onStage?: (fraction: number) => void): Promise<BgSegment> {
    const support = this.support();
    if (!support.ok) throw new Error(support.reason);
    const { ort, session } = await this.ensureSession();
    const bitmap = await this.bitmap(file);
    try {
      onStage?.(0.1);
      const { width, height } = fitWithin(bitmap.width, bitmap.height);
      // Model input: the photo squeezed to 320×320.
      const n = U2NETP_INPUT_SIZE;
      const small = this.canvas(n, n);
      small.ctx.drawImage(bitmap, 0, 0, n, n);
      const input = rgbaToU2netInput(small.ctx.getImageData(0, 0, n, n).data, n);
      onStage?.(0.2);
      await nextFrame(); // let the progress paint before the model blocks the thread

      const start = performance.now();
      const outputs = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, n, n]) });
      const inferenceMs = Math.round(performance.now() - start);
      this.inferenceRuns.update((c) => c + 1);
      const saliency = outputs[session.outputNames[0]].data as Float32Array;
      const aiMask = saliencyToAlpha(saliency);
      for (const t of Object.values(outputs)) t.dispose?.();
      onStage?.(0.9);

      const segment: BgSegment = { width, height, aiMask, mask: this.scaleMask(aiMask, width, height), foreground: foregroundShare(aiMask), inferenceMs, edited: false };
      onStage?.(1);
      return segment;
    } finally {
      bitmap.close();
    }
  }

  /** The 320×320 model mask scaled (smoothly) to the photo's size, one alpha byte per pixel. */
  private scaleMask(aiMask: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
    const n = U2NETP_INPUT_SIZE;
    const small = this.canvas(n, n);
    const data = small.ctx.createImageData(n, n);
    for (let i = 0; i < aiMask.length; i++) data.data[i * 4 + 3] = aiMask[i];
    small.ctx.putImageData(data, 0, 0);
    const big = this.canvas(width, height);
    big.ctx.imageSmoothingQuality = 'high';
    big.ctx.drawImage(small.canvas, 0, 0, width, height);
    const rgba = big.ctx.getImageData(0, 0, width, height).data;
    const mask = new Uint8ClampedArray(width * height);
    for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4 + 3];
    return mask;
  }

  /** Throws away manual touch-ups and goes back to the AI's own cut-out. */
  resetEdits(segment: BgSegment): void {
    segment.mask = this.scaleMask(segment.aiMask, segment.width, segment.height);
    segment.edited = false;
  }

  /** The photo's own pixels at the segment's size, for the touch-up editor. */
  async photoPixels(file: Blob, segment: BgSegment): Promise<ImageData> {
    const bitmap = await this.bitmap(file);
    try {
      const c = this.canvas(segment.width, segment.height);
      c.ctx.drawImage(bitmap, 0, 0, segment.width, segment.height);
      return c.ctx.getImageData(0, 0, segment.width, segment.height);
    } finally {
      bitmap.close();
    }
  }

  /**
   * Puts the cut-out on a background, using the cached mask only (no model run).
   * Transparent output is PNG; a coloured background gives a high-quality JPEG.
   */
  async composite(file: Blob, segment: BgSegment, background: BackgroundChoice): Promise<Blob> {
    const fill = backgroundFill(background);
    const pixels = await this.photoPixels(file, segment);
    applyMaskToRgba(pixels.data, segment.mask);
    const out = this.canvas(segment.width, segment.height);
    out.ctx.putImageData(pixels, 0, 0);
    let final = out;
    if (fill) {
      final = this.canvas(segment.width, segment.height);
      final.ctx.fillStyle = fill;
      final.ctx.fillRect(0, 0, segment.width, segment.height);
      final.ctx.drawImage(out.canvas, 0, 0);
    }
    return new Promise<Blob>((resolve, reject) =>
      final.canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Could not encode the result.'))),
        fill ? 'image/jpeg' : 'image/png',
        fill ? 0.95 : undefined,
      ),
    );
  }

  /** Segment (cached) and composite in one call. */
  async remove(file: Blob, background: BackgroundChoice): Promise<BgRemovalResult> {
    backgroundFill(background); // fail fast on a bad colour, before any download
    const segment = await this.segment(file);
    const blob = await this.composite(file, segment, background);
    return { blob, width: segment.width, height: segment.height, foreground: segment.foreground, inferenceMs: segment.inferenceMs };
  }

  private bitmap(file: Blob): Promise<ImageBitmap> {
    return createImageBitmap(file).catch(() => {
      throw new Error('This image could not be read. Use a JPEG, PNG or WebP photo.');
    });
  }

  private canvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Your browser could not create a drawing surface.');
    return { canvas, ctx };
  }
}

function nextFrame(): Promise<void> {
  return new Promise((r) => setTimeout(r, 16));
}
