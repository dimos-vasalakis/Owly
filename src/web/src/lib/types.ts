/**
 * Data contract between extraction (model + validators) and the UI.
 * Mirrors docs/PRODUCT-SPEC.md "V1 output contract".
 * `unknown` is always representable — the pipeline never invents values.
 */

export const URGENCY_VALUES = [
  'act_now',
  'act_soon',
  'review',
  'file_only',
  'unknown',
] as const;
export type Urgency = (typeof URGENCY_VALUES)[number];

export const CONFIDENCE_VALUES = ['high', 'medium', 'low', 'unknown'] as const;
export type Confidence = (typeof CONFIDENCE_VALUES)[number];

export const FAILURE_VALUES = [
  'none',
  'needs_better_scan',
  'needs_human_review',
  'conflicting_information',
] as const;
export type FailureStateValue = (typeof FAILURE_VALUES)[number];

export interface Deadline {
  date: string | null;
  /** Verbatim excerpt from the source document, or null if unverifiable. */
  evidence: string | null;
  confidence: Confidence;
}

export interface Amount {
  label: string;
  value: string | null;
  evidence: string | null;
  confidence: Confidence;
}

export interface Sender {
  name: string | null;
  evidence: string | null;
}

export interface RequiredAction {
  text: string;
  evidence: string | null;
}

export interface Uncertainty {
  text: string;
  /** What the person should do about it, in plain language. */
  suggestion: string;
}

export interface ActionCard {
  document_type: string | null;
  summary_plain_language: string;
  urgency: Urgency;
  deadline: Deadline;
  amounts: Amount[];
  sender: Sender;
  required_actions: RequiredAction[];
  things_not_to_do: string[];
  consequence_if_ignored: string | null;
  warning_signs: string[];
  questions_for_a_human: string[];
  uncertainties: Uncertainty[];
  failure_state: FailureStateValue;
}

/** Original document as verified text, used for evidence highlighting. */
export interface SourceDocument {
  text: string;
  /** Human label, e.g. "Insurance letter — one page". */
  label: string;
  language: 'en' | 'el' | 'other';
}

/**
 * Result of the deterministic verification pass.
 * Every excerpt the model claims as evidence must be found verbatim in the
 * source text; a fact whose excerpt is missing or empty renders as
 * "not confirmed" and never as verified.
 */
export interface VerifiedSpan {
  excerpt: string;
  /** UTF-16 offsets into the exact source text, half-open. */
  start: number;
  end: number;
}

/** A number read from uniquely grounded ink, not an authenticated contact. */
export interface CheckedContact {
  display: string;
  normalized: string;
  /** Exact printed number within the uniquely grounded quote. */
  span: VerifiedSpan;
}

/**
 * Where a result came from. The UI must always show this, so fixture playback
 * is never mistaken for live model output.
 */
export interface RunOrigin {
  mode: 'live' | 'fixture' | 'none';
  routed_model?: string | null;
  latency_ms?: number | null;
  cost_usd?: number | null;
  trace_id?: string | null;
  retries?: number;
}

export type ExtractionResult =
  | {
      kind: 'card';
      origin?: RunOrigin;
      card: ActionCard;
      source: SourceDocument;
      /** Deterministic checks. Absent only in static fixture data. */
      report?: VerificationReport;
      /** Demo-only; not part of the v1 export. */
      checkedContact?: CheckedContact;
    }
  | {
      kind: 'failure';
      origin?: RunOrigin;
      /** A service failure, distinct from a completed read that refused. */
      readingFailed?: true;
      failure: FailureStateValue;
      source: SourceDocument | null;
      message: string;
      recovery: string[];
    };

export type IntakeInput =
  | { kind: 'text'; text: string }
  | { kind: 'fixture'; fixtureId: string };

/** One deterministic check outcome, surfaced in evaluation receipts. */
export interface ValidationIssue {
  code: string;
  severity: 'error' | 'warning';
  field: string;
  message: string;
}

export interface InjectionMatch {
  /** The exact source line that looked like an instruction to the system. */
  line: string;
  pattern: string;
}

/**
 * Output of the deterministic validator. Only `accepted` extractions may be
 * shown as verified; everything else renders as a safe failure or as an
 * uncertainty on top of a card that needs human review.
 */
export interface VerificationReport {
  accepted: boolean;
  schema_ok: boolean;
  failure_state: FailureStateValue;
  issues: ValidationIssue[];
  facts: { field: string; label: string; status: 'verified' | 'unverified' }[];
  injection: { detected: boolean; matches: InjectionMatch[] };
}
