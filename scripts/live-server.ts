/**
 * Local live-reading proxy — issue #22 plus the judge-demo photo lane.
 *
 * Holds FIREWORKS_API_KEY server-side and exposes endpoints on 127.0.0.1 only.
 * The Vite dev server proxies `/api` here, so browser code never sees the key.
 *
 *   GET  /api/health   → { live: boolean, model }
 *   POST /api/extract  { text } → ExtractionResult (same shape as fixtures),
 *                                  labeled origin.mode = 'live'
 *   POST /api/photo    image/jpeg|image/png bytes
 *                      → { result: ExtractionResult, photo?: PhotoWire }
 *
 * Usage:  FIREWORKS_API_KEY=... node scripts/live-server.ts   (port 8787)
 * No key: the server still starts, /api/health reports live=false, and live
 * endpoints return 503 so the UI falls back to an honest refusal.
 *
 * Privacy: letter text and photos are held in memory (and a private temp file
 * for the local OCR helper) for one request. Logs contain sanitized metadata
 * only: no document text, hashes, trace IDs, filenames, or image bytes.
 */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { intakePastedText } from '../src/web/src/lib/intake.ts';
import type { ExtractionResult, RunOrigin, SourceDocument } from '../src/web/src/lib/types.ts';
import { DEFAULT_MODEL, MissingKeyError, extractLive } from './lib/live.ts';
import {
  MAX_PHOTO_BYTES,
  emptyFileFailure,
  normalizePhotoMime,
  ocrPhotoBuffer,
  requestTooLargeFailure,
  unsupportedPhotoFailure,
} from './lib/photo-ocr.ts';
import type { OcrPhotoOptions, PhotoOcrFailure, PhotoOcrFn } from './lib/photo-ocr.ts';

const PORT = Number(process.env.PORT ?? 8787);
export const LIVE_HOST = '127.0.0.1';
const MAX_CHARS = 20000;

class RequestTooLargeError extends Error {}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function sendAndClose(res: ServerResponse, status: number, body: unknown): void {
  // `connection: close` ends the socket after the response is delivered. Do
  // not call socket.destroy() here: a client still uploading would receive a
  // reset instead of the actionable JSON error.
  send(res, status, body, { connection: 'close' });
}

function readBuffer(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let size = 0;
    let done = false;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(new RequestTooLargeError());
        req.pause();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('error', (error) => {
      if (done) return;
      done = true;
      reject(error);
    });
  });
}

function detectLanguage(text: string): SourceDocument['language'] {
  const greek = (text.match(/[Ͱ-Ͽ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (greek > latin) return 'el';
  if (latin > 0) return 'en';
  return 'other';
}

export function photoFailureResult(failure: PhotoOcrFailure): ExtractionResult {
  return {
    kind: 'failure',
    failure: failure.code === 'tool_unavailable' ? 'needs_human_review' : 'needs_better_scan',
    source: null,
    message: failure.message,
    recovery: failure.recovery,
    origin: { mode: 'none' },
  };
}

function logExtraction(
  event: 'extract' | 'photo',
  ok: boolean,
  report: { accepted: boolean } | null,
  origin: RunOrigin,
): void {
  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      event,
      ok,
      accepted: report?.accepted ?? null,
      mode: origin.mode,
      routed_model: origin.routed_model ?? null,
      latency_ms: origin.latency_ms ?? null,
      cost_usd: origin.cost_usd ?? null,
      retries: origin.retries ?? 0,
    }),
  );
}

function logPhotoReject(code: string): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), event: 'photo', ok: false, outcome: code }));
}

async function runExtraction(source: SourceDocument, event: 'extract' | 'photo'): Promise<ExtractionResult> {
  // Agent 2's contact-check lane enables the photo prompt and checkedContact
  // only when checkContact is true. The base live client ignores this extra
  // option until that lane lands.
  const liveOpts =
    event === 'photo'
      ? ({ checkContact: true } as unknown as Parameters<typeof extractLive>[1])
      : undefined;
  const result = await extractLive(source, liveOpts);
  const final = result.attempts[result.attempts.length - 1];
  const origin: RunOrigin = {
    mode: 'live',
    routed_model: final?.routed_model ?? null,
    latency_ms: result.attempts.reduce((s, a) => s + a.latency_ms, 0),
    cost_usd: typeof final?.usage?.cost === 'number' ? final.usage.cost : null,
    trace_id: final?.trace_id ?? null,
    retries: Math.max(0, result.attempts.length - 1),
  };
  logExtraction(event, result.ok, result.report, origin);
  if (!result.ok || !result.card || !result.report) {
    return {
      kind: 'failure',
      failure: 'needs_human_review',
      source,
      message: result.failure_message ?? 'The reading service did not return a usable answer. Nothing was guessed.',
      recovery: ['Try again in a moment.', 'Or ask a person to read the deadline and amount with you.'],
      origin,
    };
  }
  // Forward Agent 2's optional checkedContact unchanged without widening the
  // frozen v1 export shape or editing types.ts.
  const extra = result as typeof result & { checkedContact?: unknown; contact?: unknown };
  return {
    kind: 'card',
    card: result.card,
    source,
    report: result.report,
    origin,
    ...(extra.checkedContact !== undefined ? { checkedContact: extra.checkedContact } : {}),
    ...(extra.contact !== undefined ? { contact: extra.contact } : {}),
  } as ExtractionResult;
}

export async function handleExtract(text: string): Promise<{ status: number; body: ExtractionResult | { error: string } }> {
  if (!process.env.FIREWORKS_API_KEY) return { status: 503, body: { error: 'live_disabled' } };
  if (text.length > MAX_CHARS) {
    return {
      status: 200,
      body: {
        kind: 'failure',
        failure: 'needs_human_review',
        source: null,
        message: `This letter is longer than ${MAX_CHARS.toLocaleString('en')} characters. This prototype reads one letter of a few pages at most.`,
        recovery: ['Paste only the page with the deadline and the amount.', 'Or ask a person to help with the long document.'],
        origin: { mode: 'none' },
      },
    };
  }
  const intake = intakePastedText(text);
  if (!intake.ok) {
    return {
      status: 200,
      body: { kind: 'failure', failure: 'needs_better_scan', source: null, message: intake.message, recovery: intake.recovery, origin: { mode: 'none' } },
    };
  }
  const source: SourceDocument = { text, label: 'Your pasted letter', language: detectLanguage(text) };
  return { status: 200, body: await runExtraction(source, 'extract') };
}

export interface HandlePhotoOptions {
  ocr?: PhotoOcrFn;
  timeoutMs?: number;
  tmpDir?: string;
  helper?: OcrPhotoOptions['helper'];
}

export async function handlePhoto(
  buffer: Buffer,
  contentType: string | undefined,
  opts: HandlePhotoOptions = {},
): Promise<{ status: number; body: unknown }> {
  if (!process.env.FIREWORKS_API_KEY) return { status: 503, body: { error: 'live_disabled' } };

  const ocr = await ocrPhotoBuffer(buffer, contentType, {
    ocr: opts.ocr,
    timeoutMs: opts.timeoutMs,
    tmpDir: opts.tmpDir,
    helper: opts.helper,
  });
  if (!ocr.ok) {
    logPhotoReject(ocr.code);
    return { status: ocr.httpStatus, body: { result: photoFailureResult(ocr) } };
  }

  if (ocr.text.length > MAX_CHARS) {
    logPhotoReject('text_too_long');
    return {
      status: 200,
      body: {
        result: photoFailureResult({
          ok: false,
          code: 'text_too_long',
          message: `The text detected in this photo is longer than ${MAX_CHARS.toLocaleString('en')} characters. PlainPaper reads one letter of a few pages at most.`,
          recovery: [
            'Take a photo of only the page with the deadline and amount.',
            'Or paste only the important part of the letter.',
          ],
          httpStatus: 200,
        }),
      },
    };
  }

  const source: SourceDocument = {
    text: ocr.text,
    label: 'Your photo of a letter',
    language: detectLanguage(ocr.text),
  };
  const result = await runExtraction(source, 'photo');
  if (result.kind !== 'card') return { status: 200, body: { result } };
  return {
    status: 200,
    body: {
      result,
      photo: {
        image_base64: ocr.imageBase64,
        mime_type: 'image/png',
        width: ocr.width,
        height: ocr.height,
        lines: ocr.lines,
      },
    },
  };
}

export interface LiveServerOptions {
  photoOcr?: PhotoOcrFn;
  photoTimeoutMs?: number;
  photoTmpDir?: string;
}

export function createLiveServer(opts: LiveServerOptions = {}) {
  return createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/api/health') {
        send(res, 200, { live: Boolean(process.env.FIREWORKS_API_KEY), model: DEFAULT_MODEL });
        return;
      }
      if (req.method === 'POST' && req.url === '/api/extract') {
        const textLimit = MAX_CHARS * 4 + 1024;
        const contentLength = Number(req.headers['content-length']);
        if (Number.isFinite(contentLength) && contentLength > textLimit) {
          sendAndClose(res, 413, { error: 'too_large' });
          return;
        }
        let raw: string;
        try {
          raw = (await readBuffer(req, textLimit)).toString('utf8');
        } catch (error) {
          if (error instanceof RequestTooLargeError) {
            sendAndClose(res, 413, { error: 'too_large' });
            return;
          }
          send(res, 400, { error: 'bad_request' });
          return;
        }
        let text: unknown;
        try {
          text = (JSON.parse(raw) as { text?: unknown }).text;
        } catch {
          send(res, 400, { error: 'bad_json' });
          return;
        }
        if (typeof text !== 'string') {
          send(res, 400, { error: 'text_required' });
          return;
        }
        const { status, body } = await handleExtract(text);
        send(res, status, body);
        return;
      }
      if (req.method === 'POST' && req.url === '/api/photo') {
        const contentLength = Number(req.headers['content-length']);
        if (Number.isFinite(contentLength) && contentLength > MAX_PHOTO_BYTES) {
          sendAndClose(res, 413, { result: photoFailureResult(requestTooLargeFailure()) });
          return;
        }
        const contentType = req.headers['content-type'];
        if (!normalizePhotoMime(contentType)) {
          sendAndClose(res, 415, { result: photoFailureResult(unsupportedPhotoFailure()) });
          return;
        }
        let buffer: Buffer;
        try {
          buffer = await readBuffer(req, MAX_PHOTO_BYTES);
        } catch (error) {
          if (error instanceof RequestTooLargeError) {
            sendAndClose(res, 413, { result: photoFailureResult(requestTooLargeFailure()) });
            return;
          }
          send(res, 400, { result: photoFailureResult(emptyFileFailure()) });
          return;
        }
        const { status, body } = await handlePhoto(buffer, contentType, {
          ocr: opts.photoOcr,
          timeoutMs: opts.photoTimeoutMs,
          tmpDir: opts.photoTmpDir,
        });
        send(res, status, body);
        return;
      }
      send(res, 404, { error: 'not_found' });
    } catch (error) {
      if (error instanceof MissingKeyError) {
        send(res, 503, { error: 'live_disabled' });
        return;
      }
      console.error(JSON.stringify({ event: 'error', name: error instanceof Error ? error.name : 'unknown' }));
      send(res, 500, { error: 'internal' });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createLiveServer().listen(PORT, LIVE_HOST, () => {
    const live = Boolean(process.env.FIREWORKS_API_KEY);
    console.log(`PlainPaper live proxy on http://${LIVE_HOST}:${PORT} — live reading ${live ? 'ON' : 'OFF (no FIREWORKS_API_KEY)'}, model=${DEFAULT_MODEL}`);
  });
}
