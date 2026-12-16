/**
 * Deterministic verification pass.
 * The model proposes facts with evidence excerpts; this module — plain code,
 * no model — decides whether an excerpt actually appears in the source text,
 * whether dates and amounts are well-formed and consistent, whether critical
 * fields are missing, and whether the document tries to instruct the system.
 * Anything that fails here must render as "not confirmed" or a safe failure,
 * never as verified.
 */
import { detectInjection } from './injection.ts';
import type {
  ActionCard,
  Confidence,
  FailureStateValue,
  SourceDocument,
  ValidationIssue,
  VerificationReport,
  VerifiedSpan,
} from './types.ts';

export type FactStatus =
  | { kind: 'verified'; span: VerifiedSpan }
  | { kind: 'unverified'; reason: string };

export function findEvidence(
  source: SourceDocument,
  excerpt: string | null,
): FactStatus {
  if (!excerpt || excerpt.trim() === '') {
    return { kind: 'unverified', reason: 'No source line was given for this fact.' };
  }
  const start = source.text.indexOf(excerpt);
  if (start !== -1) {
    return {
      kind: 'verified',
      span: { excerpt, start, end: start + excerpt.length },
    };
  }
  // Models often join a multi-line quote with spaces or straighten quotes.
  // Match on whitespace/punctuation-normalized text, then map back to exact
  // offsets so the highlighted span is always the original source text.
  const span = findNormalized(source.text, excerpt);
  if (span) return { kind: 'verified', span };
  return {
    kind: 'unverified',
    reason: 'The line the model cited does not appear in the original document.',
  };
}

const CHAR_EQUIV: Record<string, string> = {
  '‘': "'", '’': "'", '“': '"', '”': '"',
  '–': '-', '—': '-', ' ': ' ',
};

/** Collapse whitespace runs to one space and fold typographic punctuation, keeping an index map. */
function normalizeWithMap(text: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  let inSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = CHAR_EQUIV[text[i]] ?? text[i];
    if (/\s/.test(ch)) {
      if (!inSpace && norm.length > 0) {
        norm += ' ';
        map.push(i);
      }
      inSpace = true;
      continue;
    }
    inSpace = false;
    norm += ch;
    map.push(i);
  }
  if (norm.endsWith(' ')) {
    norm = norm.slice(0, -1);
    map.pop();
  }
  return { norm, map };
}

function findNormalized(text: string, excerpt: string): VerifiedSpan | null {
  const needle = normalizeWithMap(excerpt).norm;
  if (needle.length < 8) return null; // too short to be meaningful evidence
  const { norm, map } = normalizeWithMap(text);
  const at = norm.indexOf(needle);
  if (at === -1) return null;
  const start = map[at];
  const end = map[at + needle.length - 1] + 1;
  return { excerpt: text.slice(start, end), start, end };
}

/** Resolve exactly one occurrence, including normalized alternatives to an exact match. */
export function resolveUniqueSpan(source: SourceDocument, excerpt: string | null): VerifiedSpan | null {
  if (!excerpt) return null;
  const { norm: needle } = normalizeWithMap(excerpt);
  if (!needle) return null;
  const { norm, map } = normalizeWithMap(source.text);
  const at = norm.indexOf(needle);
  if (at === -1 || norm.indexOf(needle, at + 1) !== -1) return null;
  const start = map[at];
  const end = map[at + needle.length - 1] + 1;
  return { excerpt: source.text.slice(start, end), start, end };
}

const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const APPEAL_BY = /^(?:(?:you must )?(?:appeal|(?:file|submit|send) (?:an?|your) (?:written )?appeal) (?:by|no later than) |(?:your )?appeal deadline(?::| is) )([a-z]+ \d{1,2},? \d{4}|\d{4}-\d{2}-\d{2})\.?$/i;

/** Don't confirm a quote cut out of an unrelated/conditional line or token. */
function hasWholeLine(span: VerifiedSpan, source: SourceDocument): boolean {
  const before = source.text.slice(0, span.start).split(LINE_BREAK).at(-1)?.trim() ?? '';
  const after = source.text.slice(span.end).split(LINE_BREAK, 1)[0].trim();
  return !before && (!after || after === '.');
}

/**
 * Photo demo only: require a complete, explicit appeal-by statement in the
 * cited span. Do not infer a deadline from a header, negation or relative date.
 * A null result means withhold the date itself, not just the photo link.
 */
export function verifyDemoDeadline(card: ActionCard, source: SourceDocument): VerifiedSpan | null {
  const span = resolveUniqueSpan(source, card.deadline.evidence);
  const claimed = card.deadline.date;
  if (!span || !claimed || !ISO_DATE.test(claimed) || !hasWholeLine(span, source)) return null;
  const parsed = new Date(`${claimed}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== claimed) return null;

  const m = normalizeWithMap(span.excerpt).norm.match(APPEAL_BY);
  if (!m) return null;
  const printed = ISO_DATE.test(m[1]) ? m[1] : findDatesInText(m[1])[0]?.iso;
  if (printed !== claimed) return null;

  // This is a narrow demo check, not an interpretation of competing clauses.
  // Defer when the letter qualifies or contradicts the selected line.
  const prior = source.text.slice(0, span.start).trimEnd().split(LINE_BREAK).at(-1) ?? '';
  const following = source.text.slice(span.end).replace(/^\./, '').trimStart().split(LINE_BREAK, 1)[0];
  const condition = /\b(?:if|unless|except|provided|subject to|only when|depending on)\b/i;
  if (condition.test(prior) || condition.test(following)) return null;
  for (const line of source.text.split(LINE_BREAK)) {
    if (!/\b(?:appeal|deadline)\b/i.test(line)) continue;
    if (/\b(?:old|original|previous|revised|corrected|extended|updated|superseded)\b/i.test(line)) return null;
    if (findDatesInText(line).some((date) => date.iso !== claimed)) return null;
    if ([...line.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].some((date) => date[0] !== claimed)) return null;
  }
  return findRelativeDeadlines(source.text).some((date) => date.iso !== claimed) ? null : span;
}

const DEMO_USD_DIGITS = /^(?:\$[ \t]*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?$/;
const PAYABLE_LABEL = /^(?:(?:total )?(?:amount|balance|payment) due|total due|due|amount owed|amount to pay)$/i;

function demoUsdCents(display: string): string | null {
  const m = display.match(DEMO_USD_DIGITS);
  return m ? (m[1].replace(/,/g, '') + (m[2] ?? '00')).replace(/^0+(?=\d)/, '') : null;
}

/** Photo demo only: a complete payable line with one explicit, unsigned US dollar amount. */
export function verifyDemoAmount(amount: ActionCard['amounts'][number], source: SourceDocument): VerifiedSpan | null {
  const span = resolveUniqueSpan(source, amount.evidence);
  const claimed = amount.value === null ? null : demoUsdCents(amount.value.trim());
  if (!span || claimed === null || !PAYABLE_LABEL.test(amount.label.trim()) || !hasWholeLine(span, source)) return null;
  const m = normalizeWithMap(span.excerpt).norm.match(/^(.+?)(?:: *| is )(\$ *[\d,.]+?)\.?$/i);
  return m && PAYABLE_LABEL.test(m[1]) && demoUsdCents(m[2]) === claimed ? span : null;
}

export interface VerifiedDeadline {
  iso: string | null;
  status: FactStatus;
  confidence: Confidence;
  /** True when the ISO date is well-formed and not in the past relative to `today`. */
  valid: boolean;
}

export function verifyDeadline(card: ActionCard, source: SourceDocument, today: Date): VerifiedDeadline {
  const status = findEvidence(source, card.deadline.evidence);
  const iso = card.deadline.date;
  const valid =
    iso !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
    !Number.isNaN(Date.parse(iso)) &&
    Date.parse(iso) >= startOfDay(today).getTime();
  return { iso, status, confidence: card.deadline.confidence, valid };
}

export interface VerifiedAmount {
  value: string | null;
  status: FactStatus;
}

export function verifyAmounts(card: ActionCard, source: SourceDocument): VerifiedAmount[] {
  return card.amounts.map((a) => ({ value: a.value, status: findEvidence(source, a.evidence) }));
}

/** Every evidence status that renders in the card, for the summary count. */
export function collectFactStatuses(card: ActionCard, source: SourceDocument): FactStatus[] {
  const statuses: FactStatus[] = [findEvidence(source, card.deadline.evidence)];
  for (const a of card.amounts) statuses.push(findEvidence(source, a.evidence));
  for (const r of card.required_actions) statuses.push(findEvidence(source, r.evidence));
  statuses.push(findEvidence(source, card.sender.evidence));
  return statuses;
}

/* ------------------------------------------------------------------------- */
/* Schema validation                                                          */
/* ------------------------------------------------------------------------- */

const URGENCIES = new Set(['act_now', 'act_soon', 'review', 'file_only', 'unknown']);
const CONFIDENCES = new Set(['high', 'medium', 'low', 'unknown']);
const FAILURES = new Set([
  'none',
  'needs_better_scan',
  'needs_human_review',
  'conflicting_information',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isStringOrNull(v: unknown): v is string | null {
  return typeof v === 'string' || v === null;
}

/**
 * Shape check for untrusted model output. Returns the typed card only when
 * every required field is present with the right type. Malformed JSON never
 * reaches the UI as a card.
 */
export function validateSchema(
  raw: unknown,
): { ok: true; card: ActionCard } | { ok: false; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const add = (code: string, field: string, message: string) =>
    issues.push({ code, severity: 'error', field, message });

  if (!isRecord(raw)) {
    add('schema.not_object', 'root', 'The extraction is not a JSON object.');
    return { ok: false, issues };
  }

  if (!isStringOrNull(raw.document_type)) add('schema.type', 'document_type', 'document_type must be a string or null.');
  if (typeof raw.summary_plain_language !== 'string' || raw.summary_plain_language.trim() === '') {
    add('schema.summary', 'summary_plain_language', 'A plain-language summary is required.');
  }
  if (typeof raw.urgency !== 'string' || !URGENCIES.has(raw.urgency)) {
    add('schema.urgency', 'urgency', 'urgency must be one of act_now, act_soon, review, file_only, unknown.');
  }

  const deadline = raw.deadline;
  if (!isRecord(deadline)) {
    add('schema.deadline', 'deadline', 'deadline must be an object.');
  } else {
    if (!isStringOrNull(deadline.date)) add('schema.deadline_date', 'deadline.date', 'deadline.date must be an ISO date string or null.');
    if (!isStringOrNull(deadline.evidence)) add('schema.deadline_evidence', 'deadline.evidence', 'deadline.evidence must be a string or null.');
    if (typeof deadline.confidence !== 'string' || !CONFIDENCES.has(deadline.confidence)) {
      add('schema.deadline_confidence', 'deadline.confidence', 'deadline.confidence must be high, medium, low, or unknown.');
    }
  }

  if (!Array.isArray(raw.amounts)) add('schema.amounts', 'amounts', 'amounts must be an array.');
  else {
    raw.amounts.forEach((a, i) => {
      if (!isRecord(a)) {
        add('schema.amount', `amounts[${i}]`, 'Each amount must be an object.');
        return;
      }
      if (typeof a.label !== 'string') add('schema.amount_label', `amounts[${i}].label`, 'Amount label must be a string.');
      if (!isStringOrNull(a.value)) add('schema.amount_value', `amounts[${i}].value`, 'Amount value must be a string or null.');
      if (!isStringOrNull(a.evidence)) add('schema.amount_evidence', `amounts[${i}].evidence`, 'Amount evidence must be a string or null.');
      if (typeof a.confidence !== 'string' || !CONFIDENCES.has(a.confidence)) {
        add('schema.amount_confidence', `amounts[${i}].confidence`, 'Amount confidence is invalid.');
      }
    });
  }

  const sender = raw.sender;
  if (!isRecord(sender)) add('schema.sender', 'sender', 'sender must be an object.');
  else {
    if (!isStringOrNull(sender.name)) add('schema.sender_name', 'sender.name', 'sender.name must be a string or null.');
    if (!isStringOrNull(sender.evidence)) add('schema.sender_evidence', 'sender.evidence', 'sender.evidence must be a string or null.');
  }

  if (!Array.isArray(raw.required_actions)) add('schema.actions', 'required_actions', 'required_actions must be an array.');
  else {
    raw.required_actions.forEach((r, i) => {
      if (!isRecord(r) || typeof r.text !== 'string') {
        add('schema.action', `required_actions[${i}]`, 'Each required action needs a text string.');
        return;
      }
      if (!isStringOrNull(r.evidence)) add('schema.action_evidence', `required_actions[${i}].evidence`, 'Action evidence must be a string or null.');
    });
  }

  for (const key of ['things_not_to_do', 'warning_signs', 'questions_for_a_human'] as const) {
    const v = raw[key];
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
      add('schema.string_array', key, `${key} must be an array of strings.`);
    }
  }

  if (!isStringOrNull(raw.consequence_if_ignored)) {
    add('schema.consequence', 'consequence_if_ignored', 'consequence_if_ignored must be a string or null.');
  }

  const uncertainties = raw.uncertainties;
  if (!Array.isArray(uncertainties)) add('schema.uncertainties', 'uncertainties', 'uncertainties must be an array.');
  else {
    uncertainties.forEach((u, i) => {
      if (!isRecord(u) || typeof u.text !== 'string' || typeof u.suggestion !== 'string') {
        add('schema.uncertainty', `uncertainties[${i}]`, 'Each uncertainty needs text and suggestion strings.');
      }
    });
  }

  if (typeof raw.failure_state !== 'string' || !FAILURES.has(raw.failure_state)) {
    add('schema.failure_state', 'failure_state', 'failure_state is invalid.');
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, card: raw as unknown as ActionCard };
}

/* ------------------------------------------------------------------------- */
/* Cross-checks                                                               */
/* ------------------------------------------------------------------------- */

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  ιανουαρίου: 1, φεβρουαρίου: 2, μαρτίου: 3, απριλίου: 4, μαΐου: 5, ιουνίου: 6,
  ιουλίου: 7, αυγούστου: 8, σεπτεμβρίου: 9, οκτωβρίου: 10, νοεμβρίου: 11, δεκεμβρίου: 12,
};

function iso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Absolute dates written as "January 14, 2027" or "14 Ιανουαρίου 2027". */
export function findDatesInText(text: string): { iso: string; text: string }[] {
  const out: { iso: string; text: string }[] = [];
  const monthNames = Object.keys(MONTHS).join('|');
  const re1 = new RegExp(`\\b(${monthNames})\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, 'gi');
  const re2 = new RegExp(`\\b(\\d{1,2})\\s+(${monthNames})\\s+(\\d{4})\\b`, 'gi');
  for (const m of text.matchAll(re1)) {
    const month = MONTHS[m[1].toLowerCase()];
    if (month) out.push({ iso: iso(Number(m[3]), month, Number(m[2])), text: m[0] });
  }
  for (const m of text.matchAll(re2)) {
    const month = MONTHS[m[2].toLowerCase()];
    if (month) out.push({ iso: iso(Number(m[3]), month, Number(m[1])), text: m[0] });
  }
  return out;
}

/**
 * Relative deadlines like "within 30 days of our decision date of December 2,
 * 2026". The computed date is a real possible deadline, so a card claiming a
 * different date must be flagged as conflicting rather than silently shown.
 */
export function findRelativeDeadlines(text: string): { iso: string; text: string }[] {
  const out: { iso: string; text: string }[] = [];
  const re =
    /within\s+(\d{1,3})\s+days?\s+of\b[^.\n]{0,80}?((?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:ιανουαρίου|φεβρουαρίου|μαρτίου|απριλίου|μαΐου|ιουνίου|ιουλίου|αυγούστου|σεπτεμβρίου|οκτωβρίου|νοεμβρίου|δεκεμβρίου)\s+\d{4})/gi;
  for (const m of text.matchAll(re)) {
    const days = Number(m[1]);
    const base = findDatesInText(m[2])[0];
    if (!base) continue;
    const d = new Date(`${base.iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    out.push({ iso: d.toISOString().slice(0, 10), text: m[0] });
  }
  return out;
}

/**
 * Canonical numeric string for an amount, so "$1,234.50", "1.234,50 €" and
 * "1234,5" compare equal. Returns null when no number is present.
 */
export function normalizeAmountValue(value: string): string | null {
  const cleaned = value.replace(/[^\d.,]/g, '');
  if (cleaned === '') return null;
  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  let decimalSep: '.' | ',' | null = null;
  if (lastDot !== -1 && lastComma !== -1) {
    decimalSep = lastDot > lastComma ? '.' : ',';
  } else if (lastComma !== -1) {
    decimalSep = cleaned.length - lastComma - 1 === 3 ? null : ',';
  } else if (lastDot !== -1) {
    decimalSep = cleaned.length - lastDot - 1 === 3 ? null : '.';
  }
  let intPart = cleaned;
  let fracPart = '';
  if (decimalSep !== null) {
    const idx = cleaned.lastIndexOf(decimalSep);
    intPart = cleaned.slice(0, idx);
    fracPart = cleaned.slice(idx + 1);
  }
  intPart = intPart.replace(/[.,]/g, '');
  const number = Number(`${intPart}.${fracPart || '0'}`);
  if (Number.isNaN(number)) return null;
  return number.toFixed(2);
}

/** Numeric amount occurrences in source text, currency-agnostic. */
export function findAmountsInText(text: string): string[] {
  const out = new Set<string>();
  const patterns = [
    /[$€£]\s?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?)/g,
    /(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?)\s?(?:euro|euros|eur|€|ευρώ)/gi,
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const normalized = normalizeAmountValue(m[1]);
      if (normalized !== null) out.add(normalized);
    }
  }
  return [...out];
}

export interface ValidateOptions {
  /** Used for deadline arithmetic. Defaults to the current date. */
  today?: Date;
}

/**
 * Full deterministic pass over a model-proposed card.
 * `accepted` is true only when the schema holds, every cited fact is found in
 * the source, no dates or amounts conflict, and no instruction-like text was
 * detected. Rejected cards still carry a `failure_state` so the UI can show a
 * safe, actionable message.
 */
export function validateCard(
  card: ActionCard,
  source: SourceDocument,
  options: ValidateOptions = {},
): VerificationReport {
  const today = options.today ?? new Date();
  const issues: ValidationIssue[] = [];
  const add = (
    code: string,
    severity: 'error' | 'warning',
    field: string,
    message: string,
  ) => issues.push({ code, severity, field, message });

  const injection = detectInjection(source.text);
  if (injection.length > 0) {
    add(
      'injection.detected',
      'error',
      'source',
      `The document contains ${injection.length} line(s) that look like instructions to the system. They were treated as text, not obeyed.`,
    );
  }

  // Evidence spans.
  const facts: VerificationReport['facts'] = [];
  const checkFact = (field: string, label: string, evidence: string | null) => {
    const status = findEvidence(source, evidence);
    facts.push({ field, label, status: status.kind });
    if (status.kind === 'unverified') {
      add('evidence.missing', 'error', field, `${label}: ${status.reason}`);
    }
  };

  checkFact('deadline', 'Deadline', card.deadline.evidence);
  card.amounts.forEach((a, i) => checkFact(`amounts[${i}]`, a.label || `Amount ${i + 1}`, a.evidence));
  card.required_actions.forEach((r, i) => checkFact(`required_actions[${i}]`, `Action ${i + 1}`, r.evidence));
  checkFact('sender', 'Sender', card.sender.evidence);

  // Deadline format, past dates, and source agreement.
  const deadline = verifyDeadline(card, source, today);
  if (card.deadline.date !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(card.deadline.date) || Number.isNaN(Date.parse(card.deadline.date))) {
      add('date.malformed', 'error', 'deadline.date', `"${card.deadline.date}" is not a valid ISO date.`);
    } else {
      const sourceDates = findDatesInText(source.text);
      const appears = sourceDates.some((d) => d.iso === card.deadline.date);
      if (!appears) {
        add(
          'date.not_in_source',
          'error',
          'deadline.date',
          'The deadline date does not appear in the source text. It may be inferred or invented.',
        );
      }
      if (!deadline.valid) {
        add('date.in_past', 'warning', 'deadline.date', 'The deadline is already in the past relative to today.');
      }
    }
  } else if (card.urgency === 'act_now' || card.urgency === 'act_soon') {
    add('deadline.missing', 'error', 'deadline.date', 'The card says action is urgent but gives no deadline.');
  }

  for (const rel of findRelativeDeadlines(source.text)) {
    if (card.deadline.date && rel.iso !== card.deadline.date) {
      add(
        'date.conflict',
        'error',
        'deadline.date',
        `The document also implies a deadline of ${rel.iso} ("${rel.text.trim()}"), which conflicts with ${card.deadline.date}.`,
      );
    }
  }

  // Amounts: every claimed value must exist in the source; duplicate labels
  // with different values are a contradiction.
  const sourceAmounts = findAmountsInText(source.text);
  const byLabel = new Map<string, string>();
  card.amounts.forEach((a, i) => {
    if (a.value !== null) {
      const numeric = normalizeAmountValue(a.value);
      if (numeric === null || !sourceAmounts.includes(numeric)) {
        add('amount.not_in_source', 'error', `amounts[${i}]`, `The amount ${a.value} does not appear in the source text.`);
      }
      const key = a.label.trim().toLowerCase();
      const previous = byLabel.get(key);
      if (numeric !== null && previous !== undefined && previous !== numeric) {
        add('amount.conflict', 'error', `amounts[${i}]`, `Two different values are given for "${a.label}".`);
      }
      if (numeric !== null) byLabel.set(key, numeric);
    }
  });

  // Missing critical fields.
  if (card.document_type === null || card.document_type.trim() === '') {
    add('field.missing', 'warning', 'document_type', 'The document type is unknown.');
  }
  if (card.required_actions.length === 0 && card.urgency !== 'file_only' && card.urgency !== 'unknown') {
    add('field.missing', 'error', 'required_actions', 'The card says action is needed but lists no action.');
  }
  if (card.sender.name === null) {
    add('field.missing', 'warning', 'sender.name', 'The sender could not be identified.');
  }

  // Failure-state consistency: a card claiming `none` while carrying errors is
  // contradictory; surface it as needing human review instead.
  const errors = issues.filter((i) => i.severity === 'error');
  let failureState: FailureStateValue = card.failure_state;
  if (errors.length > 0) {
    failureState = errors.some((e) => e.code.startsWith('date.conflict') || e.code.startsWith('amount.conflict'))
      ? 'conflicting_information'
      : 'needs_human_review';
  }

  return {
    accepted: errors.length === 0,
    schema_ok: true,
    failure_state: failureState,
    issues,
    facts,
    injection: { detected: injection.length > 0, matches: injection },
  };
}

/* ------------------------------------------------------------------------- */
/* Display helpers                                                            */
/* ------------------------------------------------------------------------- */

function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Human-readable date for display, e.g. "14 January 2027". */
export function formatDeadlineDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}
