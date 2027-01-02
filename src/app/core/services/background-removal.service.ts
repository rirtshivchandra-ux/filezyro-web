import { Injectable, signal } from '@angular/core';
import {
  U2NETP_INPUT_SIZE,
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
/** Bump when the model file changes, so browsers drop the old cached copy. */
const MODEL_CACHE = 'filezyro-models-v1';

export type BgSupport = { ok: true } | { ok: false; reason: string };

export interface BgRemovalResult {
  blob: Blob;
  width: number;
  height: number;
  /** Share of the image kept as foreground (0–1); near 0 or 1 usually means the subject was not found. */
  foreground: number;
  inferenceMs: number;
}

type Ort = typeof import('onnxruntime-web');

/**
 * Background removal with U²-Netp running in the visitor's browser through ONNX Runtime Web (WebAssembly).
 * The runtime and model load only when first used; the model is kept in Cache Storage, and one inference
 * session is created per page visit and reused for every photo.
 */
@Injectable({ providedIn: 'root' })
export class BackgroundRemovalService {
  /** 'idle' → 'loading' (first use) → 'ready'. */
  readonly state = signal<'idle' | 'loading' | 'ready'>('idle');
  /** Model download progress 0–100 while loading, null when the size is unknown. */
  readonly loadProgress = signal<number | null>(null);

  private session: Promise<{ ort: Ort; session: InferenceSession }> | null = null;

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

  /** Loads (once) and returns the runtime and session. Safe to call repeatedly. */
  private ensureSession(): Promise<{ ort: Ort; session: InferenceSession }> {
    if (!this.session) {
      this.state.set('loading');
      this.session = (async () => {
        const ort = await import('onnxruntime-web/wasm');
        ort.env.wasm.wasmPaths = ORT_WASM_PATH;
        // Threads need cross-origin isolation (COOP/COEP), which would break other features; one thread is enough for 320×320.
        ort.env.wasm.numThreads = 1;
        const model = await this.fetchModel();
        const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
        this.state.set('ready');
        return { ort, session };
      })().catch((err: unknown) => {
        this.session = null;
        this.state.set('idle');
        throw err instanceof Error ? err : new Error(String(err));
      });
    }
    return this.session;
  }

  /** Model bytes from Cache Storage, or downloaded with progress and then cached. */
  private async fetchModel(): Promise<Uint8Array> {
    const cache = typeof caches !== 'undefined' ? await caches.open(MODEL_CACHE).catch(() => null) : null;
    const cached = await cache?.match(U2NETP_MODEL_URL);
    if (cached) {
      this.loadProgress.set(100);
      return new Uint8Array(await cached.arrayBuffer());
    }
    const res = await fetch(U2NETP_MODEL_URL);
    if (!res.ok) throw new Error(`Could not download the AI model (HTTP ${res.status}).`);
    const total = Number(res.headers.get('content-length')) || 0;
    const reader = res.body?.getReader();
    let bytes: Uint8Array;
    if (reader) {
      const parts: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        this.loadProgress.set(total ? Math.min(99, Math.round((got / total) * 100)) : null);
      }
      bytes = new Uint8Array(got);
      let offset = 0;
      for (const p of parts) {
        bytes.set(p, offset);
        offset += p.length;
      }
    } else {
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    this.loadProgress.set(100);
    await cache?.put(U2NETP_MODEL_URL, new Response(bytes as BlobPart, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => undefined);
    return bytes;
  }

  /**
   * Cuts the subject out of a photo and puts it on the chosen background.
   * Transparent output is PNG; a coloured background gives a high-quality JPEG.
   */
  async remove(file: Blob, background: BackgroundChoice): Promise<BgRemovalResult> {
    const support = this.support();
    if (!support.ok) throw new Error(support.reason);
    const fill = backgroundFill(background);
    const { ort, session } = await this.ensureSession();

    const bitmap = await createImageBitmap(file).catch(() => {
      throw new Error('This image could not be read. Use a JPEG, PNG or WebP photo.');
    });
    try {
      const { width, height } = fitWithin(bitmap.width, bitmap.height);

      // 1. Model input: the photo squeezed to 320×320.
      const n = U2NETP_INPUT_SIZE;
      const small = this.canvas(n, n);
      small.ctx.drawImage(bitmap, 0, 0, n, n);
      const input = rgbaToU2netInput(small.ctx.getImageData(0, 0, n, n).data, n);

      const start = performance.now();
      const feeds = { [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, n, n]) };
      const outputs = await session.run(feeds);
      const inferenceMs = Math.round(performance.now() - start);
      const saliency = outputs[session.outputNames[0]].data as Float32Array;
      for (const t of Object.values(outputs)) t.dispose?.();

      // 2. Mask at 320×320, then scaled (smoothly) to the photo's size.
      const alphaSmall = saliencyToAlpha(saliency);
      const maskSmall = this.canvas(n, n);
      const maskData = maskSmall.ctx.createImageData(n, n);
      for (let i = 0; i < alphaSmall.length; i++) {
        maskData.data[i * 4 + 3] = alphaSmall[i];
      }
      maskSmall.ctx.putImageData(maskData, 0, 0);

      // 3. Photo with the mask as its alpha channel.
      const out = this.canvas(width, height);
      out.ctx.imageSmoothingQuality = 'high';
      out.ctx.drawImage(maskSmall.canvas, 0, 0, width, height);
      out.ctx.globalCompositeOperation = 'source-in';
      out.ctx.drawImage(bitmap, 0, 0, width, height);

      let final = out;
      if (fill) {
        final = this.canvas(width, height);
        final.ctx.fillStyle = fill;
        final.ctx.fillRect(0, 0, width, height);
        final.ctx.drawImage(out.canvas, 0, 0);
      }
      const blob = await new Promise<Blob>((resolve, reject) =>
        final.canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Could not encode the result.'))),
          fill ? 'image/jpeg' : 'image/png',
          fill ? 0.95 : undefined,
        ),
      );
      return { blob, width, height, foreground: foregroundShare(alphaSmall), inferenceMs };
    } finally {
      bitmap.close();
    }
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
