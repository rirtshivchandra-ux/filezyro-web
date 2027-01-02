import type { GovernmentDocumentPreset } from '@filesetu/shared-types';
import { GOVERNMENT_DOCUMENT_PRESETS } from './presets.js';

/**
 * Exam and form landing pages ("SSC photo resizer", "UPSC signature resizer", ...). Each one is the existing
 * photo or signature tool opened with one preset selected: no component or backend logic is duplicated.
 *
 * `presetId: null` means FileZyro has no preset it can stand behind for that body, so the page opens the
 * same tool in custom mode and asks for the numbers from the user's own notification. Adding a number here
 * without an official source would be worse than leaving it out.
 */
export interface ExamLandingPage {
  id: string;
  route: string;
  tool: 'photo' | 'signature';
  /** Short name used in headings, e.g. "SSC". */
  exam: string;
  /** Full name of the body, used in body copy. */
  body: string;
  /** Preset to open with, or null for custom mode. */
  presetId: string | null;
  /** True when the current process commonly asks for a live (webcam) photo instead of an upload. */
  liveCapture?: boolean;
  /** When an official notice states the live-capture rule, what it says and where (shown on the page). */
  liveCaptureSource?: { text: string; sourceName: string; sourceUrl: string; year: string };
}

export const EXAM_LANDING_PAGES: ExamLandingPage[] = [
  { id: 'ssc-photo', route: '/ssc-photo-resizer', tool: 'photo', exam: 'SSC', body: 'Staff Selection Commission', presetId: 'ssc-photo', liveCapture: true },
  { id: 'ssc-signature', route: '/ssc-signature-resizer', tool: 'signature', exam: 'SSC', body: 'Staff Selection Commission', presetId: 'ssc-signature' },
  { id: 'upsc-photo', route: '/upsc-photo-resizer', tool: 'photo', exam: 'UPSC', body: 'Union Public Service Commission', presetId: 'upsc-photo' },
  { id: 'upsc-signature', route: '/upsc-signature-resizer', tool: 'signature', exam: 'UPSC', body: 'Union Public Service Commission', presetId: 'upsc-signature' },
  { id: 'bpsc-photo', route: '/bpsc-photo-resizer', tool: 'photo', exam: 'BPSC', body: 'Bihar Public Service Commission', presetId: null, liveCapture: true,
    liveCaptureSource: {
      text: 'the photo is captured live with a webcam while you apply, against a white or light-coloured background with enough light; no photo file is uploaded',
      sourceName: 'BPSC Integrated 72nd Combined (Preliminary) Competitive Examination advertisement, p. 10',
      sourceUrl: 'https://bpsc.bihar.gov.in/wp-content/uploads/BPSC_content/Notices/Advertisement-Integrated-72th-CCE-PT_BPSC-20260505-p1euvo.pdf',
      year: '2026',
    } },
  { id: 'bpsc-signature', route: '/bpsc-signature-resizer', tool: 'signature', exam: 'BPSC', body: 'Bihar Public Service Commission', presetId: 'bpsc-signature' },
  { id: 'bseb-document', route: '/bseb-document-resizer', tool: 'photo', exam: 'BSEB', body: 'Bihar School Examination Board', presetId: null },
  { id: 'railway-photo', route: '/railway-exam-photo-resizer', tool: 'photo', exam: 'Railway (RRB)', body: 'Railway Recruitment Boards', presetId: null, liveCapture: true },
  { id: 'railway-signature', route: '/railway-signature-resizer', tool: 'signature', exam: 'Railway (RRB)', body: 'Railway Recruitment Boards', presetId: 'rrb-signature' },
  { id: 'banking-photo', route: '/banking-exam-photo-resizer', tool: 'photo', exam: 'Banking (IBPS)', body: 'Institute of Banking Personnel Selection', presetId: 'ibps-photo' },
  { id: 'banking-signature', route: '/banking-exam-signature-resizer', tool: 'signature', exam: 'Banking (IBPS)', body: 'Institute of Banking Personnel Selection', presetId: 'ibps-signature' },
  { id: 'neet-photo', route: '/neet-photo-resizer', tool: 'photo', exam: 'NEET', body: 'National Testing Agency', presetId: 'neet-photo', liveCapture: true },
  { id: 'jee-photo', route: '/jee-photo-resizer', tool: 'photo', exam: 'JEE Main', body: 'National Testing Agency', presetId: 'jee-photo' },
  { id: 'jee-signature', route: '/jee-signature-resizer', tool: 'signature', exam: 'JEE Main', body: 'National Testing Agency', presetId: 'jee-signature' },
  { id: 'pan-photo', route: '/pan-card-photo-resizer', tool: 'photo', exam: 'PAN card', body: 'the PAN application portals', presetId: 'pan-nsdl-photo' },
  { id: 'pan-signature', route: '/pan-card-signature-resizer', tool: 'signature', exam: 'PAN card', body: 'the PAN application portals', presetId: 'pan-signature' },
  { id: 'passport-photo', route: '/passport-size-photo-maker', tool: 'photo', exam: 'Passport', body: 'the Passport Seva portal', presetId: 'passport-india-photo' },
];

export interface ExamLandingMeta extends ExamLandingPage {
  h1: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  preset: GovernmentDocumentPreset | null;
}

const kbText = (p: GovernmentDocumentPreset): string =>
  p.minSizeKb && p.maxSizeKb ? `${p.minSizeKb}–${p.maxSizeKb} KB` : p.maxSizeKb ? `up to ${p.maxSizeKb} KB` : p.minSizeKb ? `at least ${p.minSizeKb} KB` : 'any file size';

/** "3.5 × 4.5 cm, 20–50 KB JPEG": the one-line summary of a preset, used in titles, descriptions and the guide. */
export function describePreset(p: GovernmentDocumentPreset): string {
  return `${p.width} × ${p.height} ${p.unit}, ${kbText(p)} ${p.format === 'png' ? 'PNG' : 'JPEG'}`;
}

/** Title, description and keywords are derived from the preset data so they can never disagree with the tool. */
export function buildExamLandingMeta(page: ExamLandingPage): ExamLandingMeta {
  const preset = page.presetId ? (GOVERNMENT_DOCUMENT_PRESETS.find((p) => p.id === page.presetId) ?? null) : null;
  const noun = page.tool === 'signature' ? 'Signature' : page.exam === 'Passport' ? 'Photo' : page.exam === 'BSEB' ? 'Document' : 'Photo';
  const h1 = page.exam === 'Passport' ? 'Passport Size Photo Maker' : page.exam === 'BSEB' ? 'BSEB Photo & Signature Resizer' : `${page.exam} ${noun} Resizer`;
  const lower = noun.toLowerCase();

  let seoTitle: string;
  let seoDescription: string;
  if (preset) {
    seoTitle = `${page.exam} ${noun} Size: ${kbText(preset)} Resizer | FileZyro`;
    seoDescription = `Resize a ${lower} for ${page.exam}: ${describePreset(preset)}. Editable preset; confirm it against your current notification before uploading.`;
  } else {
    seoTitle = `${page.exam} ${noun} Resizer – Set Your Own Size and KB | FileZyro`;
    seoDescription = `Resize and compress a ${lower} for a ${page.exam} application. Enter the dimensions and KB limits from your notification; no fixed numbers are assumed.`;
  }
  const kw = [`${page.exam.toLowerCase()} ${lower} size`, `${page.exam.toLowerCase()} ${lower} resize`, `${page.exam.toLowerCase()} ${lower} kb`];
  return { ...page, h1, seoTitle, seoDescription, keywords: kw, preset };
}

export const EXAM_LANDING_META: ExamLandingMeta[] = EXAM_LANDING_PAGES.map(buildExamLandingMeta);
