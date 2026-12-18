/**
 * Browser PDF and multi-image page reader for Owly Stack reader.
 *
 * Uses `pdfjs-dist` with a self-hosted worker (`/pdfjs/pdf.worker.min.mjs`,
 * never a CDN). For each PDF page:
 *   1. Inspects the embedded text layer via `shouldUsePdfTextLayer`.
 *   2. If the page has >= 40 meaningful characters, uses the text layer directly
 *      with normalized `PhotoLine` boxes (a few milliseconds per page).
 *   3. Otherwise renders the page to a canvas at ~2000 px on the long side and
 *      runs Tesseract OCR through a bounded `OcrWorkerPool` (2–3 workers).
 */
import {
  OCR_MAX_SIDE,
  OcrWorkerPool,
  blobToCanvas,
  canvasToSizedJpeg,
} from '../browser-ocr.ts';
import { pdfTextItemsToLines, shouldUsePdfTextLayer } from './pdf-decision.ts';
import type { PdfTextItemLike } from './pdf-decision.ts';
import { STACK_MAX_IMAGES, STACK_MAX_PDF_PAGES } from './types.ts';
import type { StackReadPage } from './types.ts';

export class StackCapError extends Error {
  readonly code: 'too_many_pdf_pages' | 'too_many_images';
  readonly actual: number;
  readonly limit: number;

  constructor(code: 'too_many_pdf_pages' | 'too_many_images', actual: number, limit: number) {
    super(`${code}:${actual}>${limit}`);
    this.name = 'StackCapError';
    this.code = code;
    this.actual = actual;
    this.limit = limit;
  }
}

export interface BrowserStackReadOptions {
  signal?: AbortSignal;
  /** Number of concurrent Tesseract OCR workers (clamped 2..3). Default 2. */
  ocrConcurrency?: number;
  /** Called as soon as total page count is known (for progress bar). */
  onTotalPages?: (total: number) => void;
  /** Called progressively as each page finishes reading. */
  onPageRead?: (page: StackReadPage) => void;
}

const abortIf = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
};

type PdfJsModule = typeof import('pdfjs-dist');
let pdfjsConfigured = false;

/** Self-hosted pdf.js data (never a CDN): decoders for scanned images and standard fonts. */
function pdfDocumentParams(data: Uint8Array) {
  const base = new URL('/pdfjs/', location.href).href;
  return {
    data,
    wasmUrl: `${base}wasm/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    iccUrl: `${base}iccs/`,
  };
}

async function loadPdfJs(): Promise<PdfJsModule> {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjsConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('/pdfjs/pdf.worker.min.mjs', location.href).href;
    pdfjsConfigured = true;
  }
  return pdfjs;
}

function extractPdfTextItems(items: readonly unknown[]): PdfTextItemLike[] {
  const out: PdfTextItemLike[] = [];
  for (const item of items) {
    if (
      typeof item === 'object' &&
      item !== null &&
      'str' in item &&
      typeof (item as { str?: unknown }).str === 'string' &&
      'transform' in item &&
      Array.isArray((item as { transform?: unknown }).transform) &&
      'width' in item &&
      typeof (item as { width?: unknown }).width === 'number' &&
      'height' in item &&
      typeof (item as { height?: unknown }).height === 'number'
    ) {
      out.push(item as PdfTextItemLike);
    }
  }
  return out;
}

/**
 * Render a single PDF page to a canvas targeting `longSide` px (~2000 px) on
 * the longer edge.
 */
async function renderPdfPageToCanvas(
  pdfPage: Awaited<ReturnType<Awaited<ReturnType<PdfJsModule['getDocument']>['promise']>['getPage']>>,
  longSide = OCR_MAX_SIDE,
): Promise<HTMLCanvasElement> {
  const baseViewport = pdfPage.getViewport({ scale: 1 });
  const maxDim = Math.max(baseViewport.width, baseViewport.height, 1);
  const scale = Math.min(4, Math.max(1, longSide / maxDim));
  const viewport = pdfPage.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no_canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await pdfPage.render({ canvasContext: ctx, viewport, canvas }).promise;
  return canvas;
}

/**
 * Render one specific page of a PDF File as a JPEG Blob (used on demand for
 * visual evidence / receipt handoff of text-layer PDF notices).
 */
export async function renderPdfPageAsJpeg(
  file: File,
  pageNumber: number,
  longSide = 1600,
): Promise<{ blob: Blob; width: number; height: number } | null> {
  try {
    const pdfjs = await loadPdfJs();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjs.getDocument(pdfDocumentParams(bytes));
    const doc = await loadingTask.promise;
    try {
      if (pageNumber < 1 || pageNumber > doc.numPages) return null;
      const page = await doc.getPage(pageNumber);
      const canvas = await renderPdfPageToCanvas(page, longSide);
      page.cleanup();
      const sized = await canvasToSizedJpeg(canvas);
      return { blob: sized.blob, width: sized.width, height: sized.height };
    } finally {
      await loadingTask.destroy();
    }
  } catch {
    return null;
  }
}

/**
 * Read every page of a PDF file in the browser.
 * Text-layer pages resolve immediately; scanned/image pages queue into a
 * bounded Tesseract OCR worker pool (2–3 workers) so progress streams in fast.
 */
export async function readPdfInBrowser(
  file: File,
  opts: BrowserStackReadOptions = {},
): Promise<StackReadPage[]> {
  abortIf(opts.signal);
  const pdfjs = await loadPdfJs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  abortIf(opts.signal);

  const loadingTask = pdfjs.getDocument(pdfDocumentParams(bytes));
  const onAbort = () => {
    void loadingTask.destroy();
  };
  opts.signal?.addEventListener('abort', onAbort, { once: true });

  let doc: Awaited<typeof loadingTask.promise>;
  try {
    doc = await loadingTask.promise;
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
  }

  const totalPages = doc.numPages;
  if (totalPages > STACK_MAX_PDF_PAGES) {
    await loadingTask.destroy();
    throw new StackCapError('too_many_pdf_pages', totalPages, STACK_MAX_PDF_PAGES);
  }
  opts.onTotalPages?.(totalPages);

  const pages: StackReadPage[] = new Array(totalPages);
  const ocrQueue: number[] = [];

  try {
    // Phase 1: fast text-layer pass across all pages (milliseconds per page).
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      abortIf(opts.signal);
      const t0 = performance.now();
      const pdfPage = await doc.getPage(pageNum);
      const viewport = pdfPage.getViewport({ scale: 1 });
      const content = await pdfPage.getTextContent();
      const textItems = extractPdfTextItems(content.items);
      const { text, lines } = pdfTextItemsToLines(textItems, viewport.width, viewport.height);

      if (shouldUsePdfTextLayer(text)) {
        pdfPage.cleanup();
        const result: StackReadPage = {
          index: pageNum,
          source: 'pdf-text',
          label: `Page ${pageNum}`,
          text,
          width: Math.round(viewport.width),
          height: Math.round(viewport.height),
          lines,
          ocrMs: Math.round(performance.now() - t0),
        };
        pages[pageNum - 1] = result;
        opts.onPageRead?.(result);
      } else {
        pdfPage.cleanup();
        ocrQueue.push(pageNum);
      }
    }

    // Phase 2: render & OCR scanned/image-only pages with bounded worker pool.
    if (ocrQueue.length > 0) {
      const concurrency = Math.max(1, Math.min(3, opts.ocrConcurrency ?? 2));
      const pool = new OcrWorkerPool(Math.min(concurrency, ocrQueue.length));
      let nextIdx = 0;
      const runWorker = async () => {
        while (nextIdx < ocrQueue.length) {
          abortIf(opts.signal);
          const pageNum = ocrQueue[nextIdx++];
          const t0 = performance.now();
          const pdfPage = await doc.getPage(pageNum);
          let canvas: HTMLCanvasElement;
          try {
            canvas = await renderPdfPageToCanvas(pdfPage, OCR_MAX_SIDE);
          } finally {
            pdfPage.cleanup();
          }
          abortIf(opts.signal);
          const ocr = await pool.recognizeCanvas(canvas, opts.signal, { tryRotations: true });
          abortIf(opts.signal);
          const sized = await canvasToSizedJpeg(ocr.canvas);
          const result: StackReadPage = {
            index: pageNum,
            source: 'pdf-ocr',
            label: `Page ${pageNum}`,
            text: ocr.text,
            width: sized.width,
            height: sized.height,
            lines: ocr.lines,
            averageConfidence: ocr.average_confidence,
            imageBlob: sized.blob,
            ocrMs: Math.round(performance.now() - t0),
          };
          pages[pageNum - 1] = result;
          opts.onPageRead?.(result);
        }
      };

      try {
        const workerCount = Math.min(concurrency, ocrQueue.length);
        await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
      } finally {
        await pool.dispose();
      }
    }
  } finally {
    await loadingTask.destroy();
  }

  return pages;
}

/**
 * Read a batch of uploaded photos (2..12 images) in parallel with a bounded
 * Tesseract worker pool (2–3 workers).
 */
export async function readImagesInBrowser(
  files: readonly File[],
  opts: BrowserStackReadOptions = {},
): Promise<StackReadPage[]> {
  abortIf(opts.signal);
  if (files.length > STACK_MAX_IMAGES) {
    throw new StackCapError('too_many_images', files.length, STACK_MAX_IMAGES);
  }
  opts.onTotalPages?.(files.length);
  if (files.length === 0) return [];

  const concurrency = Math.max(1, Math.min(3, opts.ocrConcurrency ?? 2));
  // One photo leaves cores idle: let its sideways reads run side by side,
  // but only where there are cores (and memory) to spare.
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
  const memoryGb = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined;
  const roomy = cores >= 6 && (memoryGb === undefined || memoryGb >= 4);
  const pool = new OcrWorkerPool(files.length === 1 ? (roomy ? 3 : 1) : Math.min(concurrency, files.length));
  const pages: StackReadPage[] = new Array(files.length);
  let nextIdx = 0;

  const runWorker = async () => {
    while (nextIdx < files.length) {
      abortIf(opts.signal);
      const i = nextIdx++;
      const file = files[i];
      const pageNum = i + 1;
      const t0 = performance.now();
      const canvas = await blobToCanvas(file, OCR_MAX_SIDE);
      abortIf(opts.signal);
      const ocr = await pool.recognizeCanvas(canvas, opts.signal, { tryRotations: true, landscapeHint: true });
      abortIf(opts.signal);
      const sized = await canvasToSizedJpeg(ocr.canvas);
      const result: StackReadPage = {
        index: pageNum,
        source: 'image-ocr',
        label: file.name || `Photo ${pageNum}`,
        text: ocr.text,
        width: sized.width,
        height: sized.height,
        lines: ocr.lines,
        averageConfidence: ocr.average_confidence,
        imageBlob: sized.blob,
        originalFile: file,
        ocrMs: Math.round(performance.now() - t0),
      };
      pages[i] = result;
      opts.onPageRead?.(result);
    }
  };

  try {
    const workerCount = Math.min(concurrency, files.length);
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  } finally {
    await pool.dispose();
  }

  return pages;
}
