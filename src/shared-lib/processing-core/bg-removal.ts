/**
 * Pure helpers for in-browser background removal with U²-Netp (320×320 salient-object model).
 * Kept free of DOM and ONNX types so they run in Node tests.
 */

export const U2NETP_INPUT_SIZE = 320;
const MEAN = [0.485, 0.456, 0.406] as const;
const STD = [0.229, 0.224, 0.225] as const;

/**
 * Exact sizes of the files the browser downloads on first use, for the progress bar when the server does not send a
 * usable Content-Length (streamed or compressed responses). A test checks them against the real files.
 */
export const BG_ASSET_BYTES = {
  model: 4_574_861,
  runtime: 14_848_852,
} as const;

/** Background choices offered by the tools. `custom` carries its own colour. */
export type BackgroundChoice = 'transparent' | 'white' | 'blue' | { custom: string };

export const BACKGROUND_COLOURS = {
  white: '#ffffff',
  /** A plain mid blue, as some ID and visa photos ask for. */
  blue: '#1e6fd9',
} as const;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Colour to paint behind the subject, or null for a transparent PNG. Throws on an invalid custom colour. */
export function backgroundFill(choice: BackgroundChoice): string | null {
  if (choice === 'transparent') return null;
  if (choice === 'white' || choice === 'blue') return BACKGROUND_COLOURS[choice];
  if (!HEX.test(choice.custom.trim())) throw new Error('Choose a colour like #ffffff.');
  return choice.custom.trim().toLowerCase();
}

/**
 * RGBA pixels of a size×size image → the model's NCHW float input. Matches the reference pre-processing
 * (rembg): divide by the brightest channel value, then ImageNet mean/std.
 */
export function rgbaToU2netInput(rgba: Uint8ClampedArray | Uint8Array, size = U2NETP_INPUT_SIZE): Float32Array {
  const plane = size * size;
  if (rgba.length !== plane * 4) throw new Error(`Expected ${plane * 4} RGBA values, got ${rgba.length}.`);
  let max = 0;
  for (let i = 0; i < rgba.length; i += 4) max = Math.max(max, rgba[i], rgba[i + 1], rgba[i + 2]);
  const scale = max > 0 ? max : 1;
  const out = new Float32Array(plane * 3);
  for (let p = 0, i = 0; p < plane; p++, i += 4) {
    out[p] = (rgba[i] / scale - MEAN[0]) / STD[0];
    out[plane + p] = (rgba[i + 1] / scale - MEAN[1]) / STD[1];
    out[2 * plane + p] = (rgba[i + 2] / scale - MEAN[2]) / STD[2];
  }
  return out;
}

/** The model's raw saliency map → 0–255 alpha values (min–max normalised, as the reference does). */
export function saliencyToAlpha(map: Float32Array | number[]): Uint8ClampedArray {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of map) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const range = hi - lo;
  const out = new Uint8ClampedArray(map.length);
  if (!(range > 1e-6)) return out.fill(range === 0 && hi > 0.5 ? 255 : 0);
  for (let i = 0; i < map.length; i++) out[i] = Math.round(((map[i] - lo) / range) * 255);
  return out;
}

/** Largest side processed; bigger photos are scaled down first to keep memory bounded on phones. */
export const BG_MAX_SIDE = 2000;

export function fitWithin(width: number, height: number, maxSide = BG_MAX_SIDE): { width: number; height: number } {
  const s = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) };
}

/** Share of pixels the mask keeps (alpha ≥ 128). Used to warn when nothing, or everything, was detected. */
export function foregroundShare(alpha: Uint8ClampedArray): number {
  let n = 0;
  for (const a of alpha) if (a >= 128) n++;
  return alpha.length ? n / alpha.length : 0;
}

/** Manual touch-up: 'erase' hides pixels the AI kept, 'restore' brings back original pixels it removed. */
export type MaskBrushMode = 'erase' | 'restore';

export interface MaskRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Paints one round brush dab into a full-size alpha mask (one byte per pixel, row-major).
 * The outer 30% of the radius is feathered so edits blend in. Returns the changed area, or null if the
 * dab fell outside the image.
 */
export function paintMask(mask: Uint8ClampedArray, width: number, height: number, cx: number, cy: number, radius: number, mode: MaskBrushMode): MaskRect | null {
  if (mask.length !== width * height) throw new Error(`Mask has ${mask.length} values for a ${width}×${height} image.`);
  const r = Math.max(0.5, radius);
  const x0 = Math.max(0, Math.floor(cx - r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const x1 = Math.min(width - 1, Math.ceil(cx + r));
  const y1 = Math.min(height - 1, Math.ceil(cy + r));
  if (x0 > x1 || y0 > y1) return null;
  const solid = 0.7;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (t >= 1) continue;
      const strength = t <= solid ? 1 : (1 - t) / (1 - solid);
      const i = y * width + x;
      mask[i] = mode === 'erase' ? mask[i] * (1 - strength) : mask[i] + (255 - mask[i]) * strength;
    }
  }
  return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * Paints dabs along a line (one pointer move), spaced closely enough to leave no gaps. The start point itself is
 * not painted again (the previous move or the pointer-down dab already did). Returns the changed area.
 */
export function paintStroke(
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
  radius: number,
  mode: MaskBrushMode,
): MaskRect | null {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / Math.max(1, radius / 3)));
  let box: MaskRect | null = null;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const r = paintMask(mask, width, height, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, radius, mode);
    box = unionRect(box, r);
  }
  return box;
}

export function unionRect(a: MaskRect | null, b: MaskRect | null): MaskRect | null {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

/** Writes the mask into the alpha channel of RGBA pixels, in place. */
export function applyMaskToRgba(rgba: Uint8ClampedArray, mask: Uint8ClampedArray): Uint8ClampedArray {
  if (rgba.length !== mask.length * 4) throw new Error(`Expected ${mask.length * 4} RGBA values, got ${rgba.length}.`);
  for (let i = 0; i < mask.length; i++) rgba[i * 4 + 3] = mask[i];
  return rgba;
}

/** Overall batch percentage from photos finished plus progress (0–1) through the current one. */
export function batchPercent(done: number, total: number, current = 0): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((done + Math.max(0, Math.min(1, current))) / total) * 100)));
}
