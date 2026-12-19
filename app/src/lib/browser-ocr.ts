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

export const OCR_MAX_SIDE = 2000;
const LANGS = ['eng', 'ell', 'spa'];

export interface BrowserOcrPayload {
  image_base64: string;
  mime_type: 'image/jpeg';
  ocr: { text: string; width: number; height: number; lines: PhotoLine[]; average_confidence: number };
}

export interface CanvasOcrResult {
  text: string;
  width: number;
  height: number;
  lines: PhotoLine[];
  average_confidence: number;
  canvas: HTMLCanvasElement;
}

export type TesseractWorker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>;
let workerPromise: Promise<TesseractWorker> | null = null;

/** Create a self-hosted Tesseract worker using `/tesseract/` assets. */
export async function createTesseractWorker(): Promise<TesseractWorker> {
  const { createWorker } = await import('tesseract.js');
  return createWorker(LANGS, 1, {
    workerPath: new URL('/tesseract/worker.min.js', location.href).href,
    corePath: new URL('/tesseract/core', location.href).href,
    langPath: new URL('/tesseract/lang', location.href).href,
    gzip: true,
  });
}

function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = createTesseractWorker();
    workerPromise.catch(() => {
      workerPromise = null;
    });
  }
  return workerPromise;
}

/** Decode an image Blob into an orientation-corrected, downscaled canvas. */
export async function blobToCanvas(file: Blob, maxSide = OCR_MAX_SIDE): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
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

async function canvasToJpegBlobRaw(canvas: HTMLCanvasElement, quality = 0.88): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('no_jpeg');
  return blob;
}

async function blobToBase64(blob: Blob): Promise<string> {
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

/** Convert a canvas into a sized JPEG Blob (under the server base64 cap). */
export async function canvasToSizedJpeg(
  canvas: HTMLCanvasElement,
  maxBase64 = MAX_IMAGE_BASE64,
): Promise<{ blob: Blob; base64: string; width: number; height: number }> {
  let image = canvas;
  let blob = await canvasToJpegBlobRaw(image, 0.88);
  let base64 = await blobToBase64(blob);
  for (let i = 0; i < 3 && base64.length > maxBase64; i++) {
    image = scaled(image, 0.75);
    blob = await canvasToJpegBlobRaw(image, 0.8);
    base64 = await blobToBase64(blob);
  }
  if (base64.length > maxBase64) throw new Error('photo_too_large');
  return { blob, base64, width: image.width, height: image.height };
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

type ScoredReading = {
  confidence: number;
  blocks?: Array<{ paragraphs: Array<{ lines: Array<{ words: Array<{ text: string; confidence: number }> }> }> }> | null;
};

const REAL_WORD = /^[\p{L}\p{N}][\p{L}\p{N}.,:/€$%-]*$/u;

/**
 * How much real text a reading holds: the characters in confidently read
 * words of two or more letters or digits. Tesseract's mean confidence is no
 * guide to orientation: a sideways or upside-down page often comes back as
 * confident one-letter noise and symbols that score higher than the true read.
 */
export function ocrReadingScore(data: ScoredReading): number {
  let chars = 0;
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        for (const word of line.words) {
          if (word.confidence >= 75 && word.text.length >= 2 && REAL_WORD.test(word.text)) chars += word.text.length;
        }
      }
    }
  }
  return chars;
}

/** A turned reading replaces the current one only when it holds clearly more real text. */
function clearlyBetter(candidate: number, current: number): boolean {
  return candidate > Math.max(current * 1.5, current + 20);
}

/** Index of the reading to keep, given the readings in the order they were tried (the first is the photo as taken). */
export function pickOrientation(readings: readonly ScoredReading[]): number {
  let best = 0;
  let bestScore = readings.length > 0 ? ocrReadingScore(readings[0]) : 0;
  for (let i = 1; i < readings.length; i++) {
    const score = ocrReadingScore(readings[i]);
    if (clearlyBetter(score, bestScore)) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

/** Enough real text that trying the page upside down is not worth another read. */
export const CLEARLY_READABLE = 120;

/**
 * Enough real text that the first reading is the page the right way up, so no
 * turn is tried at all. Measured on the printed demo kit (phone photos, 8
 * pages): upright 613-1151, sideways 22-46, upside down 124-167.
 */
export const CLEARLY_UPRIGHT = 400;

const abortIf = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
};

type OcrReading = Awaited<ReturnType<TesseractWorker['recognize']>>['data'];
type CanvasReader = (canvas: HTMLCanvasElement) => Promise<OcrReading>;

/**
 * Read a canvas the right way up. Phone photos without a rotation tag can
 * arrive sideways or upside down; when the first reading is weak, the other
 * turns are read and the reading with the most real text wins.
 *
 * With `parallel`, turns are read at the same time (one worker each). With
 * `landscapeHint` and at least three workers, a landscape photo (usually a
 * page lying on its side) is read as taken and turned both ways at once.
 * A turn whose read fails is read once more on a worker that already
 * works, so one failed worker does not fail the photo.
 */
async function readUpright(
  read: CanvasReader,
  initial: HTMLCanvasElement,
  signal: AbortSignal | undefined,
  opts: { tryRotations?: boolean; parallel?: number; landscapeHint?: boolean },
): Promise<{ data: OcrReading; canvas: HTMLCanvasElement }> {
  const tryRotations = opts.tryRotations !== false;
  const tried: Array<{ data: OcrReading; canvas: HTMLCanvasElement }> = [];
  const best = () => tried[pickOrientation(tried.map((t) => t.data))];
  const settled = () => {
    const b = best();
    return b.data.confidence >= 80 && ocrReadingScore(b.data) >= CLEARLY_READABLE;
  };
  const readTurn = async (turns: 0 | 1 | 2 | 3) => {
    const canvas = turns === 0 ? initial : rotated(initial, turns);
    const data = await read(canvas);
    abortIf(signal);
    return { data, canvas };
  };
  const wave = async (turns: ReadonlyArray<0 | 1 | 2 | 3>) => {
    if ((opts.parallel ?? 1) > 1) {
      const settledReads = await Promise.allSettled(turns.map(readTurn));
      abortIf(signal);
      for (const [i, r] of settledReads.entries()) {
        // Retry in order so the reading as taken (turn 0) stays first.
        tried.push(r.status === 'fulfilled' ? r.value : await readTurn(turns[i]));
      }
      return;
    }
    for (const t of turns) {
      tried.push(await readTurn(t));
      if (tried.length > 1 && settled()) return;
    }
  };

  abortIf(signal);
  const sidewaysLikely = Boolean(
    tryRotations && (opts.parallel ?? 1) >= 3 && opts.landscapeHint && initial.width > initial.height * 1.15,
  );
  await wave(sidewaysLikely ? [0, 1, 3] : [0]);
  const first = tried[0].data;
  // Blank or non-text photos have nothing to turn upright: don't re-read them.
  // Neither do pages already read upright: shaded table rows pull Tesseract's
  // confidence under 75 on plain upright photos, and re-reading them sideways
  // tripled the OCR time of a photo stack for nothing.
  if (tryRotations && first.confidence < 75 && (first.blocks?.length ?? 0) > 0 && ocrReadingScore(first) < CLEARLY_UPRIGHT) {
    if (!sidewaysLikely && !settled()) await wave([1, 3]);
    // Upside down is rare: only when no turn has read the page clearly yet.
    if (ocrReadingScore(best().data) < CLEARLY_READABLE) await wave([2]);
  }
  return best();
}

/**
 * Recognize text and normalized line boxes from a canvas using a Tesseract worker.
 * Optionally retries sideways/upside-down orientations when the reading is weak.
 */
export async function recognizeCanvasWithWorker(
  worker: TesseractWorker,
  initialCanvas: HTMLCanvasElement,
  signal?: AbortSignal,
  opts: { tryRotations?: boolean; shadedRows?: boolean } = {},
): Promise<CanvasOcrResult> {
  const read: CanvasReader = async (c) => (await worker.recognize(c, {}, { blocks: true, text: false })).data;
  const { data, canvas } = await readUpright(read, initialCanvas, signal, opts);
  if (!opts.shadedRows) return toCanvasOcrResult(readingLines(data), canvas);
  // Tesseract's default global threshold turns a grey table row on a phone
  // photo black, and the row's text is lost or garbled. A second reading with
  // local (Sauvola) thresholding gets those rows back but loses light text on
  // dark bands, so it only fills in what the first reading missed.
  let shaded: OcrReading;
  try {
    await worker.setParameters({ thresholding_method: SAUVOLA });
    shaded = await read(canvas);
  } finally {
    await worker.setParameters({ thresholding_method: GLOBAL_OTSU });
  }
  abortIf(signal);
  return toCanvasOcrResult(mergeShadedRows(readingLines(data), readingLines(shaded), canvas.width), canvas);
}

const GLOBAL_OTSU = '0';
const SAUVOLA = '2';

type Box = { x0: number; y0: number; x1: number; y1: number };
type OcrWord = { text: string; confidence: number; bbox?: Box };
/** One read line: cleaned text, pixel box, Tesseract's line and word confidences. */
export type ReadLine = {
  text: string;
  bbox: Box;
  confidence: number;
  words: OcrWord[];
};
type ReadingWithLines = {
  blocks?: Array<{
    paragraphs: Array<{ lines: Array<{ text: string; confidence: number; bbox: ReadLine['bbox']; words: OcrWord[] }> }>;
  }> | null;
};

/**
 * Below this, a word at the edge of a line is noise, not print. On phone
 * photos of the printed demo kit, printed words read at 85-97 and the desk
 * texture, paper edge and grey table rows read as scraps at 0-60
 * ("Aon Amount: EUR 1,240.00 seh", "e Status: E", "E NN EU a UC").
 */
const NOISE_WORD_CONFIDENCE = 60;

/** A line holds print only if at least one real word of two or more characters was read confidently. */
function hasConfidentWord(words: readonly OcrWord[]): boolean {
  return words.some((w) => w.confidence >= 75 && w.text.length >= 2 && REAL_WORD.test(w.text));
}

/**
 * A line without the noise around it: weakly read words at either end are
 * dropped, and the box and confidence are those of the words kept. Words
 * inside the line are never dropped, so a printed line keeps its meaning.
 * Returns null when nothing printed is left.
 */
function withoutEdgeNoise(line: { text: string; confidence: number; bbox: Box; words?: OcrWord[] }): ReadLine | null {
  const words = line.words ?? [];
  let start = 0;
  let end = words.length;
  while (start < end && words[start].confidence < NOISE_WORD_CONFIDENCE) start++;
  while (end > start && words[end - 1].confidence < NOISE_WORD_CONFIDENCE) end--;
  const kept = words.slice(start, end);
  if (words.length > 0 && !hasConfidentWord(kept)) return null;
  if (kept.length === words.length) {
    const text = cleanOcrLine(line.text);
    return text ? { text, bbox: line.bbox, confidence: line.confidence, words } : null;
  }
  const text = cleanOcrLine(kept.map((w) => w.text).join(' '));
  if (!text) return null;
  const boxes = kept.map((w) => w.bbox);
  const bbox = boxes.every((b): b is Box => Boolean(b))
    ? {
        x0: Math.min(...boxes.map((b) => b.x0)),
        y0: Math.min(...boxes.map((b) => b.y0)),
        x1: Math.max(...boxes.map((b) => b.x1)),
        y1: Math.max(...boxes.map((b) => b.y1)),
      }
    : line.bbox;
  return { text, bbox, confidence: averageConfidence(kept) * 100, words: kept };
}

/** The printed lines of a reading, in Tesseract's reading order, without desk and shading noise. */
export function readingLines(data: ReadingWithLines): ReadLine[] {
  const out: ReadLine[] = [];
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const clean = withoutEdgeNoise(line);
        if (clean) out.push(clean);
      }
    }
  }
  return out;
}

/** Real text a line was read with confidently (the same measure as ocrReadingScore). */
function lineScore(line: ReadLine): number {
  let chars = 0;
  for (const word of line.words) {
    if (word.confidence >= 75 && word.text.length >= 2 && REAL_WORD.test(word.text)) chars += word.text.length;
  }
  return chars;
}

/** Two lines sit on the same printed row: half the shorter height shared, and some width shared. */
function sameRow(a: ReadLine['bbox'], b: ReadLine['bbox']): boolean {
  const shared = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  const shorter = Math.min(a.y1 - a.y0, b.y1 - b.y0);
  return shared > shorter / 2 && Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0);
}

function hasMarginArtifact(longer: ReadLine, shorter: ReadLine, width: number): boolean {
  if (!width || shorter.words.length < 2 || longer.words.length !== shorter.words.length + 1) return false;
  const height = shorter.bbox.y1 - shorter.bbox.y0;
  return [true, false].some(leading => {
    if (leading ? !/^(?:completed(?: on)?|completion date):/i.test(shorter.text)
      : !/^(?:recipient(?: name)?|payee|beneficiary|creditor):/i.test(shorter.text)) return false;
    const extra = longer.words[leading ? 0 : longer.words.length - 1];
    if (!extra.bbox || extra.text.length !== 1 || extra.confidence >= 85) return false;
    const inMargin = leading ? extra.bbox.x1 < width * 0.08 : extra.bbox.x0 > width * 0.92;
    const gap = leading ? shorter.bbox.x0 - extra.bbox.x1 : extra.bbox.x0 - shorter.bbox.x1;
    return inMargin && gap > 3 * height && shorter.words.every((word, index) =>
      word.text === longer.words[index + Number(leading)].text);
  });
}

/**
 * The first reading, with each row the second reading read clearly better
 * put in: a row the first reading missed is added in its place on the page,
 * and a row it read with less confident real text is replaced. Where both
 * readings agree nothing changes, so a page the first reading got right comes
 * out exactly as it was.
 */
export function mergeShadedRows(base: readonly ReadLine[], shaded: readonly ReadLine[], width = 0): ReadLine[] {
  const out = [...base];
  for (const line of shaded) {
    const score = lineScore(line);
    if (score < 3) continue;
    const overlapping = out.filter((o) => sameRow(o.bbox, line.bbox));
    if (overlapping.length === 0) {
      const at = out.findIndex((o) => o.bbox.y0 > line.bbox.y0);
      out.splice(at === -1 ? out.length : at, 0, line);
      continue;
    }
    if (overlapping.length === 1 && hasMarginArtifact(line, overlapping[0], width)) continue;
    const cleaner = overlapping.length === 1 && hasMarginArtifact(overlapping[0], line, width);
    if (!cleaner && score <= overlapping.reduce((sum, o) => sum + lineScore(o), 0)) continue;
    const at = out.indexOf(overlapping[0]);
    const kept = out.filter((o) => !overlapping.includes(o));
    kept.splice(Math.min(at, kept.length), 0, line);
    out.splice(0, out.length, ...kept);
  }
  return out;
}

/**
 * How confidently the page's text was read (0–1), weighted by each line's
 * length. A phone photo picks up a few one- or two-character scraps from the
 * desk or a shadow; counted line by line they outweigh the printed lines and
 * pull a clear page under the retake threshold. Weighted by characters, the
 * printed text decides, and a genuinely blurry page still scores low because
 * its long lines do.
 */
export function averageConfidence(lines: readonly Pick<ReadLine, 'text' | 'confidence'>[]): number {
  let chars = 0;
  let sum = 0;
  for (const line of lines) {
    const n = line.text.trim().length;
    chars += n;
    sum += line.confidence * n;
  }
  return chars > 0 ? sum / chars / 100 : 0;
}

function toCanvasOcrResult(readLines: readonly ReadLine[], canvas: HTMLCanvasElement): CanvasOcrResult {
  const lines: PhotoLine[] = [];
  const parts: string[] = [];
  let cursor = 0;
  for (const line of readLines) {
    const { text } = line;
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
  }

  return {
    text: parts.join('\n'),
    width: canvas.width,
    height: canvas.height,
    lines,
    average_confidence: averageConfidence(readLines),
    canvas,
  };
}

/**
 * Bounded pool of Tesseract workers for parallel OCR (scanned PDF pages and
 * multi-image stacks). Lazily allocates workers up to `maxWorkers` (2–3) and
 * terminates all owned workers when `dispose()` is called.
 */
export class OcrWorkerPool {
  private readonly maxWorkers: number;
  private readonly idle: TesseractWorker[] = [];
  private readonly all: TesseractWorker[] = [];
  private readonly waiters: Array<{ resolve: (w: TesseractWorker) => void; reject: (err: unknown) => void }> = [];
  private created = 0;
  private disposed = false;

  constructor(maxWorkers = 2) {
    this.maxWorkers = Math.max(1, Math.min(3, Math.floor(maxWorkers)));
  }

  private async acquire(signal?: AbortSignal): Promise<TesseractWorker> {
    abortIf(signal);
    if (this.disposed) throw new DOMException('Aborted', 'AbortError');
    const existing = this.idle.pop();
    if (existing) return existing;
    if (this.created < this.maxWorkers) {
      this.created += 1;
      try {
        const worker = await createTesseractWorker();
        if (this.disposed) {
          void worker.terminate();
          throw new DOMException('Aborted', 'AbortError');
        }
        this.all.push(worker);
        return worker;
      } catch (err) {
        this.created -= 1;
        throw err;
      }
    }
    return new Promise<TesseractWorker>((resolve, reject) => {
      const entry = {
        resolve: (worker: TesseractWorker) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(worker);
        },
        reject: (err: unknown) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
      };
      const onAbort = () => {
        const idx = this.waiters.indexOf(entry);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiters.push(entry);
    });
  }

  private release(worker: TesseractWorker): void {
    if (this.disposed) {
      void worker.terminate();
      return;
    }
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter.resolve(worker);
    } else {
      this.idle.push(worker);
    }
  }

  /** Read a canvas upright; turns that need reading run in parallel across the pool's workers. */
  async recognizeCanvas(
    canvas: HTMLCanvasElement,
    signal?: AbortSignal,
    opts: { tryRotations?: boolean; landscapeHint?: boolean } = {},
  ): Promise<CanvasOcrResult> {
    const read: CanvasReader = async (c) => {
      const worker = await this.acquire(signal);
      try {
        return (await worker.recognize(c, {}, { blocks: true, text: false })).data;
      } finally {
        this.release(worker);
      }
    };
    const { data, canvas: upright } = await readUpright(read, canvas, signal, { ...opts, parallel: this.maxWorkers });
    return toCanvasOcrResult(readingLines(data), upright);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    const workers = this.all.splice(0, this.all.length);
    this.idle.length = 0;
    const pending = this.waiters.splice(0, this.waiters.length);
    for (const waiter of pending) {
      waiter.reject(new DOMException('Aborted', 'AbortError'));
    }
    await Promise.allSettled(workers.map((w) => w.terminate()));
  }
}

/**
 * Read a photo on the device. Returns the request body for the photo endpoints.
 * Phone photos without a rotation tag can arrive sideways; when the first
 * reading is weak, the photo is turned and read again, and the reading with
 * the most real words wins (the image sent on is turned to match).
 */
export type BrowserPhotoReader = (file: Blob, signal?: AbortSignal) => Promise<BrowserOcrPayload>;

// The shared worker's threshold setting changes during a read: one read at a time.
let sharedWorkerTurn: Promise<unknown> = Promise.resolve();

export async function readPhotoInBrowser(file: Blob, signal?: AbortSignal): Promise<BrowserOcrPayload> {
  const initialCanvas = await blobToCanvas(file);
  abortIf(signal);
  const worker = await getWorker();
  const turn = sharedWorkerTurn.then(() => recognizeCanvasWithWorker(worker, initialCanvas, signal, { tryRotations: true, shadedRows: true }));
  sharedWorkerTurn = turn.catch(() => undefined);
  const ocr = await turn;
  abortIf(signal);
  const sized = await canvasToSizedJpeg(ocr.canvas);
  return {
    image_base64: sized.base64,
    mime_type: 'image/jpeg',
    ocr: {
      text: ocr.text,
      width: sized.width,
      height: sized.height,
      lines: ocr.lines,
      average_confidence: ocr.average_confidence,
    },
  };
}
