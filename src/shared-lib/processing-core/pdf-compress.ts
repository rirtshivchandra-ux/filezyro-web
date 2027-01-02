/**
 * Target-size PDF compression, browser side. A PDF cannot be shrunk to an exact size by rewriting its
 * structure alone when most of the weight is page images, so the engine falls back to re-rendering pages
 * as JPEG. This module holds the pure decisions (which render settings to try, in what order) so they can
 * be unit tested without a browser.
 */
export interface PdfCompressionRung {
  /** pdf.js render scale; 1 = 72 DPI. */
  scale: number;
  /** JPEG quality, 0-1. */
  quality: number;
}

/** From gentlest to most aggressive. Output size falls monotonically (in practice) down the list. */
export const PDF_COMPRESSION_RUNGS: readonly PdfCompressionRung[] = [
  { scale: 2.0, quality: 0.8 },
  { scale: 1.6, quality: 0.7 },
  { scale: 1.35, quality: 0.65 },
  { scale: 1.15, quality: 0.55 },
  { scale: 1.0, quality: 0.5 },
  { scale: 0.85, quality: 0.45 },
  { scale: 0.7, quality: 0.4 },
  { scale: 0.55, quality: 0.35 },
  { scale: 0.45, quality: 0.3 },
];

/** Hard ceiling on pages that are re-rendered in the browser, to keep memory and time bounded. */
export const PDF_COMPRESS_MAX_PAGES = 200;

export interface PdfCompressAttempt {
  rung: number;
  sizeBytes: number;
}

/**
 * Binary-searches the rung ladder for the gentlest setting whose output fits `targetBytes`.
 * `render(rungIndex)` produces the output size for that rung. At most ceil(log2(n))+1 renders happen,
 * which matters because each render re-draws every page.
 *
 * Returns the best fitting rung, or the most aggressive one when nothing fits (`fits: false`).
 */
export async function searchCompressionRung(
  targetBytes: number,
  render: (rungIndex: number) => Promise<number>,
  rungCount: number = PDF_COMPRESSION_RUNGS.length,
): Promise<{ rung: number; sizeBytes: number; fits: boolean; attempts: PdfCompressAttempt[] }> {
  const attempts: PdfCompressAttempt[] = [];
  const sizeOf = async (rung: number): Promise<number> => {
    const known = attempts.find((a) => a.rung === rung);
    if (known) return known.sizeBytes;
    const sizeBytes = await render(rung);
    attempts.push({ rung, sizeBytes });
    return sizeBytes;
  };

  // If even the most aggressive rung is too big there is nothing to search.
  const last = rungCount - 1;
  const lastSize = await sizeOf(last);
  if (lastSize > targetBytes) return { rung: last, sizeBytes: lastSize, fits: false, attempts };

  let lo = 0;
  let hi = last; // hi always fits
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await sizeOf(mid)) <= targetBytes) hi = mid;
    else lo = mid + 1;
  }
  return { rung: hi, sizeBytes: await sizeOf(hi), fits: true, attempts };
}

/** Parses "200", "200 KB" or "0.5 MB" into bytes. Returns null for empty, non-numeric or non-positive input. */
export function parseTargetSize(raw: string | number | null | undefined, defaultUnit: 'kb' | 'mb' = 'kb'): number | null {
  if (raw == null) return null;
  const m = String(raw).trim().toLowerCase().replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*(kb|mb)?$/);
  if (!m) return null;
  const value = Number(m[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = m[2] ?? defaultUnit;
  return Math.round(value * (unit === 'mb' ? 1024 * 1024 : 1024));
}
