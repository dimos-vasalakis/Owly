/**
 * Parallel multi-receipt triage (Decision 0005, upgrade 1).
 *
 * One active bill/notice, 1–5 candidate receipts. Every candidate is compared
 * against the bill on its own with the pure `compareCase` rules; candidates are
 * never combined, so partial receipts cannot add up to a total and different
 * billing periods are never merged.
 *
 * The existing `CaseState` stays the single source of truth for drafting and
 * approval. Its receipt slot always mirrors the *selected* candidate, and every
 * change to that candidate goes through the ordinary slot actions, so the same
 * synchronous invalidation applies: revision bump, draft and approval revoked
 * before any new read finishes, late reads for superseded generations dropped.
 *
 * Only a unique verified match can unlock the reply. If two different receipts
 * both match, the pair is downgraded to `insufficient` until one is removed.
 *
 * Browser-safe (zero Node built-in imports).
 */
import { compareCase } from './compare.ts';
import { createInitialCaseState, transitionCase } from './state.ts';
import type {
  CaseAction,
  CaseComparisonResult,
  CaseDocument,
  CaseFinding,
  CaseReadError,
  CaseReadOrigin,
  CaseSlot,
  CaseState,
  CaseTransitionOptions,
  CompareCaseFn,
} from './types.ts';

export const TRIAGE_MAX_CANDIDATES = 5;
/** Bounded fan-out: 3 reads at once = up to 6 model calls (extractor + skeptic each). */
export const TRIAGE_READ_CONCURRENCY = 3;

export const TRIAGE_OUTCOMES = ['reading', 'match', 'conflict', 'insufficient', 'blocked'] as const;
export type TriageOutcome = (typeof TRIAGE_OUTCOMES)[number];

export type TriageCandidateStatus = 'reading' | 'ready' | 'failed';

export interface TriageCandidate {
  /** Caller-assigned stable key; never reused within one case. */
  id: string;
  /** Monotonic per candidate; late results for older generations are discarded. */
  generation: number;
  status: TriageCandidateStatus;
  sourceLabel: string;
  intake: CaseReadOrigin['intake'];
  document: CaseDocument | null;
  error: CaseReadError | null;
}

export interface TriageState {
  candidates: TriageCandidate[];
  /** Candidate mirrored into the case receipt slot, or null. */
  selectedId: string | null;
  /** True once the person picks or clears a candidate; stops auto-selection. */
  manualSelection: boolean;
  /** Entries dropped by the last ADD_CANDIDATES because the stack was full. */
  overflow: number;
  /** `${id}#${generation}#${status}` last written into the case receipt slot. */
  syncedKey: string | null;
  /** Whether the case was last evaluated with more than one matching candidate. */
  syncedAmbiguous: boolean;
}

export interface CaseTriageState {
  case: CaseState;
  triage: TriageState;
}

export interface TriageCandidateEntry {
  id: string;
  sourceLabel: string;
  intake: CaseReadOrigin['intake'];
}

export type CaseTriageAction =
  /** Bill, clause, approval and clear actions. Receipt-slot actions are ignored here. */
  | { type: 'CASE'; action: CaseAction }
  | { type: 'ADD_CANDIDATES'; entries: TriageCandidateEntry[]; startedAt: string }
  | { type: 'RESOLVE_CANDIDATE'; id: string; generation: number; document: CaseDocument }
  | {
      type: 'FAIL_CANDIDATE';
      id: string;
      generation: number;
      error: CaseReadError;
      document?: CaseDocument | null;
    }
  | {
      type: 'REPLACE_CANDIDATE';
      id: string;
      sourceLabel: string;
      intake: CaseReadOrigin['intake'];
      startedAt: string;
    }
  | { type: 'RETRY_CANDIDATE'; id: string; startedAt: string }
  | { type: 'REMOVE_CANDIDATE'; id: string }
  | { type: 'SELECT_CANDIDATE'; id: string | null; startedAt: string }
  | { type: 'CLEAR'; newCaseId?: string };

export interface TriageEvaluation {
  candidateId: string;
  outcome: TriageOutcome;
  comparison: CaseComparisonResult | null;
  /** Earlier candidate with identical image bytes, when this one is a duplicate. */
  duplicateOf: string | null;
}

export interface TriageSummary {
  evaluations: TriageEvaluation[];
  matchIds: string[];
  uniqueMatchId: string | null;
  ambiguous: boolean;
  readingCount: number;
}

/* ------------------------------------------------------------------------- */
/* Pure evaluation                                                            */
/* ------------------------------------------------------------------------- */

function candidateSlot(candidate: TriageCandidate): CaseSlot {
  return {
    role: 'receipt',
    generation: candidate.generation,
    status: candidate.status,
    document: candidate.document,
    pending:
      candidate.status === 'reading'
        ? {
            generation: candidate.generation,
            startedAt: '',
            sourceLabel: candidate.sourceLabel,
            intake: candidate.intake,
          }
        : null,
    error: candidate.error,
  };
}

export function outcomeForComparison(result: CaseComparisonResult): TriageOutcome {
  switch (result.verdict) {
    case 'match_ready':
      return 'match';
    case 'conflict':
      return 'conflict';
    case 'blocked':
      return 'blocked';
    case 'insufficient':
    case 'chronology_blocked':
    case 'needs_documents':
      return 'insufficient';
  }
}

/** Compare each candidate with the bill on its own. Never combines candidates. */
export function evaluateTriage(
  bill: CaseSlot,
  candidates: readonly TriageCandidate[],
  compareFn: CompareCaseFn = compareCase,
): TriageSummary {
  const seenDigest = new Map<string, string>();
  const evaluations: TriageEvaluation[] = candidates.map((candidate) => {
    if (candidate.status === 'reading' || bill.status === 'reading') {
      return { candidateId: candidate.id, outcome: 'reading', comparison: null, duplicateOf: null };
    }
    const digest = candidate.document?.contentDigest.trim() ?? '';
    if (digest.length > 0) {
      const earlier = seenDigest.get(digest);
      if (earlier !== undefined) {
        return { candidateId: candidate.id, outcome: 'blocked', comparison: null, duplicateOf: earlier };
      }
      seenDigest.set(digest, candidate.id);
    }
    const comparison = compareFn({ bill, receipt: candidateSlot(candidate) });
    return {
      candidateId: candidate.id,
      outcome: outcomeForComparison(comparison),
      comparison,
      duplicateOf: null,
    };
  });

  const matchIds = evaluations.filter((e) => e.outcome === 'match').map((e) => e.candidateId);
  return {
    evaluations,
    matchIds,
    uniqueMatchId: matchIds.length === 1 ? matchIds[0] : null,
    ambiguous: matchIds.length > 1,
    readingCount: evaluations.filter((e) => e.outcome === 'reading').length,
  };
}

const AMBIGUOUS_FINDING: CaseFinding = {
  ruleId: 'triage.ambiguous_match',
  outcome: 'insufficient',
  priority: 3,
  field: 'document',
  headline: 'More than one receipt matches this bill.',
  reason:
    'Two or more different receipts print the same matching details. PlainPaper drafts a reply only when exactly one receipt matches.',
  supportingFactIds: [],
  conflictingFactIds: [],
  diff: null,
};

/** Wrap the pair comparison so a non-unique match can never unlock a draft. */
export function triageCompare(
  candidates: readonly TriageCandidate[],
  base: CompareCaseFn = compareCase,
): CompareCaseFn {
  return (slots) => {
    const result = base(slots);
    if (result.verdict !== 'match_ready') return result;
    if (!evaluateTriage(slots.bill, candidates, base).ambiguous) return result;
    return {
      verdict: 'insufficient',
      headline: AMBIGUOUS_FINDING.headline,
      nextAction: 'Keep only the receipt you used for this payment and remove the others.',
      findings: [AMBIGUOUS_FINDING, ...result.findings],
      canDraft: false,
    };
  };
}

/* ------------------------------------------------------------------------- */
/* Combined reducer                                                           */
/* ------------------------------------------------------------------------- */

export function createInitialTriageState(caseId?: string): CaseTriageState {
  return {
    case: createInitialCaseState(caseId),
    triage: {
      candidates: [],
      selectedId: null,
      manualSelection: false,
      overflow: 0,
      syncedKey: null,
      syncedAmbiguous: false,
    },
  };
}

function keyFor(candidate: TriageCandidate | null): string | null {
  return candidate ? `${candidate.id}#${candidate.generation}#${candidate.status}` : null;
}

const FALLBACK_ERROR: CaseReadError = {
  code: 'malformed_response',
  message: 'This receipt could not be read.',
  recovery: ['Retry the read or replace the photo.'],
  retryable: true,
};

/**
 * Mirror the selected candidate into the case receipt slot and re-evaluate when
 * match uniqueness changes. Runs synchronously inside every triage transition.
 */
function sync(
  caseState: CaseState,
  triage: TriageState,
  startedAt: string,
  options: CaseTransitionOptions,
): CaseTriageState {
  const base = options.compare ?? compareCase;
  let selectedId = triage.selectedId;
  if (selectedId !== null && !triage.candidates.some((c) => c.id === selectedId)) {
    selectedId = null;
  }
  const summary = evaluateTriage(caseState.slots.bill, triage.candidates, base);
  if (selectedId === null && !triage.manualSelection && summary.uniqueMatchId !== null) {
    selectedId = summary.uniqueMatchId;
  }

  const selected = triage.candidates.find((c) => c.id === selectedId) ?? null;
  const wantedKey = keyFor(selected);
  const opts: CaseTransitionOptions = { ...options, compare: triageCompare(triage.candidates, base) };
  let next = caseState;

  if (wantedKey !== triage.syncedKey) {
    if (selected === null) {
      if (next.slots.receipt.status !== 'empty') {
        next = transitionCase(next, { type: 'REMOVE_SLOT', role: 'receipt' }, opts);
      }
    } else {
      next = transitionCase(
        next,
        {
          type: 'START_READ',
          role: 'receipt',
          sourceLabel: selected.sourceLabel,
          intake: selected.intake,
          startedAt,
        },
        opts,
      );
      const generation = next.slots.receipt.generation;
      if (selected.status === 'ready' && selected.document) {
        next = transitionCase(
          next,
          { type: 'RESOLVE_READ', role: 'receipt', generation, document: selected.document },
          opts,
        );
      } else if (selected.status === 'failed') {
        next = transitionCase(
          next,
          {
            type: 'FAIL_READ',
            role: 'receipt',
            generation,
            error: selected.error ?? FALLBACK_ERROR,
            document: selected.document,
          },
          opts,
        );
      }
    }
  } else if (summary.ambiguous !== triage.syncedAmbiguous && selected?.status === 'ready') {
    next = transitionCase(
      next,
      {
        type: 'REEVALUATE',
        announcement: summary.ambiguous
          ? 'Another receipt also matches. The draft was withdrawn until only one remains.'
          : 'Only one matching receipt remains. Comparison updated.',
      },
      opts,
    );
  }

  return {
    case: next,
    triage: { ...triage, selectedId, syncedKey: wantedKey, syncedAmbiguous: summary.ambiguous },
  };
}

function updateCandidate(
  triage: TriageState,
  id: string,
  update: (c: TriageCandidate) => TriageCandidate,
): TriageState {
  return {
    ...triage,
    overflow: 0,
    candidates: triage.candidates.map((c) => (c.id === id ? update(c) : c)),
  };
}

function isCurrentRead(c: TriageCandidate | undefined, generation: number): boolean {
  return c !== undefined && c.status === 'reading' && c.generation === generation;
}

export function transitionTriage(
  state: CaseTriageState,
  action: CaseTriageAction,
  options: CaseTransitionOptions = {},
): CaseTriageState {
  const { triage } = state;
  const now = 'startedAt' in action ? action.startedAt : new Date().toISOString();

  switch (action.type) {
    case 'CASE': {
      const inner = action.action;
      if ('role' in inner && inner.role === 'receipt') {
        // The receipt slot is owned by the candidate stack.
        return state;
      }
      if (inner.type === 'CLEAR_CASE') {
        return transitionTriage(state, { type: 'CLEAR', newCaseId: inner.newCaseId }, options);
      }
      const opts = { ...options, compare: triageCompare(triage.candidates, options.compare) };
      const nextCase = transitionCase(state.case, inner, opts);
      return sync(nextCase, { ...triage, overflow: 0 }, now, options);
    }

    case 'ADD_CANDIDATES': {
      const room = Math.max(0, TRIAGE_MAX_CANDIDATES - triage.candidates.length);
      const known = new Set(triage.candidates.map((c) => c.id));
      const fresh = action.entries.filter((e) => !known.has(e.id));
      const accepted = fresh.slice(0, room).map<TriageCandidate>((e) => ({
        id: e.id,
        generation: 1,
        status: 'reading',
        sourceLabel: e.sourceLabel,
        intake: e.intake,
        document: null,
        error: null,
      }));
      return sync(
        state.case,
        {
          ...triage,
          candidates: [...triage.candidates, ...accepted],
          overflow: fresh.length - accepted.length,
        },
        now,
        options,
      );
    }

    case 'RESOLVE_CANDIDATE': {
      const current = triage.candidates.find((c) => c.id === action.id);
      if (!isCurrentRead(current, action.generation)) return state;
      const next = updateCandidate(triage, action.id, (c) => ({
        ...c,
        status: action.document.readStatus === 'ready' ? 'ready' : 'failed',
        document: action.document,
        error: null,
      }));
      return sync(state.case, next, now, options);
    }

    case 'FAIL_CANDIDATE': {
      const current = triage.candidates.find((c) => c.id === action.id);
      if (!isCurrentRead(current, action.generation)) return state;
      const next = updateCandidate(triage, action.id, (c) => ({
        ...c,
        status: 'failed',
        document: action.document ?? null,
        error: action.error,
      }));
      return sync(state.case, next, now, options);
    }

    case 'REPLACE_CANDIDATE':
    case 'RETRY_CANDIDATE': {
      if (!triage.candidates.some((c) => c.id === action.id)) return state;
      const next = updateCandidate(triage, action.id, (c) => ({
        ...c,
        generation: c.generation + 1,
        status: 'reading',
        sourceLabel: action.type === 'REPLACE_CANDIDATE' ? action.sourceLabel : c.sourceLabel,
        intake: action.type === 'REPLACE_CANDIDATE' ? action.intake : c.intake,
        document: null,
        error: null,
      }));
      return sync(state.case, next, now, options);
    }

    case 'REMOVE_CANDIDATE': {
      if (!triage.candidates.some((c) => c.id === action.id)) return state;
      return sync(
        state.case,
        {
          ...triage,
          overflow: 0,
          candidates: triage.candidates.filter((c) => c.id !== action.id),
          selectedId: triage.selectedId === action.id ? null : triage.selectedId,
        },
        now,
        options,
      );
    }

    case 'SELECT_CANDIDATE': {
      if (action.id !== null && !triage.candidates.some((c) => c.id === action.id)) return state;
      return sync(
        state.case,
        { ...triage, overflow: 0, selectedId: action.id, manualSelection: true },
        now,
        options,
      );
    }

    case 'CLEAR': {
      const cleared = transitionCase(
        state.case,
        { type: 'CLEAR_CASE', newCaseId: action.newCaseId },
        options,
      );
      return {
        case: cleared,
        triage: {
          candidates: [],
          selectedId: null,
          manualSelection: false,
          overflow: 0,
          syncedKey: null,
          syncedAmbiguous: false,
        },
      };
    }
  }
}

/* ------------------------------------------------------------------------- */
/* Bounded parallel fan-out                                                   */
/* ------------------------------------------------------------------------- */

/**
 * Run async jobs with at most `limit` in flight. Results reach `onSettled` in
 * completion order (not submission order); callers must guard by generation.
 * Jobs whose signal is already aborted when their turn comes are skipped.
 */
export function createReadQueue(limit: number = TRIAGE_READ_CONCURRENCY) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('limit must be a positive integer');
  let active = 0;
  let peak = 0;
  const waiting: Array<() => void> = [];

  const pump = () => {
    while (active < limit && waiting.length > 0) {
      const start = waiting.shift()!;
      start();
    }
  };

  return {
    get active() {
      return active;
    },
    get peak() {
      return peak;
    },
    get queued() {
      return waiting.length;
    },
    run<T>(job: () => Promise<T>, signal?: AbortSignal): Promise<T | undefined> {
      return new Promise<T | undefined>((resolve, reject) => {
        waiting.push(() => {
          if (signal?.aborted) {
            resolve(undefined);
            return;
          }
          active += 1;
          peak = Math.max(peak, active);
          job().then(resolve, reject).finally(() => {
            active -= 1;
            pump();
          });
        });
        pump();
      });
    },
  };
}
