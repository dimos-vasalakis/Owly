/**
 * Server side of browser OCR (hosted site): the visitor's browser reads the
 * photo with Tesseract and posts the image plus the text and line boxes it
 * found. This turns that payload into the same inputs the macOS Vision path
 * produces, so the reading, anchoring and checks downstream are unchanged.
 *
 * The browser's text is untrusted input like any upload: it goes through the
 * same text-quality gate, line sanitising and model checks as Vision output.
 */
import type { PhotoLine } from '../../app/src/lib/photo-geometry.ts';
import { inspectImageHeader } from './photo-ocr.ts';
import type { PhotoOcrFn } from './photo-ocr.ts';

export const BROWSER_OCR_MIME = 'application/vnd.owly.photo+json';
/** Below Vercel's 4.5 MB request body cap. */
export const MAX_BROWSER_OCR_BYTES = 4 * 1024 * 1024;
const MAX_TEXT = 20_000;
const MAX_LINES = 2_000;

export function isBrowserOcrRequest(contentType: string | string[] | undefined): boolean {
  const value = Array.isArray(contentType) ? contentType[0] : contentType;
  return (value ?? '').split(';')[0].trim().toLowerCase() === BROWSER_OCR_MIME;
}

export interface BrowserOcrIntake {
  buffer: Buffer;
  contentType: 'image/jpeg';
  ocr: PhotoOcrFn;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parse and validate the browser's payload. Returns null when it is malformed. */
export function parseBrowserOcrPayload(raw: string): BrowserOcrIntake | null {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(body) || body.mime_type !== 'image/jpeg' || typeof body.image_base64 !== 'string') return null;
  const ocr = body.ocr;
  if (!isObject(ocr) || typeof ocr.text !== 'string' || ocr.text.length > MAX_TEXT) return null;
  if (!Array.isArray(ocr.lines) || ocr.lines.length > MAX_LINES) return null;
  const buffer = Buffer.from(body.image_base64, 'base64');
  const header = inspectImageHeader(buffer);
  if (!header || header.mime !== 'image/jpeg') return null;
  // Line boxes are normalised to the image the browser sent.
  if (ocr.width !== header.width || ocr.height !== header.height) return null;
  const confidence = typeof ocr.average_confidence === 'number' && Number.isFinite(ocr.average_confidence)
    ? Math.min(1, Math.max(0, ocr.average_confidence))
    : undefined;
  const text = ocr.text;
  const lines = ocr.lines as PhotoLine[]; // sanitised against the text by finalizePhotoOcr
  const imageBase64 = buffer.toString('base64');
  return {
    buffer,
    contentType: 'image/jpeg',
    ocr: async () => ({
      ok: true,
      text,
      width: header.width,
      height: header.height,
      lines,
      imageBase64,
      mimeType: 'image/jpeg',
      ...(confidence !== undefined ? { averageConfidence: confidence } : {}),
    }),
  };
}
