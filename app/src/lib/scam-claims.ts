/**
 * Scam safe mode: what a likely scam asks for, and where its warning reasons
 * are printed on the page.
 *
 * Plain code, no model. Every value shown here is printed inside the line it
 * is linked to, so the panel never presents a sender, amount or date the page
 * does not carry. They are shown as claims, never as checked facts.
 */
import type { ActionCard, SourceDocument, VerificationReport, VerifiedSpan } from './types.ts';
import {
  MIN_CARD_EVIDENCE_CHARS,
  MIN_FINDING_EVIDENCE_CHARS,
  datePrintedIn,
  findFactEvidence,
  findPrintedQuote,
  moneyPrintedIn,
} from './verify.ts';

export type ScamClaimKind = 'sender' | 'amount' | 'deadline';

export interface ScamClaim {
  id: string;
  kind: ScamClaimKind;
  /** The model's own label for an amount; null for sender and deadline (the UI names those). */
  label: string | null;
  /** Sender name or amount as read; the ISO date for a deadline. */
  value: string;
  /** Screen-reader target, e.g. "the claimed sender". */
  sr: string;
  span: VerifiedSpan;
}

/** Shortest sender name that can be matched inside its line. */
const MIN_SENDER_CHARS = 2;

/**
 * Claims are read only from a page the model could read cleanly and that does
 * not contradict itself, as for the photo gate. A blurry or conflicting page
 * shows none.
 */
export function scamClaimsAllowed(card: ActionCard, report?: Pick<VerificationReport, 'failure_state'> | null): boolean {
  return card.failure_state === 'none' && report?.failure_state !== 'conflicting_information';
}

/** The printed line behind a claim, or null when it is missing or too short to locate. */
function claimLine(source: SourceDocument, quote: string | null): VerifiedSpan | null {
  const status = findFactEvidence(source, quote, MIN_CARD_EVIDENCE_CHARS);
  return status.kind === 'verified' ? status.span : null;
}

/**
 * Who the letter claims to be from, the money it asks for and the deadline it
 * demands. A claim is kept only when its line is printed on the page and its
 * value is printed inside that line.
 */
export function scamClaims(card: ActionCard, source: SourceDocument): ScamClaim[] {
  const claims: ScamClaim[] = [];

  const sender = card.sender.name?.trim();
  const senderLine = sender ? claimLine(source, card.sender.evidence) : null;
  if (sender && senderLine && findPrintedQuote(senderLine.excerpt, sender, MIN_SENDER_CHARS)) {
    claims.push({ id: 'claim-sender', kind: 'sender', label: null, value: sender, sr: 'the claimed sender', span: senderLine });
  }

  card.amounts.forEach((amount, i) => {
    const value = amount.value?.trim();
    const line = value ? claimLine(source, amount.evidence) : null;
    if (!value || !line || !moneyPrintedIn(value, line.excerpt)) return;
    const label = amount.label?.trim() || null;
    claims.push({ id: `claim-amount-${i}`, kind: 'amount', label, value, sr: label ? label.toLowerCase() : 'the amount it asks for', span: line });
  });

  const date = card.deadline.date;
  const dateLine = date ? claimLine(source, card.deadline.evidence) : null;
  if (date && dateLine && datePrintedIn(date, dateLine.excerpt)) {
    claims.push({ id: 'claim-deadline', kind: 'deadline', label: null, value: date, sr: 'the deadline it demands', span: dateLine });
  }

  return claims;
}

/**
 * Where each warning reason is printed, matched with the same rule the server
 * used to keep its quote. Reasons without a quote, or whose quote is not on
 * this page, are left out.
 */
export function scamReasonSpans(
  reasons: ReadonlyArray<{ text: string; quote: string | null }>,
  source: SourceDocument,
): Array<{ index: number; span: VerifiedSpan }> {
  const out: Array<{ index: number; span: VerifiedSpan }> = [];
  reasons.forEach((r, index) => {
    const span = findPrintedQuote(source.text, r.quote, MIN_FINDING_EVIDENCE_CHARS);
    if (span) out.push({ index, span });
  });
  return out;
}
