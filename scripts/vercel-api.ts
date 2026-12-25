/**
 * Hosted live reading on Vercel (meetowly.com).
 *
 * Wraps the same request handler the local live server uses
 * (scripts/live-server.ts), so the hosted site reads letters exactly as a local
 * live run does. Photos are read in the visitor's browser (Tesseract) and
 * arrive as text plus line boxes; the macOS Vision helper stays local-only.
 *
 * Environment:
 *   ANTHROPIC_API_KEY          required for live reading
 *   OWLY_LIVE=0                off switch: the site falls back to sample playback
 *   OWLY_RATE_PER_MIN          per-visitor requests per minute (default 120)
 *   OWLY_RATE_PER_DAY          per-visitor requests per day (default 2000)
 *   OWLY_VISITOR_USD_PER_DAY   per-visitor model spend per UTC day (default 0.05)
 *   OWLY_TOTAL_USD_PER_DAY     model spend for everyone per UTC day (default 1)
 *
 * A call's price is known only when it ends, so each visitor may have at most
 * MAX_IN_FLIGHT requests running, and running requests are held against the
 * overall budget at RESERVED_USD each.
 *
 * Limits live in memory, per function instance (no shared store): they stop
 * runaway loops and casual abuse, not a determined attacker. The monthly spend
 * limit set in the Anthropic Console is the hard cap.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { spendMeter } from './lib/model.ts';
import { createLiveServer } from './live-server.ts';

export const DEFAULT_RATE_PER_MIN = 120;
export const DEFAULT_RATE_PER_DAY = 2000;
export const DEFAULT_VISITOR_USD_PER_DAY = 0.05;
export const DEFAULT_TOTAL_USD_PER_DAY = 1;
/** The app itself sends at most 8 at once. */
export const MAX_IN_FLIGHT = 12;
/** The most one request can cost: three model calls that all use their full answer length. */
export const RESERVED_USD = 0.015;
export const ROUTES = new Set([
  '/api/health',
  '/api/extract',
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

/** One visitor per IPv4 address or IPv6 /64, the block a single connection is given. */
export function addressKey(address: string): string {
  const v4 = /(?:^|:)(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (v4) return v4[1];
  if (!address.includes(':')) return address;
  const [head, tail] = address.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const gap = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(gap).fill('0'), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

function visitor(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return addressKey(first || req.socket.remoteAddress || 'unknown');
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

const spent = { day: '', total: 0, visitors: new Map<string, number>() };

function dollars(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Today's spend, starting again at midnight UTC. */
function today(now: number) {
  const day = new Date(now).toISOString().slice(0, 10);
  if (spent.day !== day) {
    spent.day = day;
    spent.total = 0;
    spent.visitors.clear();
  }
  return spent;
}

const running = { total: 0, visitors: new Map<string, number>() };

function countRunning(id: string, change: 1 | -1) {
  running.total += change;
  const n = (running.visitors.get(id) ?? 0) + change;
  if (n > 0) running.visitors.set(id, n);
  else running.visitors.delete(id);
}

function overBudget(id: string, now: number): boolean {
  const s = today(now);
  return (
    s.total + running.total * RESERVED_USD >= dollars(process.env.OWLY_TOTAL_USD_PER_DAY, DEFAULT_TOTAL_USD_PER_DAY) ||
    (s.visitors.get(id) ?? 0) >= dollars(process.env.OWLY_VISITOR_USD_PER_DAY, DEFAULT_VISITOR_USD_PER_DAY)
  );
}

function recordSpend(id: string, usd: number) {
  const s = today(Date.now());
  s.total += usd;
  s.visitors.set(id, (s.visitors.get(id) ?? 0) + usd);
}

function json(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? '').split('?')[0];
  if (!ROUTES.has(path)) return json(res, 404, { error: 'not_found' });
  req.url = path; // the inner handler matches exact paths
  const off = process.env.OWLY_LIVE === '0' || !process.env.ANTHROPIC_API_KEY;
  if (path === '/api/health') {
    if (off) return json(res, 200, { live: false });
    return listener(req, res);
  }
  if (off) return json(res, 503, { error: 'live_disabled' });
  const id = visitor(req);
  if (overBudget(id, Date.now())) {
    return json(res, 429, { error: 'daily_limit' }, { 'retry-after': '3600' });
  }
  if ((running.visitors.get(id) ?? 0) >= MAX_IN_FLIGHT || overLimit(id, Date.now())) {
    return json(res, 429, { error: 'rate_limited' }, { 'retry-after': '60' });
  }
  countRunning(id, 1);
  // A request is over once its reply is closed and its model calls have ended:
  // hanging up early must not free the slot while calls still run.
  let calls = 0;
  let closed = false;
  let released = false;
  const release = () => {
    if (released || !closed || calls > 0) return;
    released = true;
    countRunning(id, -1);
  };
  res.once('close', () => {
    closed = true;
    release();
  });
  const meter = {
    started: () => { calls++; },
    ended: (usd: number) => {
      calls--;
      if (usd > 0) recordSpend(id, usd);
      release();
    },
  };
  return spendMeter.run(meter, () => listener(req, res));
}
