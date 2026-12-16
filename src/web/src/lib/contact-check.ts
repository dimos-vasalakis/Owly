import { getDemoReference } from './reference/judge-directory.ts';
import type { CheckedContact, SourceDocument } from './types.ts';
import { resolveUniqueSpan } from './verify.ts';

const US_PHONE = /^(?:\+?1[ .\-]?)?(?:\([2-9]\d{2}\)[ .\-]?|[2-9]\d{2}[ .\-]?)[2-9]\d{2}[ .\-]?\d{4}$/;

/** Normalize only the small demo's US format. Reject extensions and vanity numbers. */
function normalizeUsPhone(display: string): string | null {
  const text = display.trim().replace(/[–—]/g, '-').replace(/[\p{Zs}\t]+/gu, ' ');
  return US_PHONE.test(text) ? `+1${text.replace(/\D/g, '').slice(-10)}` : null;
}

/**
 * Check against the exact source. Be conservative: a second phone-like
 * sequence anywhere on the page (even outside the quote) makes this demo
 * comparison ambiguous. The proposed phone, if supplied, is only a cross-check.
 */
export function checkPrintedContact(
  source: SourceDocument,
  evidence: string | null,
  proposedPhone: unknown = null,
): CheckedContact | null {
  const quote = resolveUniqueSpan(source, evidence);
  if (!quote) return null;
  const candidates = [...source.text.matchAll(/\+?\(?\d(?:[\d().\p{Zs}\t–—-]*\d)?\)?/gu)]
    .filter(({ 0: token, index }) => {
      if (token.replace(/\D/g, '').length < 7 || /^\d{4}-\d{2}-\d{2}$/.test(token)) return false;
      // Exclude the digits of an explicit claim ID such as Claim No. MH-2026-0194.
      return !(/^\d{4}-\d{4,}$/.test(token) && /\bclaim\s+(?:no\.|number|id)\s*:?\s*[a-z]+-$/i.test(source.text.slice(0, index)));
    });
  if (candidates.length !== 1) return null;
  const [{ 0: display, index: start }] = candidates;
  const end = start + display.length;
  if (start < quote.start || end > quote.end) return null;
  const before = source.text.slice(0, start);
  const after = source.text.slice(end);
  const attached = /[\p{L}\p{N}+#(—–-]$/u.test(before) || /^[\p{L}\p{N})-]/u.test(after);
  const extension = /^[\s\p{P}]*?(?:#|ext(?:ension)?\.?|x)[\s.:]*\d/iu.test(after);
  if (attached || extension) return null;

  const normalized = normalizeUsPhone(display);
  if (!normalized || (proposedPhone !== null &&
    (typeof proposedPhone !== 'string' || normalizeUsPhone(proposedPhone) !== normalized))) return null;
  return { display, normalized, span: { excerpt: display, start, end } };
}

const COPY = {
  match: {
    label: 'Match',
    guidance: 'The printed number matches the fictional reference. This does not authenticate the letter or mean it is safe to pay.',
  },
  mismatch: {
    label: 'Mismatch',
    guidance: 'Don’t use the printed number yet. Find the organization’s contact through an independent channel. A mismatch alone does not tell you whether the letter is genuine.',
  },
} as const;

export function compareDemoContact(contact: CheckedContact | undefined, issuerKey: string | undefined) {
  const reference = getDemoReference(issuerKey);
  const referencePhone = reference && normalizeUsPhone(reference.display);
  const printed = contact && normalizeUsPhone(contact.display);
  if (!printed || printed !== contact?.normalized || !referencePhone) {
    return {
      status: 'not_checked' as const,
      label: 'Not checked',
      guidance: !printed || printed !== contact?.normalized
        ? 'No printed number could be confirmed. No comparison was made.'
        : 'No fictional reference was selected. No comparison was made.',
      reference,
      printed: printed && printed === contact?.normalized ? contact.display : null,
    };
  }
  const status = printed === referencePhone ? 'match' : 'mismatch';
  return { status, ...COPY[status], reference, printed: contact.display };
}
