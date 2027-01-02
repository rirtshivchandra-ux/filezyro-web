import type { GovernmentDocumentPreset } from '@filesetu/shared-types';
import { GOVERNMENT_DOCUMENT_PRESETS } from './presets.js';
import { convertToPixels } from './units.js';

/**
 * Exam Form Ready Pack: one exam → the photo and signature presets it needs, and a checker that proves each
 * finished file really meets them (pixel size, file type, KB range) before the visitor uploads it.
 */
export interface ExamPack {
  id: string;
  name: string;
  photoPresetId?: string;
  signaturePresetId?: string;
  /** The notice says the form captures the photo live with a camera, so there is no photo file to prepare. */
  livePhoto?: boolean;
}

export const EXAM_PACKS: ExamPack[] = [
  { id: 'ssc', name: 'SSC (CGL 2026)', signaturePresetId: 'ssc-signature', livePhoto: true },
  { id: 'upsc', name: 'UPSC', photoPresetId: 'upsc-photo', signaturePresetId: 'upsc-signature' },
  { id: 'ibps', name: 'Banking (IBPS)', photoPresetId: 'ibps-photo', signaturePresetId: 'ibps-signature' },
  { id: 'bpsc', name: 'BPSC (72nd CCE)', signaturePresetId: 'bpsc-signature', livePhoto: true },
  { id: 'jee', name: 'JEE Main', photoPresetId: 'jee-photo', signaturePresetId: 'jee-signature' },
  { id: 'neet', name: 'NEET UG', photoPresetId: 'neet-photo', signaturePresetId: 'neet-signature' },
  { id: 'rrb', name: 'Railway (RRB)', signaturePresetId: 'rrb-signature' },
  { id: 'bihar-deled', name: 'Bihar D.El.Ed', photoPresetId: 'bihar-deled-photo', signaturePresetId: 'bihar-deled-signature' },
  { id: 'pan', name: 'PAN card (Protean)', photoPresetId: 'pan-nsdl-photo', signaturePresetId: 'pan-signature' },
  { id: 'passport', name: 'Indian passport', photoPresetId: 'passport-india-photo' },
];

export function presetById(id: string | undefined): GovernmentDocumentPreset | undefined {
  return id ? GOVERNMENT_DOCUMENT_PRESETS.find((p) => p.id === id) : undefined;
}

export interface OutputRequirement {
  widthPx: number;
  heightPx: number;
  minKb?: number;
  maxKb?: number;
  format: 'jpeg' | 'png';
}

export function requirementFromPreset(p: Pick<GovernmentDocumentPreset, 'width' | 'height' | 'unit' | 'dpi' | 'minSizeKb' | 'maxSizeKb' | 'format'>): OutputRequirement {
  return {
    widthPx: convertToPixels(p.width, p.unit, p.dpi),
    heightPx: convertToPixels(p.height, p.unit, p.dpi),
    minKb: p.minSizeKb,
    maxKb: p.maxSizeKb,
    format: p.format,
  };
}

export type DetectedFormat = 'jpeg' | 'png' | 'webp' | 'unknown';

/** File type from its first bytes (what a portal's validator looks at), not from the name. */
export function detectImageFormat(head: Uint8Array): DetectedFormat {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'png';
  if (head.length >= 12 && String.fromCharCode(...head.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...head.subarray(8, 12)) === 'WEBP') return 'webp';
  return 'unknown';
}

export interface OutputCheck {
  id: 'dimensions' | 'format' | 'size';
  ok: boolean;
  expected: string;
  actual: string;
}

/** Allowed pixel rounding difference (the server and the checker both round cm → px). */
const PX_TOLERANCE = 1;

export function checkOutput(
  req: OutputRequirement,
  file: { head: Uint8Array; sizeBytes: number; width: number; height: number },
): { ok: boolean; checks: OutputCheck[] } {
  const kb = file.sizeBytes / 1024;
  const fmt = detectImageFormat(file.head);
  const dimsOk = Math.abs(file.width - req.widthPx) <= PX_TOLERANCE && Math.abs(file.height - req.heightPx) <= PX_TOLERANCE;
  const sizeOk = (req.minKb === undefined || kb >= req.minKb) && (req.maxKb === undefined || kb <= req.maxKb);
  const range = req.minKb !== undefined && req.maxKb !== undefined ? `${req.minKb}–${req.maxKb} KB` : req.maxKb !== undefined ? `up to ${req.maxKb} KB` : req.minKb !== undefined ? `at least ${req.minKb} KB` : 'any size';
  const checks: OutputCheck[] = [
    { id: 'dimensions', ok: dimsOk, expected: `${req.widthPx} × ${req.heightPx} px`, actual: `${file.width} × ${file.height} px` },
    { id: 'format', ok: fmt === req.format, expected: req.format.toUpperCase(), actual: fmt.toUpperCase() },
    { id: 'size', ok: sizeOk, expected: range, actual: `${kb.toFixed(1)} KB` },
  ];
  return { ok: checks.every((c) => c.ok), checks };
}
