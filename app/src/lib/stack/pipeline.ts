/**
 * Bounded parallel pipeline for Owly "Stack reader".
 *
 * Follows the concurrency, abort-safety, progressive callback, and telemetry
 * design of `app/src/lib/case/read-batch.ts`:
 *   1. Reads PDF pages (text layer fast-path + bounded 2–3 worker OCR pool for
 *      scanned pages), 1..12 uploaded photos, or pasted text cut into
 *      page-sized parts.
 *   2. Pipelines page classification (`POST /api/stack/classify`) in batches of
 *      5 pages with bounded concurrency (6–8 parallel model calls) so pages are
 *      classified while later OCR pages are still running.
 *   3. Groups consecutive pages into letters via `groupClassifiedPages`.
 *   4. Runs the existing `/api/extract` card+skeptic+Ink-Lock engine on up to
 *      5 actionable letters in parallel (ordered by urgency).
 *   5. Handles HTTP 429 cleanly with the existing rate-limit message, and
 *      propagates `AbortSignal` to cancel in-flight OCR & fetches cleanly.
 */
import type { ExtractionResult } from '../types.ts';
import { withSanitizedTrust } from '../trust.ts';
import { validatePhotoFile } from '../photo.ts';
import {
  STACK_CLASSIFY_BATCH_SIZE,
  STACK_CLASSIFY_ENDPOINT,
  STACK_MAX_ACTIONABLE,
  STACK_MAX_EXTRACT_CHARS,
  STACK_MAX_BATCH_PAGES,
  STACK_MAX_IMAGES,
  STACK_MAX_PDF_BYTES,
  STACK_MAX_PDF_PAGES,
  STACK_MAX_SUMMARIZED,
  STACK_RISK_LEVELS,
  STACK_SUMMARIZE_ENDPOINT,
  budgetPagesForSummary,
  truncatePageForClassify,
} from './types.ts';
import type {
  StackClassifyPageInput,
  StackClassifyResponse,
  StackError,
  StackInput,
  StackLetterGroup,
  StackLetterResult,
  StackPageClassification,
  StackProgressSnapshot,
  StackReadPage,
  StackStage,
  StackSummarizeResponse,
  StackSummaryState,
  StackTelemetry,
} from './types.ts';
import { groupClassifiedPages } from './grouping.ts';
import { canOfferReceiptCheck, isHostileExtraction } from './handoff.ts';
import { StackCapError, readImagesInBrowser, readPdfInBrowser } from './pdf-reader.ts';
import { splitTextIntoPages } from './text-pages.ts';
import type { BrowserStackReadOptions } from './pdf-reader.ts';

export const STACK_DEFAULT_OCR_CONCURRENCY = 2;
export const STACK_MAX_OCR_CONCURRENCY = 3;

/** OCR is CPU-bound: devices with 8+ cores read three pages at once. */
function deviceOcrConcurrency(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
  return cores && cores >= 8 ? STACK_MAX_OCR_CONCURRENCY : STACK_DEFAULT_OCR_CONCURRENCY;
}
export const STACK_DEFAULT_MODEL_CONCURRENCY = 6;
export const STACK_MAX_MODEL_CONCURRENCY = 8;

export interface StackClassifyCallOutcome {
  ok: true;
  response: StackClassifyResponse;
}
export interface StackClassifyCallError {
  ok: false;
  code: 'rate_limited' | 'live_disabled' | 'classify_failed' | 'cancelled';
  httpStatus?: number;
}
export type StackClassifyBatchResult = StackClassifyCallOutcome | StackClassifyCallError;

export type ClassifyBatchFn = (
  pages: readonly StackClassifyPageInput[],
  signal?: AbortSignal,
) => Promise<StackClassifyBatchResult>;

export type ExtractLetterFn = (
  group: StackLetterGroup,
  signal?: AbortSignal,
) => Promise<{ ok: true; result: ExtractionResult } | { ok: false; code: 'rate_limited' | 'live_disabled' | 'failed' | 'cancelled' }>;

export type SummarizeDocumentFn = (
  pages: readonly StackClassifyPageInput[],
  signal?: AbortSignal,
) => Promise<{ ok: true; response: StackSummarizeResponse } | { ok: false; code: 'rate_limited' | 'live_disabled' | 'failed' | 'cancelled' }>;

/** The pages of a grouped document, cut back out of its joined text. */
export function groupPages(group: StackLetterGroup): StackClassifyPageInput[] {
  return group.pageSpans.map((span) => ({ index: span.page, text: group.text.slice(span.start, span.end) }));
}

export interface StackPipelineOptions {
  signal?: AbortSignal;
  /** OCR worker concurrency (clamped 1..3, default 2). */
  ocrConcurrency?: number;
  /** Parallel model calls for classify & extract (clamped 1..8, default 6). */
  modelConcurrency?: number;
  /** Pages per /api/stack/classify batch (default 5). */
  batchSize?: number;
  onProgress?: (snapshot: StackProgressSnapshot) => void;
  /** Injectable test seams (defaults use browser pdf.js/Tesseract and live fetch). */
  fetchImpl?: typeof fetch;
  readPdf?: (file: File, opts: BrowserStackReadOptions) => Promise<StackReadPage[]>;
  readImages?: (files: readonly File[], opts: BrowserStackReadOptions) => Promise<StackReadPage[]>;
  classifyBatch?: ClassifyBatchFn;
  extractLetter?: ExtractLetterFn;
  summarizeDocument?: SummarizeDocumentFn;
  now?: () => number;
}

function defaultNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function clamp(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') return true;
  return typeof err === 'object' && err !== null && 'name' in err && (err as { name?: unknown }).name === 'AbortError';
}

export function makeRateLimitedStackError(): StackError {
  return {
    code: 'rate_limited',
    message: 'Owly is reading a lot of letters from this connection right now, so nothing was read. Nothing was guessed.',
    recovery: ['Wait a minute, then try again.', 'If it keeps happening, today’s reading limit is used up. It starts again at midnight UTC.'],
  };
}

export function makeLiveDisabledStackError(): StackError {
  return {
    code: 'live_disabled',
    message: 'Live reading is not switched on in this copy of Owly, so this stack could not be read. Nothing was guessed.',
    recovery: ['Start the local live server with ANTHROPIC_API_KEY set, then try again.', 'Or use one of the sample letters.'],
  };
}

export function makeCapStackError(code: 'too_many_pdf_pages' | 'too_many_images', actual: number, limit: number): StackError {
  return {
    code,
    actual,
    limit,
    message:
      code === 'too_many_pdf_pages'
        ? `This PDF has ${actual} pages. Stack reader handles up to ${limit} pages at once.`
        : `You chose ${actual} photos. Stack reader handles up to ${limit} photos at once.`,
    recovery:
      code === 'too_many_pdf_pages'
        ? [`Split the PDF into parts of ${limit} pages or fewer and try again.`]
        : [`Select ${limit} photos or fewer and try again.`],
  };
}

function makeCancelledError(): StackError {
  return {
    code: 'cancelled',
    message: 'Reading this stack was cancelled. Nothing was guessed.',
    recovery: ['Drop the PDF or photos again when you are ready.'],
  };
}

export function createFetchClassifyBatch(fetchImpl: typeof fetch = fetch): ClassifyBatchFn {
  return async (pages, signal) => {
    let res: Response;
    try {
      res = await fetchImpl(STACK_CLASSIFY_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          pages: pages.map((p) => ({
            index: p.index,
            text: truncatePageForClassify(p.text),
          })),
        }),
        signal,
      });
    } catch (error) {
      if (isAbortError(error, signal)) return { ok: false, code: 'cancelled' };
      return { ok: false, code: 'classify_failed' };
    }
    if (res.status === 429) return { ok: false, code: 'rate_limited', httpStatus: 429 };
    if (res.status === 503) return { ok: false, code: 'live_disabled', httpStatus: 503 };
    if (!res.ok) return { ok: false, code: 'classify_failed', httpStatus: res.status };
    try {
      const body = (await res.json()) as StackClassifyResponse;
      if (!body || !Array.isArray(body.pages) || !body.meta || typeof body.meta !== 'object') {
        return { ok: false, code: 'classify_failed' };
      }
      const returned = new Set(body.pages.map((p) => p.index));
      if (!pages.every((p) => returned.has(p.index))) {
        return { ok: false, code: 'classify_failed' };
      }
      return { ok: true, response: body };
    } catch {
      return { ok: false, code: 'classify_failed' };
    }
  };
}

export function createFetchExtractLetter(fetchImpl: typeof fetch = fetch): ExtractLetterFn {
  return async (group, signal) => {
    // Keep the opening and the end of long letters: totals, deadlines and
    // payment details usually sit at the end.
    const text = truncatePageForClassify(group.text, STACK_MAX_EXTRACT_CHARS);
    let res: Response;
    try {
      res = await fetchImpl('/api/extract', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ text }),
        signal,
      });
    } catch (error) {
      if (isAbortError(error, signal)) return { ok: false, code: 'cancelled' };
      return { ok: false, code: 'failed' };
    }
    if (res.status === 429) return { ok: false, code: 'rate_limited' };
    if (res.status === 503) return { ok: false, code: 'live_disabled' };
    if (!res.ok) return { ok: false, code: 'failed' };
    try {
      const body = (await res.json()) as ExtractionResult;
      if (body && typeof body === 'object' && (body.kind === 'card' || body.kind === 'failure')) {
        return { ok: true, result: withSanitizedTrust(body) };
      }
      return { ok: false, code: 'failed' };
    } catch {
      return { ok: false, code: 'failed' };
    }
  };
}

/** What the reader calls its input: the PDF's or photo's file name, "Pasted text", or "5 photos". */
export function stackSourceName(input: StackInput): string {
  if (input.kind === 'pdf') return input.file.name || 'Document.pdf';
  if (input.kind === 'text') return input.name || 'Pasted text';
  return input.files.length === 1 ? input.files[0].name || 'Photo' : `${input.files.length} photos`;
}

/** Shape check on what the server sent back, so a malformed reply fails one document instead of the stack. */
function isSummarizeResponse(body: unknown): body is StackSummarizeResponse {
  if (!body || typeof body !== 'object') return false;
  const { summary: sum, meta } = body as Partial<StackSummarizeResponse>;
  return Boolean(
    sum &&
      typeof sum.title === 'string' &&
      typeof sum.summary === 'string' &&
      Array.isArray(sum.pages) &&
      Array.isArray(sum.facts) &&
      Array.isArray(sum.key_points) &&
      sum.risk &&
      (STACK_RISK_LEVELS as readonly string[]).includes(sum.risk.level) &&
      Array.isArray(sum.risk.reasons) &&
      typeof sum.injection_detected === 'boolean' &&
      meta &&
      typeof meta === 'object',
  );
}

export function createFetchSummarizeDocument(fetchImpl: typeof fetch = fetch): SummarizeDocumentFn {
  return async (pages, signal) => {
    let res: Response;
    try {
      res = await fetchImpl(STACK_SUMMARIZE_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ pages: budgetPagesForSummary(pages) }),
        signal,
      });
    } catch (error) {
      if (isAbortError(error, signal)) return { ok: false, code: 'cancelled' };
      return { ok: false, code: 'failed' };
    }
    if (res.status === 429) return { ok: false, code: 'rate_limited' };
    if (res.status === 503) return { ok: false, code: 'live_disabled' };
    if (!res.ok) return { ok: false, code: 'failed' };
    try {
      const body = (await res.json()) as StackSummarizeResponse;
      return isSummarizeResponse(body) ? { ok: true, response: body } : { ok: false, code: 'failed' };
    } catch {
      return { ok: false, code: 'failed' };
    }
  };
}

/**
 * A photo the user chose on purpose but OCR found (almost) no text on. It must
 * not be filed under "pages you can ignore": it may be a letter we failed to read.
 */
function unreadablePhoto(page: StackReadPage): boolean {
  return page.source === 'image-ocr' && page.text.replace(/[^\p{L}\p{N}]/gu, '').length < 8;
}

/** Run an array of async jobs with bounded concurrency and abort support. */
async function runBounded<T>(
  items: readonly T[],
  concurrency: number,
  signal: AbortSignal,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let nextIndex = 0;
  const count = Math.min(Math.max(1, concurrency), items.length);
  const runners = Array.from({ length: count }, async () => {
    while (nextIndex < items.length) {
      if (signal.aborted) return;
      const idx = nextIndex++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

/**
 * Execute the full Stack reader pipeline with progressive callbacks, bounded
 * concurrency, abort propagation, and honest wall-clock timings.
 */
export async function runStackPipeline(
  input: StackInput,
  options: StackPipelineOptions = {},
): Promise<StackProgressSnapshot> {
  const now = options.now ?? defaultNow;
  const ocrConcurrency = clamp(options.ocrConcurrency, deviceOcrConcurrency(), 1, STACK_MAX_OCR_CONCURRENCY);
  const modelConcurrency = clamp(options.modelConcurrency, STACK_DEFAULT_MODEL_CONCURRENCY, 1, STACK_MAX_MODEL_CONCURRENCY);
  // One slot is kept for the previous page, sent as context (see makeBatch).
  const batchSize = clamp(options.batchSize, STACK_CLASSIFY_BATCH_SIZE, 1, STACK_MAX_BATCH_PAGES - 1);
  const fetchImpl = options.fetchImpl ?? fetch;
  const classifyBatch = options.classifyBatch ?? createFetchClassifyBatch(fetchImpl);
  const extractLetter = options.extractLetter ?? createFetchExtractLetter(fetchImpl);
  const summarizeDocument = options.summarizeDocument ?? createFetchSummarizeDocument(fetchImpl);
  const readPdf = options.readPdf ?? readPdfInBrowser;
  const readImages = options.readImages ?? readImagesInBrowser;

  const sourceName = stackSourceName(input);

  const startedAt = now();
  let stage: StackStage = 'reading';
  let totalPages = input.kind === 'images' ? input.files.length : 0;
  const pagesByIndex = new Map<number, StackReadPage>();
  const classifications: Record<number, StackPageClassification> = {};
  let actionable: StackLetterResult[] = [];
  let informational: StackLetterGroup[] = [];
  let records: StackLetterResult[] = [];
  let irrelevant: Array<{ index: number; label: string; why: string }> = [];
  const summaries: Record<string, StackSummaryState> = {};
  let fatalError: StackError | null = null;
  let classifyCalls = 0;
  let readMs = 0;
  let classifyMs = 0;
  let extractMs = 0;
  const modelSet = new Set<string>();
  let costSum: number | null = 0;
  let anyCostReported = false;

  const buildTelemetry = (): StackTelemetry => {
    const pages = Array.from(pagesByIndex.values());
    const textPages = pages.filter((p) => p.source === 'pdf-text' || p.source === 'text').length;
    const ocrPages = pages.length - textPages;
    const paymentCount = actionable.filter((a) => a.group.kind === 'payment_demand').length;
    const documents = [...actionable.map((a) => a.group), ...informational];
    const scamCount = documents.filter((g) => {
      const letter = actionable.find((a) => a.group.id === g.id);
      return (
        g.injectionDetected ||
        summaries[g.id]?.summary?.risk.level === 'scam' ||
        (letter?.extraction ? isHostileExtraction(letter.extraction) : false)
      );
    }).length;
    return {
      totalPages: totalPages || pages.length,
      pagesRead: pages.length,
      pagesClassified: Object.keys(classifications).length,
      textPages,
      ocrPages,
      classifyCalls,
      actionableFound: actionable.length,
      actionableExtracted: actionable.filter((a) => a.status === 'ready').length,
      paymentCount,
      irrelevantCount: irrelevant.length,
      documentCount: documents.length,
      documentsSummarized: Object.values(summaries).filter((x) => x.status === 'ready').length,
      scamCount,
      wallTimeMs: Math.max(0, Math.round(now() - startedAt)),
      readMs,
      classifyMs,
      extractMs,
      models: Array.from(modelSet).sort(),
      costUsd: anyCostReported && costSum !== null ? Number(costSum.toFixed(6)) : null,
    };
  };

  const snapshot = (): StackProgressSnapshot => ({
    stage,
    sourceName,
    inputKind: input.kind,
    totalPages: totalPages || pagesByIndex.size,
    pages: Array.from(pagesByIndex.values()).sort((a, b) => a.index - b.index),
    classifications: { ...classifications },
    actionable: actionable.map((letter) => {
      const { group, extraction } = letter;
      const screening = summaries[group.id];
      const summary = screening?.status === 'ready' ? screening.summary : undefined;
      return {
        ...letter,
        canCheckReceipt: Boolean(
          summary && !summary.injection_detected && summary.risk.level !== 'scam' &&
          canOfferReceiptCheck(group.kind, extraction, group.injectionDetected),
        ),
      };
    }),
    informational: [...informational],
    irrelevant: [...irrelevant],
    summaries: Object.fromEntries(Object.entries(summaries).map(([k, v]) => [k, { ...v }])),
    records: records.map((r) => ({ ...r })),
    telemetry: buildTelemetry(),
    error: fatalError,
  });

  const emit = () => {
    options.onProgress?.(snapshot());
  };

  // Validate upfront caps & image types before spawning workers.
  if (input.kind === 'images') {
    if (input.files.length === 0) {
      stage = 'error';
      fatalError = {
        code: 'invalid_file',
        message: 'No photos were selected.',
        recovery: ['Choose 1 to 12 JPEG or PNG photos, or drop a PDF.'],
      };
      emit();
      return snapshot();
    }
    if (input.files.length > STACK_MAX_IMAGES) {
      stage = 'error';
      fatalError = makeCapStackError('too_many_images', input.files.length, STACK_MAX_IMAGES);
      emit();
      return snapshot();
    }
    for (const file of input.files) {
      const problem = validatePhotoFile(file);
      if (problem) {
        stage = 'error';
        fatalError = {
          code: 'invalid_file',
          message: problem.message,
          recovery: problem.recovery,
        };
        emit();
        return snapshot();
      }
    }
  } else if (input.kind === 'pdf' && input.file.size > STACK_MAX_PDF_BYTES) {
    stage = 'error';
    fatalError = {
      code: 'invalid_file',
      actual: Math.ceil(input.file.size / (1024 * 1024)),
      limit: STACK_MAX_PDF_BYTES / (1024 * 1024),
      message: `This PDF is ${Math.ceil(input.file.size / (1024 * 1024))} MB. Stack reader handles PDFs up to ${STACK_MAX_PDF_BYTES / (1024 * 1024)} MB.`,
      recovery: ['Split the PDF into smaller parts and try again.'],
    };
    emit();
    return snapshot();
  } else if (input.kind === 'pdf' && input.file.size === 0) {
    stage = 'error';
    fatalError = {
      code: 'invalid_file',
      message: 'This PDF file is empty. Nothing was read.',
      recovery: ['Choose another PDF file.'],
    };
    emit();
    return snapshot();
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      stage = 'cancelled';
      fatalError = makeCancelledError();
      emit();
      return snapshot();
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  // Pipelined classify queue: as pages arrive, group into batches of `batchSize`
  // and run up to `modelConcurrency` classify calls concurrently even while OCR runs.
  const pendingClassifyPages: StackClassifyPageInput[] = [];
  const inFlightClassify = new Set<Promise<void>>();
  type QueuedBatch = { pages: StackClassifyPageInput[]; own: Set<number>; attempt: number };
  const queuedBatches: QueuedBatch[] = [];
  let classifyFailures = 0;

  // Each batch also carries the page just before it, as context, so the model
  // can tell whether its first page continues a letter from the previous batch.
  // Only the batch's own pages take their classification from this call.
  const makeBatch = (own: StackClassifyPageInput[]): QueuedBatch => {
    const prev = pagesByIndex.get(own[0].index - 1);
    const pages = prev ? [{ index: prev.index, text: prev.text }, ...own] : own;
    return { pages, own: new Set(own.map((p) => p.index)), attempt: 1 };
  };
  let activeClassifyCount = 0;
  let classifyStart: number | null = null;

  const recordCost = (c: number | null | undefined) => {
    if (typeof c === 'number' && Number.isFinite(c) && c >= 0) {
      anyCostReported = true;
      if (costSum !== null) costSum += c;
    } else if (c === null) {
      costSum = null;
    }
  };

  const failFatal = (err: StackError) => {
    if (fatalError) return;
    fatalError = err;
    stage = err.code === 'cancelled' ? 'cancelled' : 'error';
    controller.abort();
    emit();
  };

  const pumpClassifyQueue = () => {
    while (!controller.signal.aborted && activeClassifyCount < modelConcurrency && queuedBatches.length > 0) {
      const batch = queuedBatches.shift()!;
      activeClassifyCount += 1;
      classifyCalls += 1;
      if (classifyStart === null) classifyStart = now();
      const promise = (async () => {
        try {
          const outcome = await classifyBatch(batch.pages, controller.signal);
          if (controller.signal.aborted) return;
          if (!outcome.ok) {
            if (outcome.code === 'rate_limited') failFatal(makeRateLimitedStackError());
            else if (outcome.code === 'live_disabled') failFatal(makeLiveDisabledStackError());
            else if (outcome.code === 'cancelled') failFatal(makeCancelledError());
            else if (batch.attempt < 2) {
              // One failed batch must not sink the stack: retry it once, then
              // leave its pages unclassified so they are flagged for review.
              queuedBatches.push({ ...batch, attempt: batch.attempt + 1 });
            } else {
              classifyFailures += 1;
            }
            return;
          }
          if (outcome.response.meta.routed_model) modelSet.add(outcome.response.meta.routed_model);
          recordCost(outcome.response.meta.cost_usd);
          for (const cls of outcome.response.pages) {
            if (batch.own.has(cls.index)) classifications[cls.index] = cls;
          }
          classifyMs = classifyStart !== null ? Math.max(0, Math.round(now() - classifyStart)) : classifyMs;
          emit();
        } catch (err) {
          if (isAbortError(err, controller.signal)) return;
          classifyFailures += 1;
        } finally {
          activeClassifyCount -= 1;
          pumpClassifyQueue();
        }
      })();
      inFlightClassify.add(promise);
      void promise.finally(() => inFlightClassify.delete(promise));
    }
  };

  const enqueuePageForClassify = (page: StackReadPage) => {
    pendingClassifyPages.push({ index: page.index, text: page.text });
    pendingClassifyPages.sort((a, b) => a.index - b.index);
    // Flush only contiguous runs of `batchSize` pages while reading so adjacent
    // pages stay together for `continues_previous`; remaining pages flush at read end.
    while (pendingClassifyPages.length >= batchSize) {
      let contiguous = true;
      for (let i = 1; i < batchSize; i++) {
        if (pendingClassifyPages[i].index !== pendingClassifyPages[i - 1].index + 1) {
          contiguous = false;
          break;
        }
      }
      if (!contiguous) break;
      queuedBatches.push(makeBatch(pendingClassifyPages.splice(0, batchSize)));
      pumpClassifyQueue();
    }
  };

  const flushRemainingClassify = () => {
    pendingClassifyPages.sort((a, b) => a.index - b.index);
    while (pendingClassifyPages.length > 0) {
      queuedBatches.push(makeBatch(pendingClassifyPages.splice(0, batchSize)));
    }
    pumpClassifyQueue();
  };

  const waitForAllClassify = async () => {
    while (inFlightClassify.size > 0 || (queuedBatches.length > 0 && !controller.signal.aborted)) {
      pumpClassifyQueue();
      if (inFlightClassify.size > 0) {
        await Promise.all(Array.from(inFlightClassify));
      }
    }
  };

  try {
    emit();
    const readStart = now();
    const readOpts: BrowserStackReadOptions = {
      signal: controller.signal,
      ocrConcurrency,
      onTotalPages: (total) => {
        totalPages = total;
        emit();
      },
      onPageRead: (page) => {
        pagesByIndex.set(page.index, page);
        readMs = Math.max(0, Math.round(now() - readStart));
        emit();
        enqueuePageForClassify(page);
      },
    };

    let readPages: StackReadPage[];
    if (input.kind === 'text') {
      // Pasted text needs no reading: it is cut into page-sized parts.
      readPages = splitTextIntoPages(input.text);
      if (readPages.length === 0) {
        failFatal({ code: 'invalid_file', message: 'There is no text to read.', recovery: ['Paste the text of the letter or document.'] });
        return snapshot();
      }
      // Refuse an over-long paste before any page is queued for the model.
      if (readPages.length > STACK_MAX_PDF_PAGES) {
        failFatal({
          code: 'text_too_long',
          actual: readPages.length,
          limit: STACK_MAX_PDF_PAGES,
          message: `This text is about ${readPages.length} pages long. Owly reads up to ${STACK_MAX_PDF_PAGES} pages of pasted text.`,
          recovery: ['Paste it in shorter parts and try again.'],
        });
        return snapshot();
      }
      readOpts.onTotalPages?.(readPages.length);
      for (const page of readPages) readOpts.onPageRead?.(page);
    } else {
      readPages =
        input.kind === 'pdf'
          ? await readPdf(input.file, readOpts)
          : await readImages(input.files, readOpts);
    }

    // Ensure every returned page is indexed even if a custom test seam didn't call onPageRead.
    for (const page of readPages) {
      if (!pagesByIndex.has(page.index)) {
        pagesByIndex.set(page.index, page);
        enqueuePageForClassify(page);
      }
    }
    if (totalPages === 0) totalPages = pagesByIndex.size;
    if (totalPages > STACK_MAX_PDF_PAGES) {
      failFatal(makeCapStackError('too_many_pdf_pages', totalPages, STACK_MAX_PDF_PAGES));
      return snapshot();
    }
    readMs = Math.max(0, Math.round(now() - readStart));

    if (controller.signal.aborted || fatalError) {
      if (!fatalError) {
        stage = 'cancelled';
        fatalError = makeCancelledError();
      }
      emit();
      return snapshot();
    }

    // Finish any remaining classify batches.
    stage = 'classifying';
    emit();
    flushRemainingClassify();
    await waitForAllClassify();
    if (classifyStart !== null) classifyMs = Math.max(0, Math.round(now() - classifyStart));
    if (!fatalError && classifyFailures > 0 && Object.keys(classifications).length === 0) {
      failFatal({
        code: 'classify_failed',
        message: 'Owly could not triage these pages right now. Nothing was guessed.',
        recovery: ['Try again in a moment.', 'Or drop a single letter instead.'],
      });
    }

    if (controller.signal.aborted || fatalError) {
      if (!fatalError) {
        stage = 'cancelled';
        fatalError = makeCancelledError();
      }
      emit();
      return snapshot();
    }

    // Group pages into letters. Never silently downgrade a missing classification to irrelevant.
    const classifiedInputs = Array.from(pagesByIndex.values())
      .sort((a, b) => a.index - b.index)
      .map((page) => ({
        index: page.index,
        label: page.label,
        text: page.text,
        classification: unreadablePhoto(page)
          ? {
              index: page.index,
              kind: 'informational' as const,
              language: 'other' as const,
              why: 'Owly could not read any text on this photo. Check it yourself or retake it.',
              continues_previous: false,
            }
          : classifications[page.index] ?? {
              index: page.index,
              kind: 'deadline_or_action' as const,
              language: 'other' as const,
              why: 'Could not triage this page automatically; flagged for review.',
              continues_previous: false,
            },
      }));

    const grouped = groupClassifiedPages(classifiedInputs);
    informational = grouped.informational;
    irrelevant = grouped.irrelevant;

    actionable = grouped.actionable.map((group, idx) => ({
      group,
      status: idx < STACK_MAX_ACTIONABLE ? 'pending' : 'skipped_cap',
      canCheckReceipt: false,
    }));

    // Every document gets a summary; documents that ask something of the reader
    // also get the full checked card. Jobs run in document order, most urgent first.
    const documents = [...grouped.actionable, ...grouped.informational];
    documents.forEach((group, i) => {
      summaries[group.id] = { status: i < STACK_MAX_SUMMARIZED ? 'pending' : 'skipped_cap' };
    });

    // A lone document opens straight onto its own checked page, so it gets
    // a checked card even when it is only for your records.
    records =
      documents.length === 1 && grouped.informational.length === 1
        ? [{ group: grouped.informational[0], status: 'pending', canCheckReceipt: false }]
        : [];

    type Job =
      | { kind: 'summary'; group: StackLetterGroup }
      | { kind: 'extract'; group: StackLetterGroup; list: StackLetterResult[]; idx: number };
    const jobs: Job[] = [];
    documents.forEach((group, i) => {
      if (i < STACK_MAX_SUMMARIZED) jobs.push({ kind: 'summary', group });
      for (const list of [actionable, records]) {
        const idx = list.findIndex((a) => a.group.id === group.id);
        if (idx >= 0 && list[idx].status === 'pending') jobs.push({ kind: 'extract', group, list, idx });
      }
    });

    if (jobs.length > 0) {
      stage = 'extracting';
      emit();
      const extractStart = now();

      await runBounded(jobs, modelConcurrency, controller.signal, async (job) => {
        if (controller.signal.aborted) return;

        if (job.kind === 'summary') {
          summaries[job.group.id] = { status: 'summarizing' };
          emit();
          const res = await summarizeDocument(groupPages(job.group), controller.signal);
          if (controller.signal.aborted) return;
          if (!res.ok) {
            if (res.code === 'cancelled') return;
            // Summaries are extra: a rate limit or a failed call costs this one
            // document its summary, never the pages already read and checked.
            summaries[job.group.id] = { status: 'failed' };
          } else {
            const { summary, meta } = res.response;
            if (meta.routed_model) modelSet.add(meta.routed_model);
            recordCost(meta.cost_usd);
            summaries[job.group.id] = { status: 'ready', summary };
          }
          extractMs = Math.max(0, Math.round(now() - extractStart));
          emit();
          return;
        }

        const { idx, group, list } = job;
        list[idx] = { ...list[idx], status: 'extracting' };
        emit();

        const res = await extractLetter(group, controller.signal);
        if (controller.signal.aborted) return;

        if (!res.ok) {
          if (res.code === 'rate_limited') return failFatal(makeRateLimitedStackError());
          if (res.code === 'live_disabled') return failFatal(makeLiveDisabledStackError());
          if (res.code === 'cancelled') return;
          list[idx] = { ...list[idx], status: 'failed' };
          extractMs = Math.max(0, Math.round(now() - extractStart));
          emit();
          return;
        }

        const extraction = res.result;
        if (extraction.origin?.routed_model) modelSet.add(extraction.origin.routed_model);
        if (extraction.verificationTelemetry?.extract_model) {
          modelSet.add(extraction.verificationTelemetry.extract_model);
        }
        if (extraction.verificationTelemetry?.skeptic_model) {
          modelSet.add(extraction.verificationTelemetry.skeptic_model);
        }
        recordCost(extraction.verificationTelemetry?.cost_usd ?? extraction.origin?.cost_usd);

        list[idx] = {
          ...list[idx],
          status: 'ready',
          extraction,
        };
        extractMs = Math.max(0, Math.round(now() - extractStart));
        emit();
      });

      extractMs = Math.max(0, Math.round(now() - extractStart));
    }

    if (controller.signal.aborted || fatalError) {
      if (!fatalError) {
        stage = 'cancelled';
        fatalError = makeCancelledError();
      }
      emit();
      return snapshot();
    }

    stage = 'done';
    emit();
    return snapshot();
  } catch (error) {
    if (error instanceof StackCapError) {
      failFatal(makeCapStackError(error.code, error.actual, error.limit));
      return snapshot();
    }
    if (isAbortError(error, controller.signal) || options.signal?.aborted) {
      if (!fatalError) {
        stage = 'cancelled';
        fatalError = makeCancelledError();
        emit();
      }
      return snapshot();
    }
    failFatal({
      code: 'read_failed',
      message: 'This file could not be read in your browser. Nothing was guessed.',
      recovery: ['Check that the PDF is not password-protected or damaged.', 'Or drop clear JPEG/PNG photos instead.'],
    });
    return snapshot();
  } finally {
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * The document to open straight away: the stack held exactly one document
 * and its checked card is ready. A likely scam or a hostile page stays on the
 * overview, where the warning leads.
 */
export function documentToOpen(snapshot: StackProgressSnapshot): StackLetterResult | null {
  if (snapshot.stage !== 'done') return null;
  if (snapshot.actionable.length + snapshot.informational.length !== 1) return null;
  const letter = snapshot.actionable[0] ?? snapshot.records[0];
  if (!letter || letter.status !== 'ready' || letter.extraction?.kind !== 'card') return null;
  if (letter.group.injectionDetected || isHostileExtraction(letter.extraction)) return null;
  // Without a finished summary its scam check never ran: stay on the overview.
  const summary = snapshot.summaries[letter.group.id];
  if (summary?.status !== 'ready' || !summary.summary || summary.summary.injection_detected || summary.summary.risk.level === 'scam') return null;
  return letter;
}
