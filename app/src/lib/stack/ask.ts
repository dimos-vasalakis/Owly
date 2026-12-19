/**
 * Ask your papers: one question about a pile Owly has read, answered in a
 * few sentences that each cite a page and a quote printed on it.
 *
 * Shared by the browser and the server (`scripts/lib/stack-ask.ts`):
 * - `groundAskSentences` is the trust gate. A sentence is kept only when its
 *   quote is printed on its page and every figure, date and month it states
 *   is printed in that quote. Anything else is dropped, never shown.
 * - `selectAskPages` decides which pages a question sends.
 * - `locateQuote` gives the exact character span the browser highlights.
 */
import { findDatesInText, findFactEvidence, monthNumber, MIN_FINDING_EVIDENCE_CHARS } from '../verify.ts';
import { foldAccents } from '../text-fold.ts';
import type { VerifiedSpan } from '../types.ts';
import {
  STACK_ASK_ENDPOINT,
  STACK_ASK_MAX_CHARS,
  STACK_ASK_MAX_SENTENCES,
  truncatePageForClassify,
} from './types.ts';
import type {
  StackAskRequest,
  StackAskResponse,
  StackAskSentence,
  StackClassifyPageInput,
  StackProgressSnapshot,
} from './types.ts';
import { isHostileExtraction } from './handoff.ts';

const MAX_SENTENCE_CHARS = 240;
const MAX_QUOTE_CHARS = 300;

/* ------------------------------------------------------------------------- */
/* Quotes                                                                    */
/* ------------------------------------------------------------------------- */

/**
 * The exact span of `quote` in `pageText`, or null. Short quotes count only
 * when they are a whole printed line, so "2" or "the" never anchors a claim.
 */
export function locateQuote(pageText: string, quote: string): VerifiedSpan | null {
  const status = findFactEvidence({ text: pageText, label: '', language: 'other' }, quote, MIN_FINDING_EVIDENCE_CHARS);
  return status.kind === 'verified' ? status.span : null;
}

/* ------------------------------------------------------------------------- */
/* Figures, dates and months                                                 */
/* ------------------------------------------------------------------------- */

/** Numeric value of a printed figure: "1,100.00", "1.100,00" and "1100" are all 1100. */
function figureValue(token: string): number {
  const seps = token.match(/[.,]/g) ?? [];
  if (seps.length === 0) return Number(token);
  const last = Math.max(token.lastIndexOf('.'), token.lastIndexOf(','));
  const kinds = new Set(seps);
  let normalized: string;
  if (kinds.size === 2) {
    // Both kinds: the last one is the decimal mark.
    normalized = token.slice(0, last).replace(/[.,]/g, '') + '.' + token.slice(last + 1);
  } else if (seps.length > 1 || /^\d{1,3}[.,]\d{3}$/.test(token)) {
    // One kind used repeatedly, or a single group of three ("1,100"): thousands.
    normalized = token.replace(/[.,]/g, '');
  } else {
    normalized = token.replace(',', '.');
  }
  return Number(normalized);
}

function figures(text: string): number[] {
  return [...text.matchAll(/\d[\d.,]*\d|\d/g)].map((m) => figureValue(m[0])).filter(Number.isFinite);
}

const MONTH_NEIGHBOUR_SKIP = new Set(['st', 'nd', 'rd', 'th', 'de', 'del', 'of', 'the', 'η', 'ης']);

/**
 * Months named next to a number ("1 Mar", "March 1st", "1 de marzo"). A month
 * word on its own ("you may cancel") is not a date and is ignored.
 */
function monthsBesideNumbers(text: string): Set<number> {
  const tokens = [...foldAccents(text.toLowerCase()).matchAll(/\p{L}+|\d+/gu)].map((m) => m[0]);
  const isNumber = (t: string | undefined) => t !== undefined && /^\d+$/.test(t);
  const neighbour = (from: number, step: number) => {
    let i = from + step;
    while (i >= 0 && i < tokens.length && MONTH_NEIGHBOUR_SKIP.has(tokens[i])) i += step;
    return tokens[i];
  };
  const out = new Set<number>();
  tokens.forEach((token, i) => {
    const month = /^\p{L}+$/u.test(token) ? monthNumber(token) : undefined;
    if (month && (isNumber(neighbour(i, -1)) || isNumber(neighbour(i, 1)))) out.add(month);
  });
  return out;
}

/**
 * True when every figure, date and month the sentence states is printed in
 * the quote. A computed figure ("74.40 more than last year"), a different day
 * or a different month makes it false.
 */
export function numbersBackedByQuote(sentence: string, quote: string): boolean {
  const quoteDates = findDatesInText(quote).map((d) => d.iso);
  let rest = sentence;
  for (const date of findDatesInText(sentence)) {
    if (!quoteDates.includes(date.iso)) return false;
    rest = rest.split(date.text).join(' ');
  }
  const quoteMonths = monthsBesideNumbers(quote);
  for (const iso of quoteDates) quoteMonths.add(Number(iso.slice(5, 7)));
  for (const month of monthsBesideNumbers(rest)) {
    if (!quoteMonths.has(month)) return false;
  }
  const printed = new Set(figures(quote));
  return figures(rest).every((n) => printed.has(n));
}

/* ------------------------------------------------------------------------- */
/* Grounding                                                                 */
/* ------------------------------------------------------------------------- */

/**
 * Keep only sentences whose quote is printed on the cited page (or on exactly
 * one other page sent, which then becomes their page) and whose figures are
 * printed in that quote. At most `STACK_ASK_MAX_SENTENCES` survive.
 */
export function groundAskSentences(
  raw: unknown,
  pages: readonly StackClassifyPageInput[],
): { sentences: StackAskSentence[]; dropped: number } {
  const list = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as { sentences?: unknown }).sentences : undefined;
  if (!Array.isArray(list)) return { sentences: [], dropped: 0 };
  const sentences: StackAskSentence[] = [];
  let dropped = 0;
  for (const item of list) {
    const grounded = groundOne(item, pages);
    if (grounded && sentences.length < STACK_ASK_MAX_SENTENCES) sentences.push(grounded);
    else dropped++;
  }
  return { sentences, dropped };
}

function groundOne(item: unknown, pages: readonly StackClassifyPageInput[]): StackAskSentence | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const rec = item as Record<string, unknown>;
  if (typeof rec.text !== 'string' || typeof rec.quote !== 'string' || typeof rec.page !== 'number') return null;
  const text = rec.text.replace(/\s+/g, ' ').trim();
  const quote = rec.quote.trim();
  if (!text || text.length > MAX_SENTENCE_CHARS || !quote || quote.length > MAX_QUOTE_CHARS) return null;

  const cited = pages.find((p) => p.index === rec.page);
  let page = cited;
  let span = cited ? locateQuote(cited.text, quote) : null;
  if (!span) {
    const elsewhere = pages
      .filter((p) => p !== cited)
      .map((p) => ({ p, span: locateQuote(p.text, quote) }))
      .filter((hit) => hit.span !== null);
    if (elsewhere.length !== 1) return null;
    page = elsewhere[0].p;
    span = elsewhere[0].span;
  }
  if (!page || !span || !numbersBackedByQuote(text, span.excerpt)) return null;
  return { text, page: page.index, quote: span.excerpt };
}

/* ------------------------------------------------------------------------- */
/* Which pages a question sends                                              */
/* ------------------------------------------------------------------------- */

export interface AskCandidatePage {
  index: number;
  text: string;
  /** The page's one-line summary and its document's title, for matching only. */
  hint: string;
}

/**
 * The pages a question may use, with their hints. Pages of a likely scam, or of
 * a document with printed instructions to the AI, are left out (the same rule
 * as the scam banner); `leftOut` counts those with text, for the answer footer.
 */
export function askCandidates(snapshot: StackProgressSnapshot): { candidates: AskCandidatePage[]; leftOut: number } {
  const letters = [...snapshot.actionable, ...snapshot.records];
  const groups = [...snapshot.actionable.map((a) => a.group), ...snapshot.informational];
  const blocked = new Set<number>();
  const hints = new Map<number, string>();
  for (const g of groups) {
    const doc = snapshot.summaries[g.id]?.summary;
    const letter = letters.find((l) => l.group.id === g.id);
    if (g.injectionDetected || doc?.injection_detected || doc?.risk.level === 'scam' || isHostileExtraction(letter?.extraction)) {
      for (const p of g.pages) blocked.add(p);
      continue;
    }
    for (const p of g.pages) {
      const line = doc?.pages.find((x) => x.index === p)?.summary ?? '';
      hints.set(p, [doc?.title ?? g.why, line].filter(Boolean).join(' · '));
    }
  }
  const withText = snapshot.pages.filter((p) => p.text.trim().length > 0);
  return {
    candidates: withText.filter((p) => !blocked.has(p.index)).map((p) => ({ index: p.index, text: p.text, hint: hints.get(p.index) ?? '' })),
    leftOut: withText.filter((p) => blocked.has(p.index)).length,
  };
}

const STOP_WORDS = new Set([
  'what', 'when', 'where', 'which', 'who', 'whom', 'why', 'how', 'does', 'did', 'the', 'and', 'for', 'are', 'was',
  'can', 'will', 'have', 'has', 'with', 'about', 'this', 'that', 'from', 'your', 'you', 'much', 'many', 'any',
  'anything', 'there', 'need', 'should', 'would', 'could', 'into', 'than', 'then', 'them', 'they', 'mine',
  'que', 'cuando', 'donde', 'como', 'cual', 'cuanto', 'mis', 'los', 'las', 'del', 'por', 'para', 'una', 'uno', 'con',
  'ποτε', 'ποσο', 'ποσα', 'που', 'πως', 'μου', 'και', 'την', 'της', 'του', 'των', 'στο', 'στη', 'στην', 'για', 'απο',
]);

function questionTerms(question: string): string[] {
  const words = foldAccents(question.toLowerCase()).match(/[\p{L}\p{N}]+/gu) ?? [];
  const stems = words.filter((w) => w.length >= 3 && !STOP_WORDS.has(w)).map((w) => (w.length > 5 ? w.slice(0, 5) : w));
  return [...new Set(stems)];
}

/**
 * Pages to send with a question, in page order. A pile within the budget goes
 * whole; a longer one keeps the pages sharing the most words with the
 * question (page text plus its hint), then fills the rest of the budget.
 */
export function selectAskPages(
  question: string,
  candidates: readonly AskCandidatePage[],
  budget = STACK_ASK_MAX_CHARS,
): StackClassifyPageInput[] {
  const pages = candidates.map((c) => ({ ...c, text: truncatePageForClassify(c.text) }));
  const total = pages.reduce((n, p) => n + p.text.length, 0);
  let chosen = pages;
  if (total > budget) {
    const terms = questionTerms(question);
    const scored = pages.map((p) => {
      const hay = foldAccents(`${p.text}\n${p.hint}`.toLowerCase());
      return { p, score: terms.filter((t) => hay.includes(t)).length };
    });
    scored.sort((a, b) => b.score - a.score || a.p.index - b.p.index);
    chosen = [];
    let used = 0;
    for (const { p } of scored) {
      if (used + p.text.length > budget) continue;
      chosen.push(p);
      used += p.text.length;
    }
  }
  return [...chosen].sort((a, b) => a.index - b.index).map((p) => ({ index: p.index, text: p.text }));
}

/* ------------------------------------------------------------------------- */
/* Response shape and client                                                 */
/* ------------------------------------------------------------------------- */

export function isStackAskResponse(body: unknown): body is StackAskResponse {
  if (!body || typeof body !== 'object') return false;
  const b = body as Partial<StackAskResponse>;
  return (
    Array.isArray(b.sentences) &&
    b.sentences.every(
      (s) => s && typeof s.text === 'string' && typeof s.quote === 'string' && typeof s.page === 'number',
    ) &&
    typeof b.dropped === 'number' &&
    typeof b.skipped_pages === 'number' &&
    !!b.meta &&
    typeof b.meta === 'object' &&
    typeof b.meta.latency_ms === 'number'
  );
}

export type AskOutcome =
  | { ok: true; response: StackAskResponse }
  | { ok: false; code: 'rate_limited' | 'live_disabled' | 'failed' | 'cancelled' };

export type AskFn = (request: StackAskRequest, signal?: AbortSignal) => Promise<AskOutcome>;

export function createFetchAsk(fetchImpl: typeof fetch = fetch): AskFn {
  return async (request, signal) => {
    let res: Response;
    try {
      res = await fetchImpl(STACK_ASK_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(request),
        signal,
      });
    } catch {
      return { ok: false, code: signal?.aborted ? 'cancelled' : 'failed' };
    }
    if (res.status === 429) return { ok: false, code: 'rate_limited' };
    if (res.status === 503) return { ok: false, code: 'live_disabled' };
    if (!res.ok) return { ok: false, code: 'failed' };
    try {
      const body: unknown = await res.json();
      return isStackAskResponse(body) ? { ok: true, response: body } : { ok: false, code: 'failed' };
    } catch {
      return { ok: false, code: signal?.aborted ? 'cancelled' : 'failed' };
    }
  };
}
