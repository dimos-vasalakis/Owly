import type { PhotoLine } from './photo-geometry';

/**
 * Photo reading in the visitor's browser, for the hosted site (meetowly.com),
 * where the macOS Vision helper cannot run. Local runs keep using Vision.
 *
 * The photo is orientation-corrected and downscaled on the device, read with
 * Tesseract (English, Greek, Spanish; engine and language data self-hosted
 * under /tesseract/), and sent with its line boxes to the same server pipeline
 * the Vision path feeds. The photo never goes to a third party.
 */
/** On for hosted builds; local judge runs with Apple Vision take precedence. */
// typeof guards keep this importable from Node tests, where Vite's defines don't exist.
const BUILD_BROWSER_OCR = typeof __BROWSER_OCR__ !== 'undefined' && __BROWSER_OCR__;
const BUILD_JUDGE_PHOTO = typeof __JUDGE_PHOTO_ENABLED__ !== 'undefined' && __JUDGE_PHOTO_ENABLED__;
export const BROWSER_OCR: boolean = BUILD_BROWSER_OCR && !BUILD_JUDGE_PHOTO;
/** Photo upload is offered when either reader is available. */
export const PHOTO_INTAKE: boolean = BUILD_JUDGE_PHOTO || BUILD_BROWSER_OCR;
export const BROWSER_OCR_MIME = 'application/vnd.owly.photo+json';

const MAX_SIDE = 2000;
const LANGS = ['eng', 'ell', 'spa'];

export interface BrowserOcrPayload {
  image_base64: string;
  mime_type: 'image/jpeg';
  ocr: { text: string; width: number; height: number; lines: PhotoLine[]; average_confidence: number };
}

type Worker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>;
let workerPromise: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(({ createWorker }) =>
      createWorker(LANGS, 1, {
        workerPath: new URL('/tesseract/worker.min.js', location.href).href,
        corePath: new URL('/tesseract/core', location.href).href,
        langPath: new URL('/tesseract/lang', location.href).href,
        gzip: true,
      }),
    );
    workerPromise.catch(() => {
      workerPromise = null;
    });
  }
  return workerPromise;
}

async function toCanvas(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no_canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

async function jpegBase64(canvas: HTMLCanvasElement, quality = 0.88): Promise<string> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('no_jpeg');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Base64 image budget: the JSON body must stay under the server's 4 MB cap. */
const MAX_IMAGE_BASE64 = 3_400_000;

function scaled(source: HTMLCanvasElement, factor: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * factor));
  canvas.height = Math.max(1, Math.round(source.height * factor));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no_canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Tesseract reads table and box borders as '|' (or similar bars) at the edges
 * of a line: "| Amount requested: EUR 1,240.00". The printed line has no such
 * character, and Owly only trusts facts that are whole printed lines, so
 * border bars at either end are dropped. Bars inside a line are kept.
 */
export function cleanOcrLine(text: string): string {
  return text.replace(/\s+/gu, ' ').trim().replace(/^(?:[|¦‖│]\s*)+/u, '').replace(/(?:\s*[|¦‖│])+$/u, '').trim();
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function rotated(source: HTMLCanvasElement, quarterTurns: 1 | 2 | 3): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const sideways = quarterTurns % 2 === 1;
  canvas.width = sideways ? source.height : source.width;
  canvas.height = sideways ? source.width : source.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no_canvas');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((quarterTurns * Math.PI) / 2);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

const abortIf = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
};

/**
 * Read a photo on the device. Returns the request body for the photo endpoints.
 * Phone photos without a rotation tag can arrive sideways; when the first
 * reading is weak, the other three orientations are tried and the most
 * confident reading wins (the image sent on is turned to match).
 */
export type BrowserPhotoReader = (file: Blob, signal?: AbortSignal) => Promise<BrowserOcrPayload>;

export async function readPhotoInBrowser(file: Blob, signal?: AbortSignal): Promise<BrowserOcrPayload> {
  let canvas = await toCanvas(file);
  abortIf(signal);
  const worker = await getWorker();
  const read = async (c: HTMLCanvasElement) => (await worker.recognize(c, {}, { blocks: true, text: false })).data;
  let data = await read(canvas);
  abortIf(signal);
  // Blank or non-text photos have nothing to turn upright: don't re-read them.
  if (data.confidence < 75 && (data.blocks?.length ?? 0) > 0) {
    const upright = canvas;
    for (const turns of [1, 3, 2] as const) {
      if (turns === 2 && data.confidence >= 60) break; // upside down is rare; only when still weak
      const candidate = rotated(upright, turns);
      const attempt = await read(candidate);
      abortIf(signal);
      if (attempt.confidence > data.confidence + 5) {
        data = attempt;
        canvas = candidate;
      }
      if (data.confidence >= 80) break;
    }
  }

  const lines: PhotoLine[] = [];
  const parts: string[] = [];
  let cursor = 0;
  let confidenceSum = 0;
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const text = cleanOcrLine(line.text);
        if (!text.trim()) continue;
        if (parts.length > 0) cursor += 1; // the '\n' between lines
        const { x0, y0, x1, y1 } = line.bbox;
        lines.push({
          start: cursor,
          end: cursor + text.length,
          rect: {
            x: clamp01(x0 / canvas.width),
            y: clamp01(y0 / canvas.height),
            width: clamp01((x1 - x0) / canvas.width),
            height: clamp01((y1 - y0) / canvas.height),
          },
        });
        parts.push(text);
        cursor += text.length;
        confidenceSum += line.confidence;
      }
    }
  }
  // Keep the request under the host's body limit (boxes are relative, so a
  // smaller copy of the image still lines up).
  let image = canvas;
  let encoded = await jpegBase64(image);
  for (let i = 0; i < 3 && encoded.length > MAX_IMAGE_BASE64; i++) {
    image = scaled(image, 0.75);
    encoded = await jpegBase64(image, 0.8);
  }
  if (encoded.length > MAX_IMAGE_BASE64) throw new Error('photo_too_large');
  return {
    image_base64: encoded,
    mime_type: 'image/jpeg',
    ocr: {
      text: parts.join('\n'),
      width: image.width,
      height: image.height,
      lines,
      average_confidence: lines.length ? confidenceSum / lines.length / 100 : 0,
    },
  };
}
