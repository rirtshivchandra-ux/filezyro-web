import { EXAM_LANDING_META, EXAM_LANDING_PAGES, describePreset } from '@filesetu/processing-core';
import type { ExamLandingMeta } from '@filesetu/processing-core';
import type { SeoContentPage } from '../../shared/components/seo-content.component';

const noun = (m: ExamLandingMeta): string => (m.tool === 'signature' ? 'signature' : m.id === 'bseb-document' ? 'photo or signature' : 'photo');

/** The same exam's other page (photo <-> signature), when there is one. */
const sibling = (m: ExamLandingMeta): ExamLandingMeta | undefined =>
  EXAM_LANDING_META.find((x) => x.exam === m.exam && x.id !== m.id);

/**
 * Builds the guide shown under an exam landing page. Everything numeric comes from the preset data, so the
 * text cannot disagree with the tool above it, and pages without a preset never state a size.
 */
export function buildLandingGuide(m: ExamLandingMeta): SeoContentPage {
  const n = noun(m);
  const p = m.preset;
  const other = sibling(m);

  const verified = p?.verificationStatus === 'verified';
  const live = m.liveCaptureSource;
  const intro = p
    ? verified
      ? `The ${m.exam} ${n} setting here is ${describePreset(p)} at ${p.dpi} DPI, as stated in ${p.sourceName}${p.examYear ? ` (${p.examYear})` : ''}. ${p.notes} FileZyro checked it on ${p.lastVerifiedDate}. ${p.verificationNote} Limits can change with each notification, so compare it with yours.`
      : `FileZyro’s reference size for the ${m.exam} ${n} is ${describePreset(p)} at ${p.dpi} DPI. ${p.notes} These values could not be confirmed in an official source, so treat them as a starting point; the exact limits can change between notifications.`
    : live
      ? `According to the ${live.sourceName} (${live.year}), ${live.text}. If your ${m.exam} form does ask for a photo file, copy the width, height and KB limits from that notice into the tool and it will resize and compress the image to match. FileZyro shows no fixed size because the notice gives none.`
      : `The size and file-size limits for a ${m.exam} ${n} depend on the recruitment or form you are filling in and can change from one notification to the next. FileZyro does not publish a fixed ${m.exam} size because it cannot stand behind one. Instead, copy the numbers from your own notification into the tool, and it will resize and compress the image to match.`;

  const steps = p
    ? [
        `Open your ${m.exam} notification or application page and check its ${n} rules.`,
        `Choose your image. The ${m.exam} reference size is filled in; change any value that differs from your notice.`,
        `Press the button to process. FileZyro reports the final dimensions and file size.`,
        `Download the result and confirm it meets your notice before uploading it to the portal.`,
      ]
    : [
        `Open your ${m.exam} notification and write down the width, height, file format and the minimum and maximum KB.`,
        `Choose your image and enter those numbers in the width, height, unit and KB fields.`,
        `Press the button to process. FileZyro reports the final dimensions and file size.`,
        `Download the result and check it against your notice before you upload it.`,
      ];

  const faqs = [
    {
      question: p ? `What size is a ${m.exam} ${n}?` : `What size does a ${m.exam} ${n} need to be?`,
      answer: p
        ? verified
          ? `${p.sourceName}${p.examYear ? ` (${p.examYear})` : ''} gives ${describePreset(p)}. Confirm it in the notice for your own application, because requirements are updated between exams.`
          : `FileZyro’s reference is ${describePreset(p)}. It is not confirmed in an official source, so check your current ${m.exam} notification, because requirements are updated between exams.`
        : `It depends on the notification for your specific ${m.exam} recruitment, so no fixed size is shown here. Enter the values from your notice and the tool produces a file that matches them.`,
    },
    m.liveCapture
      ? {
          question: `Can I upload a photo, or does ${m.exam} want a live capture?`,
          answer: live
            ? `For ${m.exam}, the ${live.sourceName} (${live.year}) says ${live.text}. Sit in good light in front of a plain, light wall before you start. Other ${m.exam} forms can differ, so read the instructions for yours.`
            : p?.liveCapture === 'capture-only'
              ? `${p.sourceName} says the photo is captured live in the application, so there is no photo file to upload for that exam. Other ${m.exam} forms may still ask for a file; read the instructions for yours.`
              : `Some recent ${m.exam} processes ask for a photo captured live through a webcam or phone camera instead of an uploaded file. If your notice says so, an uploaded file will not be accepted however it is sized. Read the instructions for your application.`,
        }
      : {
          question: 'What if the file is still too large or too small?',
          answer: 'Change the minimum and maximum KB or the dimensions and process it again. If a very detailed image cannot get under the limit, use a simpler source image or a lower resolution. The result always shows the real final size so you can check it.',
        },
    {
      question: `Is my ${n} uploaded to a server?`,
      answer: `Yes. This tool sends the image to FileZyro’s server over HTTPS, processes it in memory and returns the result. The server does not save it. If you would rather not upload a personal image, the Image Resizer and Image Compressor can resize and compress in your browser.`,
    },
    {
      question: `Will ${m.exam} definitely accept the file?`,
      answer: `No tool can promise that. FileZyro matches the size, dimensions and format you set, but ${m.body} decides what it accepts. Always check your notification and the portal’s own validation message.`,
    },
  ];

  return {
    heading: `Resizing your ${m.exam} ${n}`,
    intro,
    steps,
    formatsHeading: p ? (verified ? 'Settings from the notice' : 'Reference settings') : 'What you set',
    formats: p
      ? `${describePreset(p)} at ${p.dpi} DPI${p.backgroundColor ? `, background ${p.backgroundColor}` : ''}. You can change every value. Accepted inputs: JPEG, PNG and WebP.`
      : 'Width, height and unit (px, cm, mm or inches), DPI, and the minimum and maximum file size in KB. Accepted inputs: JPEG, PNG and WebP; output is JPEG.',
    useCases: `Preparing the ${n} for a ${m.exam} online form when the portal rejects your file for its size, dimensions or format.`,
    privacy: 'This tool uses FileZyro’s server. Your image is sent over HTTPS, processed in memory and not saved. Avoid uploading images you are not comfortable sending.',
    benefits: [
      'Shows the real output size and dimensions before you download.',
      p ? 'Starts from these values, so you only change what your notice says differently.' : 'No guessed numbers: the limits come from your own notification.',
      'Works on a phone or desktop without installing anything.',
    ],
    limitations: [
      'Acceptance is decided by the portal, not by FileZyro.',
      'Very detailed or very large sources may not reach a tight KB limit without losing quality.',
      ...(m.liveCapture ? [`Some ${m.exam} processes require a live photo, which no resizer can replace.`] : []),
    ],
    faqs,
    related: [
      ...(other ? [{ label: other.h1, path: other.route }] : []),
      { label: m.tool === 'signature' ? 'Photo and signature presets' : 'Passport & Exam Photo Maker', path: m.tool === 'signature' ? '/signature-resizer' : '/passport-photo-maker' },
      { label: 'Compress an image to 50 KB', path: '/compress-image-to-50kb' },
      { label: 'Resize an image in centimetres', path: '/resize-image-in-cm' },
    ],
  };
}

const BY_ROUTE = new Map(EXAM_LANDING_META.map((m) => [m.route, m]));

export function landingGuideForPath(path: string): SeoContentPage | null {
  const m = BY_ROUTE.get(path);
  return m ? buildLandingGuide(m) : null;
}

export { EXAM_LANDING_PAGES };
