/**
 * Local live-reading proxy — issue #22.
 *
 * Holds FIREWORKS_API_KEY server-side and exposes two endpoints on
 * 127.0.0.1 only. The Vite dev server proxies `/api` here, so browser code
 * never sees the key.
 *
 *   GET  /api/health   → { live: boolean, model }
 *   POST /api/extract  { text } → ExtractionResult (same shape as fixtures),
 *                                  labeled origin.mode = 'live'
 *
 * Usage:  FIREWORKS_API_KEY=... node scripts/live-server.ts   (port 8787)
 * No key: the server still starts, /api/health reports live=false, and
 * /api/extract returns 503 so the UI falls back to an honest refusal.
 *
 * Privacy: letter text is held in memory for one request and sent only to
 * the Fireworks API. Logs contain metadata (latency, model, hash), never text.
 */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { intakePastedText } from '../src/web/src/lib/intake.ts';
import type { ExtractionResult, SourceDocument } from '../src/web/src/lib/types.ts';
import { DEFAULT_MODEL, MissingKeyError, extractLive } from './lib/live.ts';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = '127.0.0.1';
const MAX_CHARS = 20000;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function detectLanguage(text: string): SourceDocument['language'] {
  const greek = (text.match(/[Ͱ-Ͽ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (greek > latin) return 'el';
  if (latin > 0) return 'en';
  return 'other';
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
  const result = await extractLive(source);
  const final = result.attempts[result.attempts.length - 1];
  const origin = {
    mode: 'live' as const,
    routed_model: final?.routed_model ?? null,
    latency_ms: result.attempts.reduce((s, a) => s + a.latency_ms, 0),
    cost_usd: typeof final?.usage?.cost === 'number' ? final.usage.cost : null,
    trace_id: final?.trace_id ?? null,
    retries: Math.max(0, result.attempts.length - 1),
  };
  console.log(
    JSON.stringify({ at: new Date().toISOString(), event: 'extract', ok: result.ok, accepted: result.report?.accepted ?? null, sha256: result.document_sha256, ...origin }),
  );
  if (!result.ok || !result.card || !result.report) {
    return {
      status: 200,
      body: {
        kind: 'failure',
        failure: 'needs_human_review',
        source,
        message: result.failure_message ?? 'The reading service did not return a usable answer. Nothing was guessed.',
        recovery: ['Try again in a moment.', 'Or ask a person to read the deadline and amount with you.'],
        origin,
      },
    };
  }
  return { status: 200, body: { kind: 'card', card: result.card, source, report: result.report, origin } };
}

export function createLiveServer() {
  return createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/api/health') {
        send(res, 200, { live: Boolean(process.env.FIREWORKS_API_KEY), model: DEFAULT_MODEL });
        return;
      }
      if (req.method === 'POST' && req.url === '/api/extract') {
        let raw: string;
        try {
          raw = await readBody(req, MAX_CHARS * 4 + 1024);
        } catch {
          send(res, 413, { error: 'too_large' });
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
      send(res, 404, { error: 'not_found' });
    } catch (error) {
      if (error instanceof MissingKeyError) {
        send(res, 503, { error: 'live_disabled' });
        return;
      }
      console.error(JSON.stringify({ event: 'error', message: error instanceof Error ? error.message : String(error) }));
      send(res, 500, { error: 'internal' });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createLiveServer().listen(PORT, HOST, () => {
    const live = Boolean(process.env.FIREWORKS_API_KEY);
    console.log(`PlainPaper live proxy on http://${HOST}:${PORT} — live reading ${live ? 'ON' : 'OFF (no FIREWORKS_API_KEY)'}, model=${DEFAULT_MODEL}`);
  });
}
