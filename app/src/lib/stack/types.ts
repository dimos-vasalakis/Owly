/**
 * Shared contracts, caps, and pure validators for Owly "Stack reader".
 *
 * Browser-safe and Node-safe (zero DOM or Node imports, zero `any`).
 */
import type { ExtractionResult } from '../types.ts';
import type { PhotoEvidence, PhotoLine } from '../photo.ts';

export const STACK_CLASSIFY_ENDPOINT = '/api/stack/classify' as const;

/** Hard intake caps enforced on both client and server. */
export const STACK_MAX_PDF_PAGES = 60;
export const STACK_MAX_IMAGES = 12;
export const STACK_MAX_ACTIONABLE = 5;
/** Largest PDF read in the browser (keeps phones from running out of memory). */
export const STACK_MAX_PDF_BYTES = 50 * 1024 * 1024;

/** Client batches pages into classify calls to stay well inside rate limits. */
export const STACK_CLASSIFY_BATCH_SIZE = 5;
/** Maximum pages accepted in a single POST /api/stack/classify request. */
export const STACK_MAX_BATCH_PAGES = 10;
/** Maximum characters per page sent to POST /api/stack/classify. */
export const STACK_MAX_PAGE_CHARS = 4_000;
/** Maximum raw JSON request body size for POST /api/stack/classify (well under Vercel's 4.5 MB limit). */
export const STACK_MAX_CLASSIFY_BODY_BYTES = 128 * 1024;
/** Minimum meaningful alphanumeric characters to use a PDF page's text layer instead of OCR. */
export const STACK_TEXT_LAYER_MIN_MEANINGFUL = 40;
/** Maximum characters passed into /api/extract for a grouped letter (matches live-server MAX_CHARS). */
export const STACK_MAX_EXTRACT_CHARS = 20_000;

export const STACK_PAGE_KINDS = [
  'payment_demand',
  'deadline_or_action',
  'informational',
  'irrelevant',
] as const;
export type StackPageKind = (typeof STACK_PAGE_KINDS)[number];

export const STACK_LANGUAGES = ['en', 'es', 'el', 'other'] as const;
export type StackLanguage = (typeof STACK_LANGUAGES)[number];

export interface StackClassifyPageInput {
  /** 1-based page number in the stack (1..STACK_MAX_PDF_PAGES). */
  index: number;
  text: string;
}

export interface StackClassifyRequest {
  pages: StackClassifyPageInput[];
}

export interface StackPageClassification {
  index: number;
  kind: StackPageKind;
  language: StackLanguage;
  /** Single-line plain-language reason why the page got this kind. */
  why: string;
  continues_previous: boolean;
  /** Deterministic server-side flag from detectInjection(text). */
  injection_detected?: boolean;
}

export interface StackClassifyMeta {
  routed_model: string | null;
  latency_ms: number;
  cost_usd: number | null;
}

export interface StackClassifyResponse {
  pages: StackPageClassification[];
  meta: StackClassifyMeta;
}

export type StackPageSource = 'pdf-text' | 'pdf-ocr' | 'image-ocr';

export interface StackReadPage {
  /** 1-based page number. */
  index: number;
  source: StackPageSource;
  /** Display label, e.g. "Page 17" or the photo filename. */
  label: string;
  text: string;
  width: number;
  height: number;
  lines: PhotoLine[];
  averageConfidence?: number;
  /** Rendered JPEG blob (for scanned PDF pages or uploaded images). */
  imageBlob?: Blob;
  /** Original uploaded File when this page came from a multi-image upload. */
  originalFile?: File;
  ocrMs: number;
  error?: string;
}

export interface StackLetterPageSpan {
  page: number;
  start: number;
  end: number;
}

export interface StackLetterGroup {
  id: string;
  /** Sorted 1-based page indices belonging to this letter. */
  pages: number[];
  startPage: number;
  endPage: number;
  kind: StackPageKind;
  language: StackLanguage;
  why: string;
  text: string;
  pageSpans: StackLetterPageSpan[];
  injectionDetected: boolean;
}

export type StackLetterStatus = 'pending' | 'extracting' | 'ready' | 'failed' | 'skipped_cap';

export interface StackLetterResult {
  group: StackLetterGroup;
  status: StackLetterStatus;
  extraction?: ExtractionResult;
  photo?: PhotoEvidence;
  /** True when classified as payment_demand and the extracted card contains an amount (and is not hostile). */
  canCheckReceipt: boolean;
  errorMessage?: string;
}

export type StackStage = 'reading' | 'classifying' | 'extracting' | 'done' | 'error' | 'cancelled';

export interface StackTelemetry {
  totalPages: number;
  pagesRead: number;
  pagesClassified: number;
  textPages: number;
  ocrPages: number;
  classifyCalls: number;
  actionableFound: number;
  actionableExtracted: number;
  paymentCount: number;
  irrelevantCount: number;
  wallTimeMs: number;
  readMs: number;
  classifyMs: number;
  extractMs: number;
  models: string[];
  costUsd: number | null;
}

export type StackInput =
  | { kind: 'pdf'; file: File }
  | { kind: 'images'; files: File[] };

export interface StackError {
  code:
    | 'too_many_pdf_pages'
    | 'too_many_images'
    | 'invalid_file'
    | 'rate_limited'
    | 'live_disabled'
    | 'classify_failed'
    | 'read_failed'
    | 'cancelled';
  message: string;
  recovery: string[];
  actual?: number;
  limit?: number;
}

export interface StackProgressSnapshot {
  stage: StackStage;
  sourceName: string;
  inputKind: StackInput['kind'];
  totalPages: number;
  pages: StackReadPage[];
  classifications: Record<number, StackPageClassification>;
  actionable: StackLetterResult[];
  informational: StackLetterGroup[];
  irrelevant: Array<{ index: number; label: string; why: string }>;
  telemetry: StackTelemetry;
  error: StackError | null;
}

export type StackClassifyRequestValidation =
  | { ok: true; request: StackClassifyRequest }
  | { ok: false; code: string; status: number };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Truncate a single page's text to the classifier budget while preserving
 * both the opening header and closing lines (where totals/deadlines often live).
 */
export function truncatePageForClassify(text: string, maxChars = STACK_MAX_PAGE_CHARS): string {
  if (text.length <= maxChars) return text;
  const headLen = Math.floor(maxChars * 0.72);
  const tailLen = Math.max(0, maxChars - headLen - 7);
  return `${text.slice(0, headLen)}\n[...]\n${text.slice(text.length - tailLen)}`;
}

/** Strict validation for POST /api/stack/classify request payloads. */
export function validateStackClassifyRequest(raw: unknown): StackClassifyRequestValidation {
  if (!isRecord(raw) || !Array.isArray(raw.pages)) {
    return { ok: false, code: 'pages_required', status: 400 };
  }
  if (raw.pages.length === 0) {
    return { ok: false, code: 'pages_empty', status: 400 };
  }
  if (raw.pages.length > STACK_MAX_BATCH_PAGES) {
    return { ok: false, code: 'too_many_pages_in_batch', status: 400 };
  }
  const seen = new Set<number>();
  const pages: StackClassifyPageInput[] = [];
  for (let i = 0; i < raw.pages.length; i++) {
    const item = raw.pages[i];
    if (!isRecord(item)) {
      return { ok: false, code: 'invalid_page_entry', status: 400 };
    }
    if (
      typeof item.index !== 'number' ||
      !Number.isInteger(item.index) ||
      item.index < 1 ||
      item.index > STACK_MAX_PDF_PAGES
    ) {
      return { ok: false, code: 'invalid_page_index', status: 400 };
    }
    if (seen.has(item.index)) {
      return { ok: false, code: 'duplicate_page_index', status: 400 };
    }
    seen.add(item.index);
    if (typeof item.text !== 'string') {
      return { ok: false, code: 'invalid_page_text', status: 400 };
    }
    if (item.text.length > STACK_MAX_PAGE_CHARS) {
      return { ok: false, code: 'page_text_too_long', status: 413 };
    }
    pages.push({ index: item.index, text: item.text });
  }
  return { ok: true, request: { pages } };
}
