import type { SitePageDefinition } from '@filesetu/processing-core';

/**
 * Copy for the informational pages. Statements about file handling mirror what the code actually
 * does (see the API's memory-only uploads and the tools' execution-mode switches); update both together.
 * No company name or address is invented here. The email and phone come from SITE_CONTACT, which the
 * site owner supplied for publication.
 */
export type PageBlock =
  | { kind: 'p'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'links'; items: { label: string; path: string }[] }
  | { kind: 'processing' }
  | { kind: 'contact' };

export interface PageSection {
  id: string;
  heading: string;
  blocks: PageBlock[];
}

export interface SitePageContent {
  id: SitePageDefinition['id'];
  h1: string;
  lead: string;
  sections: PageSection[];
}

export const SITE_PAGE_CONTENT: Record<SitePageDefinition['id'], SitePageContent> = {
  about: {
    id: 'about',
    h1: 'About FileZyro',
    lead:
      'FileZyro is a free set of online tools for everyday file work: resizing and compressing images, merging and splitting PDFs, preparing photos and signatures for application forms, converting spreadsheets and JSON, and a few calculators.',
    sections: [
      {
        id: 'what',
        heading: 'What you can do here',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Image tools: resize by pixels, centimetres, millimetres or inches, compress to a target size in KB, crop, rotate, convert formats and add a watermark.',
              'PDF tools: merge, split and reorder pages, turn images into a PDF, turn PDF pages into images and add page numbers.',
              'Form-ready documents: passport-style photos and signature images sized to an exam or application form.',
              'Data tools: Excel or CSV to JSON, JSON to Excel, a JSON formatter and a JSON table viewer.',
              'Calculators and utilities such as an age calculator, EMI and GST calculators, a QR code generator and a word counter.',
            ],
          },
          { kind: 'links', items: [{ label: 'Browse all tools', path: '/all-tools' }] },
        ],
      },
      {
        id: 'how',
        heading: 'Where your files are processed',
        blocks: [
          {
            kind: 'p',
            text:
              'Most tools run entirely in your browser, so the file never leaves your device. A smaller set of tools needs FileZyro’s server, for example exact-size image compression, passport photos and signature documents. Each tool page says which mode it is using, and the privacy policy lists every tool by mode.',
          },
          { kind: 'links', items: [{ label: 'Read the privacy policy', path: '/privacy-policy' }] },
        ],
      },
      {
        id: 'accounts',
        heading: 'No account needed',
        blocks: [
          {
            kind: 'p',
            text:
              'You do not need to sign up to use any tool. FileZyro does not ask for payment details and does not sell your files or data.',
          },
        ],
      },
      {
        id: 'exams',
        heading: 'A note on exam and government forms',
        blocks: [
          {
            kind: 'p',
            text:
              'Photo and signature sizes for exams change from one notification to the next. FileZyro’s presets are a starting point taken from the issuing bodies’ published guidance. They are not official, and a portal may still reject a file. Always check the size, format and dimensions in your current notification before you upload.',
          },
        ],
      },
      {
        id: 'help',
        heading: 'Questions and feedback',
        blocks: [{ kind: 'links', items: [{ label: 'Contact FileZyro', path: '/contact' }] }],
      },
    ],
  },

  contact: {
    id: 'contact',
    h1: 'Contact FileZyro',
    lead:
      'Found a bug, need a tool that is missing, or have a question about how your files are handled? Here is how to reach us and what to include so we can help quickly.',
    sections: [
      { id: 'reach', heading: 'How to reach us', blocks: [{ kind: 'contact' }] },
      {
        id: 'report',
        heading: 'What to include in a bug report',
        blocks: [
          {
            kind: 'ul',
            items: [
              'The tool and page address, for example /compress-image-to-50kb.',
              'What you expected to happen and what happened instead, including any error message word for word.',
              'Your browser and device, such as Chrome on Android or Safari on iPhone.',
              'The type and approximate size of the file. Please do not send files that contain personal or confidential information.',
            ],
          },
        ],
      },
      {
        id: 'privacy-requests',
        heading: 'Privacy questions',
        blocks: [
          {
            kind: 'p',
            text:
              'FileZyro has no user accounts, so there is no profile to export or delete. If you have a question about the information described in the privacy policy, contact us using the details above and mention “privacy” in your message.',
          },
          { kind: 'links', items: [{ label: 'Privacy policy', path: '/privacy-policy' }] },
        ],
      },
    ],
  },

  'privacy-policy': {
    id: 'privacy-policy',
    h1: 'Privacy Policy',
    lead:
      'This policy explains what FileZyro does and does not collect. It is written to match how the site actually works: which tools keep your files on your device, which send them to the server, and what is stored in your browser.',
    sections: [
      {
        id: 'summary',
        heading: 'Summary',
        blocks: [
          {
            kind: 'ul',
            items: [
              'There are no user accounts and FileZyro sets no cookies of its own. Google Analytics sets its own cookies only if you allow analytics.',
              'Browser-only tools never upload your file.',
              'AI background removal runs entirely in your browser. The photo is not uploaded; only the AI model file is downloaded from FileZyro.',
              'Server-assisted tools send the file you select to FileZyro’s server over HTTPS, process it in memory and return the result. The server does not write uploads to disk or keep them after the response.',
              'Analytics is off unless you choose to allow it.',
            ],
          },
        ],
      },
      {
        id: 'processing',
        heading: 'Which tools process files where',
        blocks: [
          {
            kind: 'p',
            text:
              'The list below is generated from the same tool catalogue the site runs on, so it stays accurate as tools are added. Tools marked “depends on options” run in your browser unless you pick an option that needs the server, and the tool page tells you before you process anything.',
          },
          { kind: 'processing' },
        ],
      },
      {
        id: 'ai',
        heading: 'AI background removal',
        blocks: [
          {
            kind: 'ul',
            items: [
              'The Remove Background tool and the optional white-background step in the Exam Form Ready Pack use an open-source segmentation model (U²-Netp) that runs in your browser with ONNX Runtime Web.',
              'Your photo stays on your device for this step. No AI service or third party receives it, and FileZyro does not use your photos to train any model.',
              'The model file (about 4.5 MB) and the runtime are downloaded from filezyro.com the first time you use the tool. The model is then kept in your browser’s Cache Storage so it does not download again. You can remove it by clearing this site’s data in your browser settings.',
              'The result is an automatic estimate and can be imperfect around hair or low-contrast edges. Check it before you use it.',
            ],
          },
        ],
      },
      {
        id: 'server',
        heading: 'What happens to files sent to the server',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Only the file or files you selected, plus the settings you chose (such as the target size), are sent.',
              'The file type is checked from the file’s actual contents, not just its name, and size, page and pixel limits are enforced.',
              'Processing happens in memory. The server does not save uploaded files to disk and nothing is kept after the response is sent. If processing fails, the request ends and the memory is released with it.',
              'The Exam Form Ready Pack sends the photo and signature you select to the server to resize and compress them. If you turn on the AI white background, that step happens in your browser first, and the server receives the already-processed photo.',
              'Request logs do not include file contents. Standard operational details such as time, address and status code may be logged, and the server keeps a short-lived in-memory counter per IP address to limit abuse.',
              'Requests are rate limited, and processing jobs run through a concurrency limit to keep the service available.',
            ],
          },
          {
            kind: 'p',
            text:
              'Nothing on the internet is risk free. If a document is highly sensitive, use a browser-only tool or process it on your own device.',
          },
        ],
      },
      {
        id: 'browser-storage',
        heading: 'Information stored in your browser',
        blocks: [
          {
            kind: 'p',
            text:
              'FileZyro stores a few settings in your browser’s local storage. They never leave your device unless you clear them yourself or the page says otherwise.',
          },
          {
            kind: 'ul',
            items: [
              'Your theme choice (light or dark), language choice and animation preferences.',
              'Your analytics choice (allow or decline).',
              'Drafts in the resume builder and invoice generator, so you do not lose your work, and your best score in the typing test.',
              'A cached copy of currency rates for the currency converter, kept for the current browser session.',
              'The AI background-removal model, in Cache Storage, once you have used that tool.',
            ],
          },
        ],
      },
      {
        id: 'analytics',
        heading: 'Analytics',
        blocks: [
          {
            kind: 'p',
            text:
              'Where analytics is enabled on the site, FileZyro uses Google Analytics 4 to count page views and understand which tools are useful. It only loads after you choose “Allow analytics” under Analytics preferences in the page footer; until you do, no analytics script is loaded. You can change your choice there at any time. Once allowed, Google Analytics sets its own first-party cookies (such as _ga) to tell visits apart. Google signals and ad personalisation are turned off, and FileZyro sends only page views (path and page title) and tool events such as “processing started”, “succeeded”, “failed” or “download started” with the tool’s name, never file names or file contents. Google’s handling of analytics data is described in Google’s own privacy policy.',
          },
        ],
      },
      {
        id: 'third-parties',
        heading: 'Third-party services',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Google Analytics 4, only if you allow it, as described above.',
              'The currency converter requests public exchange rates from the Frankfurter service. The request does not include anything you typed.',
              'Our hosting and network providers may keep standard access logs (address, time, page requested) as part of delivering the site.',
            ],
          },
        ],
      },
      {
        id: 'children',
        heading: 'Children',
        blocks: [
          {
            kind: 'p',
            text:
              'FileZyro is a general-purpose tool and is not directed at children. It does not knowingly collect personal information from anyone.',
          },
        ],
      },
      {
        id: 'changes',
        heading: 'Changes to this policy',
        blocks: [
          {
            kind: 'p',
            text:
              'If the way FileZyro handles data changes, this page is updated and the date at the top changes with it.',
          },
        ],
      },
      {
        id: 'questions',
        heading: 'Questions',
        blocks: [{ kind: 'links', items: [{ label: 'Contact FileZyro', path: '/contact' }] }],
      },
    ],
  },

  'terms-and-conditions': {
    id: 'terms-and-conditions',
    h1: 'Terms and Conditions',
    lead:
      'By using FileZyro you agree to these terms. They are short on purpose: use the tools lawfully, keep the files you process under your own responsibility, and check official requirements before you submit anything.',
    sections: [
      {
        id: 'service',
        heading: 'The service',
        blocks: [
          {
            kind: 'p',
            text:
              'FileZyro provides free online tools for working with images, PDFs, spreadsheets and data. Tools may change, be limited or be removed at any time, and some have size or usage limits.',
          },
        ],
      },
      {
        id: 'use',
        heading: 'Acceptable use',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Only process files you own or have permission to use.',
              'Do not use FileZyro to create forged, altered or misleading documents, including identity, exam or government documents.',
              'Do not upload unlawful content or malware, and do not try to disrupt, overload or probe the service.',
              'Do not use automated scripts to send large numbers of requests to the server tools.',
            ],
          },
        ],
      },
      {
        id: 'files',
        heading: 'Your files',
        blocks: [
          {
            kind: 'p',
            text:
              'You keep all rights to your files. FileZyro does not claim ownership of them and only uses a file to produce the result you asked for. You are responsible for the files you process and for keeping your own copies, because results are not stored for you and cannot be recovered later.',
          },
        ],
      },
      {
        id: 'exams',
        heading: 'Exam, government and form requirements',
        blocks: [
          {
            kind: 'p',
            text:
              'Presets for exam photos, signatures, passport photos and similar documents are a convenience based on published guidance that the issuing bodies can change without notice. FileZyro does not guarantee that a portal, board or authority will accept a file. Check the current official notification before you submit.',
          },
        ],
      },
      {
        id: 'warranty',
        heading: 'No warranty',
        blocks: [
          {
            kind: 'p',
            text:
              'The tools are provided “as is” and “as available”, without warranties of any kind. Output quality, including compression results, AI background removal and calculator figures, is not guaranteed. Calculators are for information only and are not financial, tax or legal advice.',
          },
        ],
      },
      {
        id: 'liability',
        heading: 'Limitation of liability',
        blocks: [
          {
            kind: 'p',
            text:
              'To the extent the law allows, FileZyro is not liable for any loss or damage arising from use of the site, including lost files, rejected applications or decisions made from calculator results.',
          },
        ],
      },
      {
        // PENDING OWNER CONFIRMATION AND LEGAL REVIEW: India is the proposed governing law.
        // No court is named on purpose: the owner must confirm the court jurisdiction
        // (city/state) and add it here before this is published.
        id: 'law',
        heading: 'Governing law',
        blocks: [
          {
            kind: 'p',
            text:
              'These terms are governed by the laws of India. If you have a concern, please contact FileZyro first so we can try to resolve it directly.',
          },
        ],
      },
      {
        id: 'changes',
        heading: 'Changes',
        blocks: [
          {
            kind: 'p',
            text:
              'These terms may be updated from time to time. Continuing to use FileZyro after a change means you accept the updated terms.',
          },
          {
            kind: 'links',
            items: [
              { label: 'Privacy policy', path: '/privacy-policy' },
              { label: 'Contact FileZyro', path: '/contact' },
            ],
          },
        ],
      },
    ],
  },
};
