/**
 * Hosted live reading on Vercel (meetowly.com).
 *
 * Wraps the same request handler the local live server uses
 * (scripts/live-server.ts), so the hosted site reads letters exactly as a local
 * live run does. Photos are read in the visitor's browser (Tesseract) and
 * arrive as text plus line boxes; the macOS Vision helper stays local-only.
 *
 * Environment:
 *   FIREWORKS_API_KEY   required for live reading (Nexus Auto routing)
 *   OWLY_LIVE=0         off switch: the site falls back to sample playback
 *   OWLY_RATE_PER_MIN   per-visitor requests per minute (default 120)
 *   OWLY_RATE_PER_DAY   per-visitor requests per day (default 2000)
 *
 * Limits are per function instance (no shared store); they stop runaway loops
 * and casual abuse, not a determined attacker. The Fireworks key's own expiry
 * and spend settings are the hard backstop.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createLiveServer } from './live-server.ts';

export const DEFAULT_RATE_PER_MIN = 120;
export const DEFAULT_RATE_PER_DAY = 2000;
export const ROUTES = new Set([
  '/api/health',
  '/api/extract',
  '/api/translate-card',
  '/api/photo',
  '/api/case/read',
  '/api/stack/classify',
  '/api/stack/summarize',
  '/api/stack/ask',
]);
const PER_MIN = positive(process.env.OWLY_RATE_PER_MIN, DEFAULT_RATE_PER_MIN);
const PER_DAY = positive(process.env.OWLY_RATE_PER_DAY, DEFAULT_RATE_PER_DAY);

function positive(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

const listener = createLiveServer({ photoEnabled: false, browserOcr: true }).listeners('request')[0] as (
  req: IncomingMessage,
  res: ServerResponse,
) => void;

const hits = new Map<string, number[]>();

function visitor(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}

/** True when this visitor is over the per-minute or per-day limit. */
function overLimit(id: string, now: number): boolean {
  const day = 24 * 60 * 60 * 1000;
  const recent = (hits.get(id) ?? []).filter((t) => now - t < day);
  const lastMinute = recent.filter((t) => now - t < 60_000).length;
  if (lastMinute >= PER_MIN || recent.length >= PER_DAY) {
    hits.set(id, recent);
    return true;
  }
  recent.push(now);
  hits.set(id, recent);
  if (hits.size > 10_000) hits.clear();
  return false;
}

function json(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? '').split('?')[0];
  if (!ROUTES.has(path)) return json(res, 404, { error: 'not_found' });
  req.url = path; // the inner handler matches exact paths
  const off = process.env.OWLY_LIVE === '0' || !process.env.FIREWORKS_API_KEY;
  if (path === '/api/health') {
    if (off) return json(res, 200, { live: false });
    return listener(req, res);
  }
  if (off) return json(res, 503, { error: 'live_disabled' });
  if (overLimit(visitor(req), Date.now())) {
    return json(res, 429, { error: 'rate_limited' }, { 'retry-after': '60' });
  }
  return listener(req, res);
}
