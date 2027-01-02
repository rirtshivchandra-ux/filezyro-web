import { EXAM_LANDING_META } from '@filesetu/processing-core';
import type { SeoContentPage } from './seo-content.component';

/**
 * Hand-written guides for the most-used tools. Every statement matches what the tool does today
 * (which options run in the browser, which use the server). Entries here take precedence over the
 * shorter generic guides, and the `EXTRAS` below add benefits/limitations to existing utility guides.
 */
const SERVER_NOTE =
  'Exact-size compression uses FileZyro’s server: the image is sent over HTTPS, processed in memory and not saved.';

const compressImageTo = (kb: number, others: number[]): SeoContentPage => ({
  heading: `Compress an image to ${kb} KB`,
  intro: `Reduce a JPG, PNG or WebP photo to under ${kb} KB for an application form, email or website that sets that limit. FileZyro lowers the quality step by step until the file fits, and shows you the real size it reached instead of promising one.`,
  steps: [
    'Choose your image, or drop it on the page.',
    `The maximum size is already set to ${kb} KB. Change it, or set a minimum, if your form asks for a range.`,
    'Press the compress button and wait a few seconds.',
    'Check the result: original size, new size and how much smaller it is. Download it when it looks right.',
  ],
  formatsHeading: 'Formats and limits',
  formats: 'Accepts JPEG, PNG and WebP (AVIF and TIFF on the main compressor). Output can be JPEG, PNG, WebP or AVIF. Very large originals may be refused by the server’s size limit, and the message says so.',
  useCases: `Passport-style photos, scanned signatures, ID proofs and certificates for portals with a ${kb} KB cap; attachments that bounce because they are too big.`,
  privacy: SERVER_NOTE + ' Avoid uploading images you are not comfortable sending.',
  benefits: [
    'Shows original size, final size and the percentage saved.',
    'Tries to keep dimensions and stops at the gentlest quality that fits.',
    'No sign-up, and nothing is stored after the response.',
  ],
  limitations: [
    `A very detailed or very large image may not reach ${kb} KB without visible quality loss. The tool reports the size it reached.`,
    'PNG screenshots with lots of colour compress less than photos; converting to JPEG usually helps.',
    'It does not change your image’s contents, only its encoding and, if you allow it, its dimensions.',
  ],
  faqs: [
    { question: `Will the image still look good at ${kb} KB?`, answer: `For an ordinary photo, usually yes. Text and faces stay readable until the limit gets very tight. If the result looks too soft, try a larger limit or crop the image first so fewer pixels have to be stored.` },
    { question: 'Does it change the dimensions?', answer: 'Quality is lowered first. Dimensions only shrink if you allow it or if quality alone cannot reach the limit. The result panel shows the final dimensions.' },
    { question: 'Is my image uploaded?', answer: SERVER_NOTE },
    { question: 'Can I compress a PDF instead?', answer: 'Yes. Use Compress PDF, which runs entirely in your browser.' },
  ],
  related: [
    ...others.map((k) => ({ label: `Compress an image to ${k} KB`, path: `/compress-image-to-${k}kb` })),
    { label: 'Compress a PDF', path: '/compress-pdf' },
    { label: 'Resize an image in centimetres', path: '/resize-image-in-cm' },
  ].slice(0, 5),
});

const compressPdfTo = (kb: number | null): SeoContentPage => ({
  heading: kb ? `Compress a PDF to ${kb} KB` : 'Compress a PDF to a size you choose',
  intro: kb
    ? `Bring a PDF under ${kb} KB for an upload form. FileZyro first tries to shrink the file without changing how it looks. If that is not enough, it re-saves each page as a compressed image, picking the gentlest setting that fits.`
    : 'Set the size a form or email asks for, such as 200 KB or 500 KB, and FileZyro shrinks the PDF to fit. It first tries a lossless rewrite, and only if needed re-saves pages as compressed images.',
  steps: [
    'Choose your PDF.',
    kb ? `The target is set to ${kb} KB. Change it if your form asks for something different.` : 'Pick a target size, or type your own in KB.',
    'Leave “Allow converting pages to images” on if the PDF is mostly scans or photos. Turn it off if you must keep text selectable.',
    'Press Compress PDF, then check the before and after size and download the result.',
  ],
  formatsHeading: 'How the size is reached',
  formats: 'Step 1: if the file is already under the target it is returned unchanged. Step 2: a lossless rewrite, which keeps text selectable. Step 3, only if allowed: each page becomes a JPEG at the highest quality that still fits. Works up to 200 pages, and not on password-protected files.',
  useCases: 'Application and exam forms with a KB limit, scanned certificates, emailing a document that is over the attachment limit.',
  privacy: 'Everything happens in your browser. The PDF is not uploaded, and nothing is sent to FileZyro’s server.',
  benefits: [
    'Runs on your device, so it also works for documents you would rather not upload.',
    'Uses the gentlest setting that reaches your target rather than a fixed heavy setting.',
    'Tells you exactly what it did and whether the target was met.',
  ],
  limitations: [
    'Converting pages to images means text can no longer be selected, copied or searched. The page looks the same.',
    'A PDF with many photo-heavy pages may not reach a very small target; the tool reports the smallest size it could make.',
    'Password-protected PDFs must be unlocked first, and very long documents (over 200 pages) should be split.',
  ],
  faqs: [
    { question: 'Will the PDF look different?', answer: 'Pages rebuilt as images look the same at normal zoom but can be slightly softer when you zoom in. If the file already fits after the lossless step, nothing about it changes.' },
    { question: 'Why can’t I select text after compressing?', answer: 'To reach a small size, each page is saved as an image, and images have no text layer. Turn off “Allow converting pages to images” to keep the text, at the cost of a larger file.' },
    { question: 'Is my PDF uploaded anywhere?', answer: 'No. Compression runs in your browser using your device’s memory, and the file never leaves it.' },
    { question: 'What if it says the target was not reached?', answer: 'Try a larger target, split the document into parts, or remove pages you do not need with Split & Organize PDF.' },
  ],
  related: [
    { label: 'Merge PDF files', path: '/merge-pdf' },
    { label: 'Split and organize PDF pages', path: '/split-pdf' },
    ...(kb === 200 ? [{ label: 'Compress a PDF to 500 KB', path: '/compress-pdf-to-500kb' }] : [{ label: 'Compress a PDF to 200 KB', path: '/compress-pdf-to-200kb' }]),
    ...(kb === null ? [{ label: 'Compress a PDF to 500 KB', path: '/compress-pdf-to-500kb' }] : []),
    { label: 'Compress an image to 200 KB', path: '/compress-image-to-200kb' },
  ],
});

/**
 * Room per page for a target: the arithmetic the size pages explain. The render ladder (144 DPI down to
 * about 32 DPI) is PDF_COMPRESSION_RUNGS in processing-core/pdf-compress.ts.
 */
const perPage = (kb: number, pages: number): string => `${Math.round(kb / pages)} KB`;
const PDF_PRIVACY = 'Everything happens in your browser. The PDF is not uploaded, and nothing is sent to FileZyro’s server.';

// The two fixed-size pages share the tool but not the advice: 200 KB usually forces scanned pages to be
// re-rendered, 500 KB often does not. Each page explains its own budget with worked numbers.
const COMPRESS_PDF_200: SeoContentPage = {
  heading: 'Compress a PDF to 200 KB',
  intro:
    '200 KB is a tight limit for a PDF. Text exported from a word processor is stored as characters and often fits easily, but every scanned or photographed page is a picture, and one page captured at full phone-camera resolution is usually far bigger than 200 KB on its own. FileZyro first tries a lossless rewrite; for scans it will usually have to re-save each page as a compressed image to get this small, and it tells you which of the two it did.',
  steps: [
    'Choose your PDF. The target is already 200 KB.',
    'Keep “Allow converting pages to images” on for scans and photos; without it, a scanned PDF will rarely reach 200 KB.',
    'Press Compress PDF and read the result line: it says whether the file was rewritten losslessly or converted, and the final size.',
    'Open the downloaded file and zoom in on the smallest print before you upload it.',
  ],
  formatsHeading: 'How much room each page gets at 200 KB',
  formats: `The 200 KB is shared by all pages: about ${perPage(200, 1)} for one page, ${perPage(200, 5)} each for 5 pages, ${perPage(200, 10)} each for 10 and ${perPage(200, 20)} each for 20. When pages must be converted, FileZyro tries render resolutions from 144 DPI down to about 32 DPI and keeps the highest one whose whole file fits. Example: a 4-page scanned certificate set has about ${perPage(200, 4)} per page, so it can stay sharper than a 15-page scan, which has about ${perPage(200, 15)} per page.`,
  useCases: 'Document uploads on application and admission forms that cap each PDF at 200 KB, such as scanned certificates, mark sheets or ID proofs.',
  privacy: PDF_PRIVACY,
  benefits: [
    'Chooses the highest resolution that still fits 200 KB instead of a fixed heavy setting.',
    'Leaves a file untouched if it is already under 200 KB.',
    'Runs on your device, which suits ID and certificate scans.',
  ],
  limitations: [
    `At roughly ${perPage(200, 20)} per page or less (about 20 scanned pages), small print is likely to become hard to read. Split long documents or ask whether the form accepts several files.`,
    'Converted pages lose their text layer, so the text cannot be selected or searched.',
    'Password-protected PDFs must be unlocked first; the limit is 200 pages.',
  ],
  faqs: [
    { question: 'How many pages fit in 200 KB?', answer: `It depends on what the pages are. A text PDF from Word or Google Docs can fit many pages without any conversion. For scans, each page needs its own share: about ${perPage(200, 5)} per page across 5 pages, ${perPage(200, 10)} across 10. The result panel shows the size reached, so you can check before uploading.` },
    { question: 'Why did my scanned PDF become unselectable?', answer: 'To reach 200 KB, each scanned page was re-saved as a JPEG image. Scans had no real text to select to begin with, unless they were OCR-processed; if you need the text layer, try the 500 KB page or turn off conversion and accept a larger file.' },
    { question: 'The result is blurry. What can I do?', answer: 'Remove pages the form does not need (Split & Organize PDF), crop or rescan at a lower resolution with more contrast, or check whether the form allows 500 KB. Fewer pages means more room for each one.' },
    { question: 'Is my PDF uploaded?', answer: 'No. Compression runs in your browser, and the file never leaves your device.' },
  ],
  related: [
    { label: 'Compress a PDF to 500 KB', path: '/compress-pdf-to-500kb' },
    { label: 'Compress a PDF to any size', path: '/compress-pdf' },
    { label: 'Split and organize PDF pages', path: '/split-pdf' },
    { label: 'Compress an image to 200 KB', path: '/compress-image-to-200kb' },
  ],
};

const COMPRESS_PDF_500: SeoContentPage = {
  heading: 'Compress a PDF to 500 KB',
  intro:
    '500 KB gives a PDF two and a half times the room of a 200 KB limit. A document exported from a word processor is often already under it or gets there with the lossless rewrite alone, which keeps the text selectable and the pages unchanged. Scans of a few pages usually fit after conversion at a fairly high resolution. FileZyro tries the lossless route first and only converts pages if it has to.',
  steps: [
    'Choose your PDF; the target is set to 500 KB.',
    'If the PDF is a typed document and you need the text to stay selectable, turn off “Allow converting pages to images” and see whether the lossless rewrite reaches 500 KB.',
    'For scans, leave conversion on and press Compress PDF.',
    'Compare the before and after size, then download.',
  ],
  formatsHeading: 'How much room each page gets at 500 KB',
  formats: `Across the whole file: about ${perPage(500, 1)} for one page, ${perPage(500, 5)} each for 5 pages, ${perPage(500, 10)} each for 10 and ${perPage(500, 20)} each for 20. That is enough for most scanned pages to stay at one of the higher render resolutions FileZyro tries (it starts at 144 DPI and steps down to about 32 DPI only as needed). Example: a 10-page scanned report has about ${perPage(500, 10)} per page here, against ${perPage(200, 10)} at a 200 KB limit.`,
  useCases: 'Portals and email systems with a half-megabyte limit per attachment, multi-page scanned forms, and typed reports that must keep selectable text.',
  privacy: PDF_PRIVACY,
  benefits: [
    'Often reaches 500 KB without converting pages, so text stays searchable.',
    'When conversion is needed, the larger budget keeps pages sharper than at 200 KB.',
    'Shows exactly which method was used and the final size.',
  ],
  limitations: [
    `Long photo-heavy documents still thin out: 40 scanned pages leave about ${perPage(500, 40)} each.`,
    'If pages are converted, the text can no longer be selected or searched.',
    'Password-protected PDFs must be unlocked first; the limit is 200 pages.',
  ],
  faqs: [
    { question: 'Will my typed PDF keep selectable text at 500 KB?', answer: 'Often, yes. Turn off “Allow converting pages to images” and compress: if the lossless rewrite reaches 500 KB, the text and layout are untouched. If it does not, the result says so and you can decide whether to allow conversion.' },
    { question: 'What is the difference from the 200 KB page?', answer: `Only the budget. At 500 KB each page of a 10-page scan gets about ${perPage(500, 10)} instead of ${perPage(200, 10)}, so pages are re-rendered at a higher resolution, or not at all.` },
    { question: 'My PDF is 520 KB. Will it change much?', answer: 'Usually very little. The lossless rewrite alone may remove the extra few kilobytes; if conversion is needed, the gentlest setting that fits is used, and the result says which happened.' },
    { question: 'Is my PDF uploaded?', answer: 'No. It is processed in your browser and never sent to a server.' },
  ],
  related: [
    { label: 'Compress a PDF to 200 KB', path: '/compress-pdf-to-200kb' },
    { label: 'Compress a PDF to any size', path: '/compress-pdf' },
    { label: 'Merge PDF files', path: '/merge-pdf' },
    { label: 'Split and organize PDF pages', path: '/split-pdf' },
  ],
};

export const PRIORITY_GUIDES: Record<string, SeoContentPage> = {
  '/compress-image-to-200kb': compressImageTo(200, [100, 50, 20]),
  '/compress-pdf': compressPdfTo(null),
  '/compress-pdf-to-200kb': COMPRESS_PDF_200,
  '/compress-pdf-to-500kb': COMPRESS_PDF_500,

  '/image-compressor': {
    heading: 'Compress images to an exact size in KB or MB',
    intro:
      'Use quality mode to shrink an image quickly in your browser, or target-size mode to make it land under a limit such as 50 KB or 2 MB. Set a maximum, and a minimum if a portal wants a range, and the tool reports the size it actually reached.',
    steps: [
      'Add one or more images.',
      'Choose a preset (10 KB to 2 MB) or type a maximum and optional minimum size.',
      'Pick an output format. JPEG is smallest for photos; PNG keeps transparency.',
      'Compress, compare the sizes and download one file or all of them as a ZIP.',
    ],
    formatsHeading: 'Formats and modes',
    formats: 'Input: JPEG, PNG, WebP, AVIF and TIFF. Output: JPEG, PNG, WebP or AVIF. Quality mode runs in your browser. Exact target-size mode runs on FileZyro’s server.',
    useCases: 'Forms and portals with a size cap, websites that load faster with lighter images, email attachments, and shrinking a batch of photos at once.',
    privacy: 'Quality mode never uploads your image. Target-size mode sends it to FileZyro’s server over HTTPS, processes it in memory and does not save it. The page shows which mode is active.',
    benefits: ['Batch processing with a ZIP download.', 'Original and new size side by side, with the percentage saved.', 'Before and after comparison slider.'],
    limitations: ['Hitting a very small target on a detailed image costs visible quality.', 'Target-size mode needs a connection to the server and is subject to its file-size and rate limits.'],
    faqs: [
      { question: 'What is the difference between quality mode and target-size mode?', answer: 'Quality mode applies a quality level you choose, fully in your browser. Target-size mode keeps adjusting until the file fits your limit, which needs the server.' },
      { question: 'Can I keep the same dimensions?', answer: 'Yes. Quality is reduced first; dimensions are only reduced if you allow it or the limit cannot be met otherwise.' },
      { question: 'Which format gives the smallest file?', answer: 'For photos, JPEG or WebP. AVIF is smaller still but not every form portal accepts it, so use JPEG when a portal asks for JPG.' },
    ],
    related: [
      { label: 'Compress an image to 50 KB', path: '/compress-image-to-50kb' },
      { label: 'Compress a PDF', path: '/compress-pdf' },
      { label: 'Resize an image', path: '/image-resizer' },
      { label: 'Convert image format', path: '/convert-image' },
    ],
  },

  '/image-resizer': {
    heading: 'Resize an image by pixels, percentage, cm, mm or inches',
    intro:
      'Set the exact width and height you need and choose the unit. For print and form sizes, pick centimetres, millimetres or inches with a DPI value, and the pixel size is worked out for you.',
    steps: [
      'Add your image or images.',
      'Choose a unit (pixels, percent, cm, mm or inches) and enter the width and height. Leave “Maintain aspect ratio” ticked to keep proportions when sizing in pixels.',
      'Set DPI if you are using physical units, for example 300 for print or passport photos, and choose an output format.',
      'Resize and download. Batches can be downloaded as a ZIP.',
    ],
    formatsHeading: 'Units, DPI and formats',
    formats: 'Units: px, %, cm, mm, in. DPI presets from 96 (screen) to 600 (high-resolution scan). Input: JPEG, PNG, WebP, AVIF, TIFF. Output: keep original, JPEG, PNG, WebP, AVIF or TIFF.',
    useCases: 'Passport and ID photos in centimetres, social-media and website image sizes in pixels, shrinking many photos by the same percentage.',
    privacy: 'Resizing by pixels or percent runs in your browser. Physical sizes with DPI embedding, and AVIF or TIFF output, use FileZyro’s server: the image is sent over HTTPS, processed in memory and not saved. The tool shows which mode it is in.',
    benefits: ['Works in the unit your form uses, not just pixels.', 'Batch resize with one set of settings.', 'Embeds DPI so print sizes come out right.'],
    limitations: ['Enlarging a small image makes it soft; resizing cannot add detail.', 'Changing proportions stretches the picture unless you crop first.', 'Server-only options need the API to be reachable.'],
    faqs: [
      { question: 'How do I resize to 3.5 cm × 4.5 cm?', answer: 'Choose cm, enter 3.5 and 4.5, and set 300 DPI. That produces about 413 × 531 pixels. Some forms also set a file-size limit, so follow with the compressor if needed.' },
      { question: 'What does DPI change?', answer: 'DPI does not change how sharp a picture looks on screen. It sets the physical size when printed and lets centimetre sizes convert to pixels correctly.' },
      { question: 'Is my image uploaded?', answer: 'Not for pixel or percentage resizing. Physical units with DPI embedding, AVIF and TIFF use the server.' },
    ],
    related: [
      { label: 'Resize an image in centimetres', path: '/resize-image-in-cm' },
      { label: 'Compress an image to 50 KB', path: '/compress-image-to-50kb' },
      { label: 'Passport photo maker', path: '/passport-photo-maker' },
      { label: 'Crop and rotate', path: '/crop-image' },
    ],
  },

  '/merge-pdf': {
    heading: 'Merge PDF files into one document',
    intro:
      'Add two or more PDFs, drag them into the order you want and combine them into a single file. The default mode works entirely in your browser; an optional server mode exists for very large files.',
    steps: ['Add at least two PDF files.', 'Drag the files into the order you want, or remove ones you do not need.', 'Press Merge PDFs and check the page count.', 'Download the combined PDF.'],
    formatsHeading: 'What it accepts',
    formats: 'PDF files in, one PDF out. Page order follows the file order you set. Password-protected PDFs must be unlocked first.',
    useCases: 'Combining a scanned application with its attachments, joining chapters or invoices, sending one file instead of several.',
    privacy: 'In the default browser mode the files never leave your device. If you switch the engine to “Server API (Large Files)”, they are sent to FileZyro’s server over HTTPS, processed in memory and not saved.',
    benefits: ['Private by default: no upload in browser mode.', 'Visible order and page count before you download.', 'No watermark and no sign-up.'],
    limitations: ['Very large files can exhaust a phone’s memory in browser mode; use the server option or split them.', 'Bookmarks and form fields from the originals may not carry over.'],
    faqs: [
      { question: 'Can I change the order after adding files?', answer: 'Yes. Drag the files into the order you want before merging.' },
      { question: 'Is there a file limit?', answer: 'Browser mode is limited by your device’s memory. The server option has size and request limits, and tells you if a file is refused.' },
      { question: 'Will the merged PDF be smaller?', answer: 'Not necessarily; it is about the sum of the parts. Run it through Compress PDF if you need a specific size.' },
    ],
    related: [
      { label: 'Compress a PDF', path: '/compress-pdf' },
      { label: 'Split and organize PDF pages', path: '/split-pdf' },
      { label: 'Convert JPG images to PDF', path: '/jpg-to-pdf' },
      { label: 'Add page numbers to a PDF', path: '/add-page-numbers-to-pdf' },
    ],
  },

  '/exam-form-ready-pack': {
    heading: 'Exam form photo and signature, ready to upload',
    intro:
      'Pick your exam, add a photo and a signature, and FileZyro produces both files at the size the form lists, then checks each one: pixel dimensions, that it really is a JPEG, and that the file size is inside the KB range. You see a pass or a clear reason for each check before you download.',
    steps: ['Choose your exam, or “Other exam” to type the sizes from your notification.', 'Add a front-facing photo and a photo or scan of your signature.', 'Optionally tick “Make the photo background white with AI”.', 'Press Make my files, read the checks, and download each file or both as a ZIP.'],
    formatsHeading: 'What it checks',
    formats: 'Dimensions in pixels (cm and mm presets are converted at the preset DPI), file type read from the file itself, and the minimum and maximum KB. Input: JPEG, PNG or WebP. Output: JPEG.',
    useCases: 'SSC, UPSC, IBPS, BPSC, JEE, NEET, railway, Bihar D.El.Ed, PAN and passport forms, or any form whose sizes you enter yourself.',
    privacy: 'Sizing uses FileZyro’s server: the photo and signature are sent over HTTPS, processed in memory and not saved. The optional white-background step runs in your browser with an AI model downloaded from FileZyro; that step uploads nothing.',
    benefits: ['Both files in one step, with a pass or fail per requirement.', 'Optional AI white background, done on your device.', 'Individual downloads or one ZIP.'],
    limitations: ['Sizes are reference values unless marked verified with a source; always confirm them in your notification.', 'SSC CGL 2026 and BPSC capture the photo live with a camera while you apply, so for those the pack makes only the signature. Other exams (RRB, for example) may also use live capture; check your notice.', 'It cannot judge content rules such as face visibility, spectacles or signature style.'],
    faqs: [
      { question: 'What does “Meets requirement” mean?', answer: 'The downloaded file was measured after processing: its pixel size, file type and KB size match the values shown for your exam. It does not mean the exam body has approved it.' },
      { question: 'My exam is not listed. Can I still use it?', answer: 'Yes. Choose “Other exam (enter sizes)” and type the width, height and KB limits from your notification for both files.' },
      { question: 'Is the AI background removal accurate?', answer: 'It works best with one person against a fairly plain background. Check the preview; hair and edges can be softened. Untick the option if the result is not good and use a photo taken against a white wall instead.' },
    ],
    related: [
      { label: 'AI background remover', path: '/remove-background' },
      { label: 'Passport and exam photo maker', path: '/passport-photo-maker' },
      { label: 'Signature resizer', path: '/signature-resizer' },
      { label: 'Compress an image to 20 KB', path: '/compress-image-to-20kb' },
      // One hub linking every exam-specific page, which otherwise had only one or two internal links each.
      ...EXAM_LANDING_META.map((m) => ({ label: m.h1, path: m.route })),
    ],
  },

  '/remove-background': {
    heading: 'Remove the background from a photo with AI, in your browser',
    intro:
      'Add a photo and FileZyro’s AI model (U²-Netp) finds the main subject and removes everything else. Keep a transparent background or replace it with white, blue or any colour, compare before and after with the slider, and download.',
    steps: ['Add one or more JPEG, PNG or WebP photos (up to 10).', 'Choose white, transparent, blue or a custom colour.', 'Press Remove background. The first run downloads the model; later runs are faster.', 'Drag the slider to compare, then download a file or all of them as a ZIP.'],
    formatsHeading: 'Output',
    formats: 'Transparent background: PNG. Coloured background: high-quality JPEG. Large photos are scaled to at most 2000 pixels on the longest side.',
    useCases: 'White backgrounds for ID, exam and job-application photos; product photos; profile pictures; cut-outs for documents and slides.',
    privacy: 'The AI runs in your browser with ONNX Runtime Web. The model (about 4.6 MB) and runtime (about 15 MB) are downloaded from FileZyro once and cached; your photos are never uploaded.',
    benefits: ['Free, with no upload and no account.', 'White, transparent, blue or any colour.', 'Model cached after the first use.'],
    limitations: ['Best with one clear subject; busy scenes, fine hair and glass may need a cleaner photo.', 'The model works at 320 × 320 internally, so edges are smooth rather than pixel-perfect.', 'Needs WebAssembly and about 2 GB of device memory; very old phones are told so instead of crashing.'],
    faqs: [
      { question: 'Is my photo uploaded?', answer: 'No. The model is downloaded to your browser and runs there; you can check in your browser’s network panel that no photo is sent.' },
      { question: 'Why is the first run slower?', answer: 'Your browser downloads the AI model and its runtime once (about 20 MB). They are kept in the browser cache, so later photos process in a second or two.' },
      { question: 'Can I use it for a passport or exam photo?', answer: 'Yes: choose white, then size the photo with the passport photo maker or the Exam Form Ready Pack. Check your form’s rules on background colour.' },
    ],
    related: [
      { label: 'Exam Form Ready Pack', path: '/exam-form-ready-pack' },
      { label: 'Passport and exam photo maker', path: '/passport-photo-maker' },
      { label: 'Compress an image', path: '/image-compressor' },
      { label: 'Crop and edit an image', path: '/crop-image' },
    ],
  },

  '/passport-photo-maker': {
    heading: 'Make a passport or exam photo to size',
    intro:
      'Choose a preset or enter your own size, and FileZyro crops, resizes and compresses your photo to match, or lays several copies on a printable A4 sheet. Presets are reference values from the issuing bodies’ published guidance, so check them against your own notice.',
    steps: ['Choose a clear, front-facing photo.', 'Pick a preset (passport, SSC, UPSC, NEET, JEE, IBPS, PAN and others) or choose custom and enter the size and KB limits.', 'Choose whether to fill the frame (crop the edges) or fit the whole photo on a white canvas.', 'Generate the photo, check the size, and download it, or tick the A4 sheet option for a printable page of copies.'],
    formatsHeading: 'Settings',
    formats: 'Width, height and unit (px, cm, mm, in), DPI, minimum and maximum KB, background colour and crop or fit. Accepts JPEG, PNG and WebP; outputs JPEG.',
    useCases: 'Exam and job applications, passport and visa uploads, PAN and voter ID forms, and printing a sheet of passport photos at home or a print shop.',
    privacy: 'This tool uses FileZyro’s server. Your photo is sent over HTTPS, processed in memory and not saved. Avoid uploading photos you are not comfortable sending.',
    benefits: ['Presets for common Indian exams and documents, all editable.', 'Reports the real output size and dimensions.', 'Printable A4 sheet with several copies.'],
    limitations: ['It resizes and crops; it does not retouch, change your face or change the background content.', 'Presets are reference values, and a portal can still reject a file. Some exams now require a live photo instead of an upload.', 'Needs the server to be reachable.'],
    faqs: [
      { question: 'Are the exam sizes official?', answer: 'They are reference values based on published guidance and are not official. Requirements change between notifications, so confirm yours before uploading.' },
      { question: 'Can it change the background to white?', answer: 'This tool pads or fills with the colour you set but does not cut a person out of a busy background. Use the AI background remover (or the Exam Form Ready Pack option) first, then size the photo here.' },
      { question: 'What if my exam is not listed?', answer: 'Choose Custom and enter the width, height, DPI and KB limits from your notification.' },
    ],
    related: [
      { label: 'Signature resizer', path: '/signature-resizer' },
      { label: 'SSC photo resizer', path: '/ssc-photo-resizer' },
      { label: 'UPSC photo resizer', path: '/upsc-photo-resizer' },
      { label: 'Compress an image to 50 KB', path: '/compress-image-to-50kb' },
    ],
  },

  '/signature-resizer': {
    heading: 'Resize a scanned signature to a form’s exact size',
    intro:
      'Scan or photograph your signature on white paper, choose a preset or enter the size your form asks for, and FileZyro resizes and compresses it to fit. A second tab places the front and back of an ID on one A4 PDF page.',
    steps: ['Add a clear image of your signature in dark ink on white paper.', 'Pick a preset (SSC, UPSC, JEE, IBPS, PAN and others) or choose custom and enter the size and KB limits.', 'Resize, check the output size and dimensions, and download.', 'For an ID, open the Front & Back tab, add both sides and download the A4 PDF.'],
    formatsHeading: 'Settings',
    formats: 'Width, height and unit, DPI, minimum and maximum KB. Accepts JPEG, PNG and WebP; outputs JPEG. The ID tool accepts images and produces a single A4 PDF.',
    useCases: 'Exam and job forms that need a signature upload with a size limit, and portals that want both sides of an ID in one file.',
    privacy: 'This tool uses FileZyro’s server. Your image is sent over HTTPS, processed in memory and not saved. Avoid uploading documents you are not comfortable sending.',
    benefits: ['Keeps the strokes as drawn: only size and file size change.', 'Reference presets for common exams, all editable.', 'Front and back of an ID on one A4 page.'],
    limitations: ['A low-contrast or shadowed scan stays low-contrast; re-scan on plain white paper for the best result.', 'Presets are reference values, not official rules.', 'Needs the server to be reachable.'],
    faqs: [
      { question: 'Will it make my signature look different?', answer: 'It only scales and compresses it. Use dark ink on white paper so the strokes stay sharp at the small size.' },
      { question: 'What if my form wants a different size?', answer: 'Choose Custom and enter the numbers from your form. Presets are only a starting point.' },
      { question: 'Can I draw a signature instead?', answer: 'Yes. Signature Maker lets you draw or type one and download a transparent PNG.' },
    ],
    related: [
      { label: 'Passport & exam photo maker', path: '/passport-photo-maker' },
      { label: 'SSC signature resizer', path: '/ssc-signature-resizer' },
      { label: 'Signature maker', path: '/signature-maker' },
      { label: 'Compress an image to 20 KB', path: '/compress-image-to-20kb' },
    ],
  },
};

/** Benefits and limitations added onto the existing utility guides, so their other text stays as written. */
export const GUIDE_EXTRAS: Record<string, Pick<SeoContentPage, 'benefits' | 'limitations'>> = {
  '/age-calculator': {
    benefits: ['Exact years, months and days, plus totals in months, weeks, days and hours.', 'Calculate age on any date, such as a form’s cut-off date.', 'Dates in day/month/year order, the way Indian forms write them.'],
    limitations: ['It is a convenience calculation, not an official document or proof of age.', 'Exam age limits can count from a specific cut-off and may allow relaxations that this tool does not know about.'],
  },
  '/json-to-excel': {
    benefits: ['Nested objects flatten to readable columns, and you choose which to keep and their order.', 'Exports .xlsx or CSV, with protection against spreadsheet formula injection.', 'Private: conversion happens in your browser.'],
    limitations: ['Limited to 10 MB of JSON and 200,000 rows.', 'Numbers beyond 9,007,199,254,740,991 lose precision because JavaScript stores them as floating point.'],
  },
  '/excel-to-json': {
    benefits: ['Choose sheets, the header row and the output shape (objects, arrays or nested JSON).', 'Keeps leading zeros, text, numbers, booleans and dates.', 'Private: the file is read in your browser.'],
    limitations: ['Limited to 25 MB and 200,000 rows.', 'Formulas are not run; only their stored values are read.', 'Merged cells and formatting are not represented in JSON.'],
  },
};
