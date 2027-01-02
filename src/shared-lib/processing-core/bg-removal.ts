/**
 * Pure helpers for in-browser background removal with U²-Netp (320×320 salient-object model).
 * Kept free of DOM and ONNX types so they run in Node tests.
 */

export const U2NETP_INPUT_SIZE = 320;
const MEAN = [0.485, 0.456, 0.406] as const;
const STD = [0.229, 0.224, 0.225] as const;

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
