export * from './engines.js';

export type ToolCategory =
  | 'image'
  | 'pdf'
  | 'convert'
  | 'government'
  | 'assistant'
  | 'document'
  | 'calculator'
  | 'student'
  | 'business'
  | 'developer';

export type ProcessingLocation = 'browser' | 'server' | 'hybrid';

export interface ToolDefinition {
  id: string;
  slug: string;
  route: string;
  name: string;
  shortDescription: string;
  category: ToolCategory;
  icon: string;
  processingLocation: ProcessingLocation;
  popular?: boolean;
  /** ISO date (YYYY-MM-DD) the tool was added; drives the "Recently added" list. */
  addedOn?: string;
  /**
   * Set when this URL is only a preset shortcut to another tool page with the same content (e.g. a fixed
   * target size). The page canonicalises to that route and is left out of sitemap.xml.
   */
  canonicalRoute?: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  acceptedMimeTypes: string[];
  supportsBatch: boolean;
}

export type MeasurementUnit = 'px' | 'percent' | 'cm' | 'mm' | 'in';

export type ImageOutputFormat = 'jpeg' | 'png' | 'webp' | 'avif' | 'tiff';

export type PdfPageSizeName = 'A3' | 'A4' | 'A5' | 'Letter' | 'Legal' | 'Custom';

export interface ImageDimensions {
  width: number;
  height: number;
  dpi?: number;
}

export interface FileOutputMetadata {
  fileName: string;
  mimeType: string;
  format: string;
  originalSizeBytes: number;
  outputSizeBytes: number;
  compressionRatioPercent: number;
  originalDimensions?: ImageDimensions;
  outputDimensions?: ImageDimensions;
  pageCount?: number;
  processingLocation: 'browser' | 'server';
  processingTimeMs: number;
  warnings?: string[];
}

export interface ImageResizeRequest {
  width?: number;
  height?: number;
  unit: MeasurementUnit;
  percentage?: number;
  dpi?: number;
  maintainAspectRatio: boolean;
  fit?: 'cover' | 'contain' | 'fill' | 'inside' | 'outside';
  format?: ImageOutputFormat;
  quality?: number;
}

export interface ImageCompressRequest {
  quality?: number;
  targetSizeBytes?: number;
  minSizeBytes?: number;
  maxSizeBytes?: number;
  width?: number;
  height?: number;
  unit?: MeasurementUnit;
  dpi?: number;
  format?: ImageOutputFormat;
  maintainAspectRatio?: boolean;
  allowDimensionReduction?: boolean;
  stripMetadata?: boolean;
}

export interface ImageCompressDiagnostics {
  targetAchieved: boolean;
  requestedMaxBytes?: number;
  requestedMinBytes?: number;
  achievedBytes: number;
  chosenQuality: number;
  iterations: number;
  dimensionsReduced: boolean;
  explanation?: string;
}

export interface ImageCropRequest {
  left: number;
  top: number;
  width: number;
  height: number;
  format?: ImageOutputFormat;
  quality?: number;
}

export interface ImageRotateFlipRequest {
  angle?: number;
  flipHorizontal?: boolean;
  flipVertical?: boolean;
  background?: string;
  format?: ImageOutputFormat;
  quality?: number;
}

export interface ImageAdjustRequest {
  brightness?: number;
  contrast?: number;
  saturation?: number;
  sharpen?: number;
  stripMetadata?: boolean;
  dpi?: number;
  format?: ImageOutputFormat;
  quality?: number;
}

export interface ImageWatermarkRequest {
  text: string;
  opacity?: number;
  fontSize?: number;
  color?: string;
  position?: 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'tile';
  format?: ImageOutputFormat;
  quality?: number;
}

export interface PdfSplitRequest {
  mode: 'ranges' | 'every-n-pages' | 'single-pages';
  ranges?: string;
  everyN?: number;
}

export interface PdfRotateRequest {
  angle: 90 | 180 | 270;
  pages?: number[];
}

export interface PdfResizeRequest {
  pageSize: PdfPageSizeName;
  customWidthPt?: number;
  customHeightPt?: number;
  orientation?: 'portrait' | 'landscape';
}

export interface PdfOrganizeOperation {
  sourcePageIndex: number;
  rotation?: 0 | 90 | 180 | 270;
}

export interface PdfOrganizeRequest {
  pages: PdfOrganizeOperation[];
  addPageNumbers?: boolean;
  pageNumberPosition?: 'bottom-center' | 'bottom-right' | 'top-right';
  watermarkText?: string;
  watermarkOpacity?: number;
}

export interface GovernmentDocumentPreset {
  id: string;
  name: string;
  category: 'exam' | 'identity' | 'general';
  documentType: 'photo' | 'signature' | 'document';
  width: number;
  height: number;
  unit: 'px' | 'cm' | 'mm' | 'in';
  dpi: number;
  minSizeKb?: number;
  maxSizeKb?: number;
  format: 'jpeg' | 'png';
  backgroundColor?: string;
  notes: string;
  sourceName: string;
  sourceUrl: string;
  lastVerifiedDate: string;
  verificationNote: string;
  /**
   * 'verified': the size and format values were read in the official notice at sourceUrl on lastVerifiedDate
   * (verificationNote says if any part, such as pixel size, is not stated there).
   * 'reference': not confirmed in an official source; a starting point only.
   */
  verificationStatus: 'verified' | 'reference';
  /** Title of the notice or bulletin the values were read in. */
  notificationTitle?: string;
  /** Exam or notification year the values apply to. */
  examYear?: string;
  /**
   * Photo capture rule in the notice. 'capture-only': the form takes a live webcam photo and no photo file is
   * uploaded. 'upload-and-capture': upload this file and also capture a live photo in the form.
   */
  liveCapture?: 'capture-only' | 'upload-and-capture';
  /** Background requirement as the notice words it, e.g. "white" or "light-coloured, preferably white". */
  backgroundRequirement?: string;
}

export interface SmartAssistantExtractedSettings {
  operation:
    | 'resize'
    | 'compress'
    | 'convert'
    | 'passport-photo'
    | 'signature-resize'
    | 'crop'
    | 'rotate'
    | 'unknown';
  width?: number;
  height?: number;
  unit?: MeasurementUnit;
  dpi?: number;
  targetMaxSizeKb?: number;
  targetMinSizeKb?: number;
  format?: ImageOutputFormat;
  angle?: number;
  stripMetadata?: boolean;
  confidence: number;
  summary: string;
  unrecognizedParts: string[];
}

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details?: string[];
  timestamp: string;
  path: string;
  requestId?: string;
}

export interface HealthStatusResponse {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  uptimeSeconds: number;
  timestamp: string;
  engines: {
    sharp: string;
    pdfLib: string;
  };
}
