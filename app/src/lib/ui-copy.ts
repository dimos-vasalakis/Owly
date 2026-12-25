/**
 * Fixed interface copy for the card.
 *
 * Deterministic and never model-written: the photo path must not show model
 * prose (it could repeat withheld values), so every sentence it shows comes
 * from this table. Dates are formatted from the locked ISO value.
 */
import type { TrapKind, Urgency } from './types.ts';

export interface UiCopy {
  facts: { deadline: string; appealBy: string; date: string; amount: string; phone: string; from: string };
  showOnLetter: string;
  showingOnLetter: string;
  notConfirmed: string;
  noDate: string;
  passed: string;
  relative: (days: number) => string;
  nextTitle: string;
  /** The bridge from a vetted notice to receipt triage. */
  alreadyPaid: { title: string; body: string; cta: string };
  pill: { checked: string; blocked: string; fullPage: string; person: string; conflict: string; warnings: string };
  phoneTrapTitle: string;
  conflictTitle: string;
  conflictSteps: string[];
  payCheckTitle: string;
  trapShort: Record<TrapKind, string>;
  moreTraps: (n: number) => string;
  fewerTraps: string;
  photoTitle: (date: string | null) => string;
  payTitle: (date: string) => string;
  photoSub: string;
  photoSteps: { open: string[]; payOpen: string[]; passed: string[]; none: string[] };
  blockedTitle: string;
  blockedInjectionSub: string;
  blockedTrapSub: string;
  blockedSteps: string[];
  /** Safe mode on a likely scam: what the page asks for, shown as claims, not facts. */
  scamClaims: { title: string; note: string; from: string; amount: string; deadline: string };
  warnings: string;
  phone: { printed: string; official: string; match: string; mismatch: string };
  urgency: Record<Urgency, string>;
  personCheck: string;
  more: string;
  moreTitles: { dont: string; ifNothing: string; signs: string; unconfirmed: string; ask: string; checks: string };
}

export const UI_COPY: UiCopy = {
  facts: { deadline: 'Deadline', appealBy: 'Appeal by', date: 'Date', amount: 'Amount', phone: 'Printed phone', from: 'From' },
  showOnLetter: 'Show on letter',
  showingOnLetter: 'Showing on letter',
  notConfirmed: 'Couldn’t confirm',
  noDate: 'No date to act by',
  passed: 'This date has already passed.',
  relative: (d) => d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d > 1 ? `In ${d} days` : d === -1 ? 'Yesterday' : `${-d} days ago`,
  nextTitle: 'What to do next',
  alreadyPaid: {
    title: 'Already paid this?',
    body: 'Check your receipts against this notice. You won’t need to upload the notice again.',
    cta: 'I already paid: check my receipts',
  },
  pill: { checked: 'Found on page', blocked: 'Blocked', fullPage: 'Needs full page', person: 'Needs a person', conflict: 'Contradicts itself', warnings: 'Check first' },
  phoneTrapTitle: 'Don’t call the number on this letter',
  conflictTitle: 'This letter contradicts itself',
  conflictSteps: ['Plan for the earlier date or the larger amount.', 'Ask the sender which is right, using a number you find yourself.'],
  payCheckTitle: 'Check before you pay',
  trapShort: {
    prompt_injection: 'A printed line tried to give the AI orders.',
    contact_mismatch: 'Use the official number, not this one.',
    iban_invalid: 'This bank account number is not valid.',
    iban_country_mismatch: 'The money would go to a bank abroad.',
    amount_conflict: 'The letter gives two different amounts.',
    deadline_conflict: 'The letter gives two different deadlines.',
  },
  moreTraps: (n) => `Show ${n} more`,
  fewerTraps: 'Show fewer',
  photoTitle: (date) => date ? `Appeal by ${date}` : 'What the page says',
  payTitle: (date) => `Pay by ${date}`,
  photoSub: 'Read from the printed page. That alone doesn’t prove the letter is real.',
  photoSteps: {
    open: ['Decide if you want to appeal.', 'Check how to send it, using a contact you find yourself.'],
    payOpen: ['Check the amount against your own records.', 'Pay through a website or number you find yourself, not one printed here.'],
    passed: ['Ask the sender whether you still have options, using a number you find yourself.'],
    none: ['Check the original letter.', 'Use a contact you find yourself before you call or pay.'],
  },
  blockedTitle: 'Don’t pay or call from this letter',
  blockedInjectionSub: 'It has hidden text written to trick the AI. Owly ignored it.',
  blockedTrapSub: 'Something on the page doesn’t add up.',
  scamClaims: {
    title: 'What this letter asks for',
    note: 'Printed on the page, not checked as genuine. Don’t pay, reply or use its contact details.',
    from: 'Claims to be from',
    amount: 'Asks you to pay',
    deadline: 'Demands action by',
  },
  blockedSteps: [
    'Don’t pay or call using details printed on it.',
    'Find the sender’s real contact yourself: their website or your member card.',
    'Ask someone you trust to look at it with you.',
  ],
  warnings: 'Warnings',
  phone: { printed: 'On the letter', official: 'Official', match: 'Matches', mismatch: 'Doesn’t match' },
  urgency: { act_now: 'Act now', act_soon: 'Act soon', review: 'Review', file_only: 'No action needed', unknown: 'Urgency unclear' },
  personCheck: 'Check this card with a person before acting on it.',
  more: 'More from this letter',
  moreTitles: { dont: 'Don’t', ifNothing: 'If you do nothing', signs: 'Warning signs', unconfirmed: 'What I couldn’t confirm', ask: 'Worth asking a person', checks: 'Automatic checks' },
};

/** Format a locked ISO date for the card. */
export function formatIsoDate(iso: string | null): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function daysUntil(iso: string, today: Date = new Date()): number {
  const target = new Date(`${iso}T12:00:00`);
  const start = new Date(today);
  start.setHours(12, 0, 0, 0);
  return Math.round((target.getTime() - start.getTime()) / 86_400_000);
}
