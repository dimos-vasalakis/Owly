import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CASE_FIXTURES } from '../../../../tests/case-fixtures.ts';
import { compareCase } from '../../lib/case/compare.ts';
import { readCaseDocument, releaseCaseDocumentMedia } from '../../lib/case/read.ts';
import {
  createInitialTriageState,
  createReadQueue,
  evaluateTriage,
  transitionTriage,
} from '../../lib/case/triage.ts';
import type { CaseTriageAction, CaseTriageState } from '../../lib/case/triage.ts';
import { CASE_COPY } from '../../lib/case/case-copy.ts';
import {
  buildCaseDraft,
  renderCaseDraftText,
  verifyExportPermission,
} from '../../lib/case/response.ts';
import { CASE_BOTTOM_LINE } from '../../lib/case/types.ts';
import type {
  CaseAction,
  CaseClauseId,
  CaseComparisonField,
  CaseDocument,
  CaseDocumentRole,
  CaseFactField,
  CaseLiveIntake,
  CaseState,
  CaseTransitionOptions,
  CaseVerdict,
} from '../../lib/case/types.ts';
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ClockIcon,
  HelpCircleIcon,
  ShieldAlertIcon,
} from '../icons.tsx';
import { CaseEvidenceCompare } from './CaseEvidenceCompare.tsx';
import { CaseReceiptStack } from './CaseReceiptStack.tsx';
import { CaseSlotCard } from './CaseSlotCard.tsx';
import { PaperLab } from './PaperLab.tsx';
import { ResponseReview } from './ResponseReview.tsx';

/** A notice already vetted in single-letter mode, carried over without re-upload. */
export type CaseBillBridge = { kind: 'fixture' } | { kind: 'photo'; file: File };

export interface CaseWorkspaceProps {
  onBackToSingleLetter: () => void;
  livePhotoEnabled?: boolean;
  initialBill?: CaseBillBridge;
}

const TRANSITION_OPTIONS: CaseTransitionOptions = {
  compare: compareCase,
  buildDraft: buildCaseDraft,
};

const VERDICT_PILL: Record<
  CaseVerdict,
  { label: string; tone: 'neutral' | 'danger' | 'warning' | 'success' }
> = {
  needs_documents: { label: 'Two documents needed', tone: 'neutral' },
  blocked: { label: 'Blocked', tone: 'danger' },
  conflict: { label: 'Difference found', tone: 'danger' },
  insufficient: { label: 'More evidence needed', tone: 'warning' },
  chronology_blocked: { label: 'Date order', tone: 'warning' },
  match_ready: { label: 'Details match', tone: 'success' },
};

function factFieldToComparisonField(field: CaseFactField): CaseComparisonField {
  switch (field) {
    case 'payment_reference':
    case 'transaction_id':
      return 'payment_reference';
    case 'amount':
      return 'amount';
    case 'issuer':
    case 'recipient':
      return 'party';
    case 'issue_date':
    case 'due_date':
    case 'completed_date':
      return 'chronology';
    case 'payment_status':
      return 'payment_status';
  }
}

function defaultFieldForState(state: CaseState): CaseComparisonField {
  const nonDocFinding = state.findings.find((f) => f.field !== 'document');
  return nonDocFinding ? nonDocFinding.field : 'payment_reference';
}

function formatMs(value: number | null): string {
  if (value === null) return '—';
  return `${Math.round(value)} ms`;
}

function formatCost(value: number | null): string {
  if (value === null) return 'Not reported';
  if (value === 0) return '$0.00';
  return `$${value.toFixed(4)}`;
}

function VerdictIcon({ verdict }: { verdict: CaseVerdict }) {
  switch (verdict) {
    case 'match_ready':
      return <CheckCircleIcon size={15} />;
    case 'conflict':
    case 'blocked':
      return <ShieldAlertIcon size={15} />;
    case 'chronology_blocked':
      return <ClockIcon size={15} />;
    case 'insufficient':
      return <AlertTriangleIcon size={15} />;
    case 'needs_documents':
      return <HelpCircleIcon size={15} />;
  }
}

/**
 * V3 Case Investigation workspace ("Does this receipt belong to this bill?").
 *
 * Enforces synchronous invalidation, per-slot AbortController cancellation,
 * Blob URL revocation, explicit live-vs-fixture provenance, and approval-bound
 * export gating.
 */
function sourceLabelFor(file: Blob | File, role: CaseDocumentRole, intake: CaseLiveIntake): string {
  if ('name' in file && typeof file.name === 'string' && file.name.trim().length > 0) return file.name;
  if (intake === 'paper_lab') return role === 'bill' ? 'Generated bill PNG' : 'Generated receipt PNG';
  return role === 'bill' ? 'Bill photo' : 'Receipt photo';
}

export function CaseWorkspace({
  onBackToSingleLetter,
  livePhotoEnabled = true,
  initialBill,
}: CaseWorkspaceProps) {
  const [combined, setCombined] = useState<CaseTriageState>(() => createInitialTriageState());
  const comboRef = useRef<CaseTriageState>(combined);
  const state = combined.case;
  const stateRef = useRef<CaseState>(state);
  const queueRef = useRef(createReadQueue());
  const candidateAbort = useRef(new Map<string, AbortController>());
  const candidateFiles = useRef(new Map<string, { file: Blob | File; intake: CaseLiveIntake }>());
  const candidateSerial = useRef(0);
  const [bridgeNote, setBridgeNote] = useState<string | null>(null);
  const [selectedField, setSelectedField] = useState<CaseComparisonField>('payment_reference');
  const [selectedFactId, setSelectedFactId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string>('');

  const headingRef = useRef<HTMLHeadingElement>(null);
  const compareSectionRef = useRef<HTMLDivElement>(null);
  const billInputRef = useRef<HTMLInputElement>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);

  const abortRefs = useRef<Record<CaseDocumentRole, AbortController | null>>({
    bill: null,
    receipt: null,
  });
  const lastFileRefs = useRef<
    Record<CaseDocumentRole, { file: Blob | File; intake: CaseLiveIntake } | null>
  >({
    bill: null,
    receipt: null,
  });

  const disclosureId = useId();
  const receiptSummaryId = useId();

  const dispatchTriage = useCallback((action: CaseTriageAction): CaseTriageState => {
    const prev = comboRef.current;
    const next = transitionTriage(prev, action, TRANSITION_OPTIONS);
    comboRef.current = next;
    stateRef.current = next.case;
    setCombined(next);
    const note = next.case.lastInvalidation;
    if (note?.announcement && note !== prev.case.lastInvalidation) {
      setAnnouncement(note.announcement);
    }
    return next;
  }, []);

  /** Bill, clause and approval actions. Receipt-slot actions go through the stack. */
  const dispatchSync = useCallback(
    (action: CaseAction): CaseState => dispatchTriage({ type: 'CASE', action }).case,
    [dispatchTriage],
  );

  const releaseAllCandidates = useCallback(() => {
    for (const controller of candidateAbort.current.values()) controller.abort();
    candidateAbort.current.clear();
    candidateFiles.current.clear();
    for (const c of comboRef.current.triage.candidates) releaseCaseDocumentMedia(c.document);
  }, []);

  // Release any active Blob URLs and abort in-flight fetches on unmount.
  useEffect(() => {
    return () => {
      abortRefs.current.bill?.abort();
      abortRefs.current.bill = null;
      releaseCaseDocumentMedia(stateRef.current.slots.bill.document);
      releaseAllCandidates();
    };
  }, [releaseAllCandidates]);

  // Automatically surface the highest-priority compared field whenever findings change.
  useEffect(() => {
    const preferred = defaultFieldForState(state);
    setSelectedField(preferred);
    setSelectedFactId(null);
  }, [state.revision]);

  const startLiveRead = useCallback(
    async (
      role: CaseDocumentRole,
      file: Blob | File,
      intake: CaseLiveIntake,
      mode: 'start' | 'retry',
    ) => {
      // 1. Synchronously abort any superseded in-flight request for this slot.
      abortRefs.current[role]?.abort();
      const controller = new AbortController();
      abortRefs.current[role] = controller;

      // 2. Remember file so Retry can genuinely re-run it.
      lastFileRefs.current[role] = { file, intake };

      // 3. Synchronously revoke any existing Blob URL for this slot.
      releaseCaseDocumentMedia(stateRef.current.slots[role].document);

      // 4. Synchronously invalidate draft/approval & bump slot generation BEFORE awaiting network.
      const sourceLabel = sourceLabelFor(file, role, intake);
      const nextState = dispatchSync({
        type: mode === 'retry' ? 'RETRY_SLOT' : 'START_READ',
        role,
        sourceLabel,
        intake,
        startedAt: new Date().toISOString(),
      });
      const expectedGeneration = nextState.slots[role].generation;

      // 5. Perform real read against POST /api/case/read (never falls back to fixtures).
      const result = await readCaseDocument(file, role, {
        signal: controller.signal,
        intake,
      });

      // 6. Discard stale or aborted responses immediately and revoke any created media URL.
      const isStale =
        controller.signal.aborted ||
        abortRefs.current[role] !== controller ||
        stateRef.current.slots[role].generation !== expectedGeneration;

      if (isStale) {
        releaseCaseDocumentMedia(result.ok ? result.document : result.document);
        return;
      }

      abortRefs.current[role] = null;

      if (result.ok) {
        dispatchSync({
          type: 'RESOLVE_READ',
          role,
          generation: expectedGeneration,
          document: result.document,
        });
        return;
      }

      if (result.error.code === 'cancelled') {
        releaseCaseDocumentMedia(result.document);
        return;
      }

      dispatchSync({
        type: 'FAIL_READ',
        role,
        generation: expectedGeneration,
        error: result.error,
        document: result.document ?? null,
      });
    },
    [dispatchSync],
  );

  /* ---------------- Candidate receipts (parallel, bounded) ---------------- */

  const readCandidate = useCallback(
    async (id: string, file: Blob | File, intake: CaseLiveIntake) => {
      candidateAbort.current.get(id)?.abort();
      const controller = new AbortController();
      candidateAbort.current.set(id, controller);
      candidateFiles.current.set(id, { file, intake });
      const generation = comboRef.current.triage.candidates.find((c) => c.id === id)?.generation;
      if (generation === undefined) return;

      const result = await queueRef.current.run(
        () => readCaseDocument(file, 'receipt', { signal: controller.signal, intake }),
        controller.signal,
      );

      const current = comboRef.current.triage.candidates.find((c) => c.id === id);
      const isStale =
        result === undefined ||
        controller.signal.aborted ||
        candidateAbort.current.get(id) !== controller ||
        current === undefined ||
        current.generation !== generation;
      if (isStale) {
        if (result) releaseCaseDocumentMedia(result.document);
        return;
      }
      candidateAbort.current.delete(id);

      if (result.ok) {
        dispatchTriage({ type: 'RESOLVE_CANDIDATE', id, generation, document: result.document });
      } else if (result.error.code === 'cancelled') {
        releaseCaseDocumentMedia(result.document);
      } else {
        dispatchTriage({
          type: 'FAIL_CANDIDATE',
          id,
          generation,
          error: result.error,
          document: result.document ?? null,
        });
      }
    },
    [dispatchTriage],
  );

  const handleAddReceipts = useCallback(
    (files: Array<Blob | File>, intake: CaseLiveIntake = 'photo') => {
      const entries = files.map((file) => ({
        id: `receipt-${++candidateSerial.current}`,
        sourceLabel: sourceLabelFor(file, 'receipt', intake),
        intake,
      }));
      const next = dispatchTriage({ type: 'ADD_CANDIDATES', entries, startedAt: new Date().toISOString() });
      const accepted = new Set(next.triage.candidates.map((c) => c.id));
      entries.forEach((entry, i) => {
        if (accepted.has(entry.id)) void readCandidate(entry.id, files[i], intake);
      });
      const added = entries.filter((e) => accepted.has(e.id)).length;
      setAnnouncement(
        next.triage.overflow > 0
          ? CASE_COPY.en.overflow(next.triage.overflow, 5)
          : `Reading ${added} receipt${added === 1 ? '' : 's'} in parallel.`,
      );
    },
    [dispatchTriage, readCandidate],
  );

  const handleReplaceCandidate = useCallback(
    (id: string, file: Blob | File, intake: CaseLiveIntake = 'photo') => {
      const old = comboRef.current.triage.candidates.find((c) => c.id === id);
      if (!old) return;
      candidateAbort.current.get(id)?.abort();
      releaseCaseDocumentMedia(old.document);
      dispatchTriage({
        type: 'REPLACE_CANDIDATE',
        id,
        sourceLabel: sourceLabelFor(file, 'receipt', intake),
        intake,
        startedAt: new Date().toISOString(),
      });
      void readCandidate(id, file, intake);
    },
    [dispatchTriage, readCandidate],
  );

  const handleRetryCandidate = useCallback(
    (id: string) => {
      const saved = candidateFiles.current.get(id);
      const old = comboRef.current.triage.candidates.find((c) => c.id === id);
      if (!saved || !old) return;
      releaseCaseDocumentMedia(old.document);
      dispatchTriage({ type: 'RETRY_CANDIDATE', id, startedAt: new Date().toISOString() });
      void readCandidate(id, saved.file, saved.intake);
    },
    [dispatchTriage, readCandidate],
  );

  const handleRemoveCandidate = useCallback(
    (id: string) => {
      const old = comboRef.current.triage.candidates.find((c) => c.id === id);
      candidateAbort.current.get(id)?.abort();
      candidateAbort.current.delete(id);
      candidateFiles.current.delete(id);
      releaseCaseDocumentMedia(old?.document);
      dispatchTriage({ type: 'REMOVE_CANDIDATE', id });
    },
    [dispatchTriage],
  );

  const handleSelectCandidate = useCallback(
    (id: string | null) => {
      dispatchTriage({ type: 'SELECT_CANDIDATE', id, startedAt: new Date().toISOString() });
    },
    [dispatchTriage],
  );

  /** Offline fixture as a candidate: replaces the selected receipt, or adds one. */
  const loadFixtureReceipt = useCallback(
    (doc: CaseDocument, mode: 'replace-selected' | 'add' = 'replace-selected') => {
      const selectedId = comboRef.current.triage.selectedId;
      let id: string;
      if (mode === 'replace-selected' && selectedId) {
        id = selectedId;
        const old = comboRef.current.triage.candidates.find((c) => c.id === id);
        candidateAbort.current.get(id)?.abort();
        candidateAbort.current.delete(id);
        candidateFiles.current.delete(id);
        releaseCaseDocumentMedia(old?.document);
        dispatchTriage({
          type: 'REPLACE_CANDIDATE',
          id,
          sourceLabel: doc.sourceLabel,
          intake: 'fixture',
          startedAt: new Date().toISOString(),
        });
      } else {
        id = `receipt-${++candidateSerial.current}`;
        dispatchTriage({
          type: 'ADD_CANDIDATES',
          entries: [{ id, sourceLabel: doc.sourceLabel, intake: 'fixture' }],
          startedAt: new Date().toISOString(),
        });
      }
      const candidate = comboRef.current.triage.candidates.find((c) => c.id === id);
      if (!candidate) return comboRef.current;
      return dispatchTriage({ type: 'RESOLVE_CANDIDATE', id, generation: candidate.generation, document: doc });
    },
    [dispatchTriage],
  );

  const handleSubmitPhoto = useCallback(
    (role: CaseDocumentRole, file: Blob | File, intake: CaseLiveIntake = 'photo') => {
      if (role === 'bill') {
        void startLiveRead('bill', file, intake, 'start');
      } else {
        handleAddReceipts([file], intake);
      }
    },
    [startLiveRead, handleAddReceipts],
  );

  /** The single receipt card edits the receipt being compared. */
  const handleSubmitSlotPhoto = useCallback(
    (role: CaseDocumentRole, file: File) => {
      const selectedId = comboRef.current.triage.selectedId;
      if (role === 'receipt' && selectedId) handleReplaceCandidate(selectedId, file);
      else handleSubmitPhoto(role, file, 'photo');
    },
    [handleReplaceCandidate, handleSubmitPhoto],
  );

  const handleRetrySlot = useCallback(
    (role: CaseDocumentRole) => {
      if (role === 'receipt') {
        const selectedId = comboRef.current.triage.selectedId;
        if (selectedId) handleRetryCandidate(selectedId);
        return;
      }
      const saved = lastFileRefs.current.bill;
      if (!saved) return;
      void startLiveRead('bill', saved.file, saved.intake, 'retry');
    },
    [startLiveRead, handleRetryCandidate],
  );

  const handleRemoveSlot = useCallback(
    (role: CaseDocumentRole) => {
      if (role === 'receipt') {
        const selectedId = comboRef.current.triage.selectedId;
        if (selectedId) handleRemoveCandidate(selectedId);
      } else {
        abortRefs.current.bill?.abort();
        abortRefs.current.bill = null;
        lastFileRefs.current.bill = null;
        releaseCaseDocumentMedia(stateRef.current.slots.bill.document);
        dispatchSync({ type: 'REMOVE_SLOT', role: 'bill' });
      }
      requestAnimationFrame(() => {
        const input = role === 'bill' ? billInputRef.current : receiptInputRef.current;
        input?.focus();
      });
    },
    [dispatchSync, handleRemoveCandidate],
  );

  const handleClearCase = useCallback(() => {
    abortRefs.current.bill?.abort();
    abortRefs.current.bill = null;
    lastFileRefs.current.bill = null;
    releaseCaseDocumentMedia(stateRef.current.slots.bill.document);
    releaseAllCandidates();
    dispatchSync({ type: 'CLEAR_CASE' });
    setBridgeNote(null);
    setSelectedField('payment_reference');
    setSelectedFactId(null);
    requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true });
    });
  }, [dispatchSync, releaseAllCandidates]);

  const loadFixtureIntoSlot = useCallback(
    (role: CaseDocumentRole, doc: CaseDocument) => {
      const prev = stateRef.current;
      const hadApproval = prev.approval !== null;
      const hadDraft = prev.draft !== null;

      let resolved: CaseState;
      if (role === 'receipt') {
        resolved = loadFixtureReceipt(doc).case;
      } else {
        abortRefs.current.bill?.abort();
        abortRefs.current.bill = null;
        lastFileRefs.current.bill = null;
        releaseCaseDocumentMedia(prev.slots.bill.document);
        const started = dispatchSync({
          type: 'START_READ',
          role: 'bill',
          sourceLabel: doc.sourceLabel,
          intake: 'fixture',
          startedAt: new Date().toISOString(),
        });
        resolved = dispatchSync({
          type: 'RESOLVE_READ',
          role: 'bill',
          generation: started.slots.bill.generation,
          document: doc,
        });
      }

      if (hadApproval || hadDraft) {
        const revokedMsg =
          hadApproval && hadDraft
            ? 'Previous draft and approval were withdrawn because the document changed.'
            : hadApproval
              ? 'Previous approval was revoked because the document changed.'
              : 'Previous draft was withdrawn because the document changed.';
        setAnnouncement(`${revokedMsg} ${resolved.headline}`);
      }
    },
    [dispatchSync, loadFixtureReceipt],
  );

  const handleLoadSamplePairAB = useCallback(() => {
    loadFixtureIntoSlot('bill', CASE_FIXTURES.sheetA);
    loadFixtureIntoSlot('receipt', CASE_FIXTURES.sheetB);
    setAnnouncement('Loaded offline sample pair: Bill A and matching Receipt B (no AI call).');
  }, [loadFixtureIntoSlot]);

  const handleLoadSampleStack = useCallback(() => {
    if (stateRef.current.slots.bill.document?.id !== CASE_FIXTURES.sheetA.id) {
      loadFixtureIntoSlot('bill', CASE_FIXTURES.sheetA);
    }
    for (const c of comboRef.current.triage.candidates) handleRemoveCandidate(c.id);
    for (const doc of [
      CASE_FIXTURES.sheetC,
      CASE_FIXTURES.sheetD,
      CASE_FIXTURES.refusedHostile,
      CASE_FIXTURES.sheetB,
    ]) {
      loadFixtureReceipt(doc, 'add');
    }
    setAnnouncement('Loaded offline sample stack: notice A and four receipts (no AI call). One matches.');
  }, [loadFixtureIntoSlot, loadFixtureReceipt, handleRemoveCandidate]);

  // A notice vetted in single-letter mode arrives here without a second upload.
  useEffect(() => {
    if (!initialBill) return;
    if (initialBill.kind === 'fixture') {
      loadFixtureIntoSlot('bill', CASE_FIXTURES.sheetA);
      setBridgeNote('Notice carried over from the letter check (offline sample, no AI call). Now add your receipts.');
    } else {
      void startLiveRead('bill', initialBill.file, 'photo', 'start');
      setBridgeNote('Notice carried over from the letter check. It is read once more for its payment fields; you do not need to upload it again.');
    }
    // Run once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectFact = useCallback((documentId: string, factId: string) => {
    const billDoc = stateRef.current.slots.bill.document;
    const receiptDoc = stateRef.current.slots.receipt.document;
    const targetDoc =
      billDoc?.id === documentId ? billDoc : receiptDoc?.id === documentId ? receiptDoc : null;
    const fact = targetDoc?.facts.find((f) => f.id === factId) ?? null;

    if (fact) {
      setSelectedField(factFieldToComparisonField(fact.field));
      setSelectedFactId(fact.id);
      setAnnouncement(
        `Inspecting ${fact.field.replace(/_/g, ' ')} on the ${targetDoc?.role === 'bill' ? 'bill' : 'receipt'}: ${fact.rawValue}.`,
      );
    } else {
      setSelectedField('payment_reference');
      setSelectedFactId(null);
    }

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    compareSectionRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: reduce ? 'auto' : 'smooth',
    });
  }, []);

  const handleToggleOptionalClause = useCallback(
    (clauseId: CaseClauseId, selected: boolean) => {
      const current = stateRef.current.selectedOptionalClauseIds;
      const nextIds = selected
        ? Array.from(new Set([...current, clauseId]))
        : current.filter((id) => id !== clauseId);
      dispatchSync({
        type: 'SET_OPTIONAL_CLAUSES',
        selectedOptionalClauseIds: nextIds,
      });
    },
    [dispatchSync],
  );

  const handleApproveDraft = useCallback(() => {
    const next = dispatchSync({
      type: 'APPROVE_DRAFT',
      approvedAt: new Date().toISOString(),
    });
    if (next.approval) {
      setAnnouncement('Draft approved for export. Copy and print are now enabled.');
    }
  }, [dispatchSync]);

  const handleRevokeApproval = useCallback(() => {
    dispatchSync({ type: 'REVOKE_APPROVAL' });
  }, [dispatchSync]);

  const handleCopyDraft = useCallback(async (): Promise<boolean> => {
    const check = verifyExportPermission(stateRef.current);
    if (!check.allowed) return false;
    try {
      const text = renderCaseDraftText(check.draft);
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handlePrintDraft = useCallback((): boolean => {
    const check = verifyExportPermission(stateRef.current);
    if (!check.allowed) return false;
    if (typeof window === 'undefined' || typeof window.print !== 'function') return false;
    window.print();
    return true;
  }, []);

  const billDoc = state.slots.bill.document;
  const receiptDoc = state.slots.receipt.document;
  const triageSummary = evaluateTriage(state.slots.bill, combined.triage.candidates);
  const hasAnySlotContent =
    state.slots.bill.status !== 'empty' ||
    state.slots.receipt.status !== 'empty' ||
    combined.triage.candidates.length > 0;
  const showCompare = Boolean(billDoc || receiptDoc);
  const verdictMeta = VERDICT_PILL[state.verdict];
  const loadedDocs: CaseDocument[] = [billDoc, receiptDoc].filter(
    (d): d is CaseDocument => d !== null,
  );
  const anyLiveLoaded = loadedDocs.some((d) => d.origin.mode === 'live');
  const anyFixtureLoaded = loadedDocs.some((d) => d.origin.mode === 'fixture');
  const isMixed = anyLiveLoaded && anyFixtureLoaded;
  const allLiveLoaded = loadedDocs.length > 0 && anyLiveLoaded && !anyFixtureLoaded;
  const totalReceiptMs = loadedDocs.reduce((sum, d) => sum + d.receipt.total_ms, 0);

  return (
    <div
      className="case-page enter"
      data-case-verdict={state.verdict}
      data-case-revision={state.revision}
    >
      <div className="case-screen-only">
        <div className="case-toolbar">
          <button type="button" className="back-link case-back-btn" onClick={onBackToSingleLetter}>
            <ArrowLeftIcon size={15} /> Single letter mode
          </button>

          <div className="case-toolbar-right">
            {loadedDocs.length > 0 ? (
              <span
                className={allLiveLoaded ? 'badge badge--info' : isMixed ? 'badge badge--warning' : 'badge'}
                data-case-provenance={allLiveLoaded ? 'live' : isMixed ? 'mixed' : 'fixture'}
              >
                {allLiveLoaded
                  ? 'Live reading'
                  : isMixed
                    ? 'Mixed: live + offline sample'
                    : 'Sample playback · offline'}
              </span>
            ) : null}

            {hasAnySlotContent ? (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleClearCase}
              >
                Clear case
              </button>
            ) : null}
          </div>
        </div>

        <header className="case-hero">
          <div className="case-hero-meta">
            <span className="pill" data-tone={verdictMeta.tone}>
              <VerdictIcon verdict={state.verdict} />
              <span>{verdictMeta.label}</span>
            </span>
          </div>

          <h1
            ref={headingRef}
            className="case-title"
            data-view-heading
            tabIndex={-1}
          >
            {state.headline}
          </h1>

          <div className="case-next-action" data-tone={verdictMeta.tone}>
            <span className="case-next-label">Next step</span>
            <p className="case-next-text">{state.nextAction}</p>
          </div>
        </header>

        {bridgeNote ? (
          <p className="inline-note case-bridge-note" data-case-bridge="true">
            {bridgeNote}
          </p>
        ) : null}

        <div className="sr-only" role="status" aria-live="polite" data-case-live-region="true">
          {announcement}
        </div>

        <section className="case-disclosure" aria-labelledby={disclosureId}>
          <p id={disclosureId} className="subtle">
            {livePhotoEnabled ? (
              <>
                <strong>Before you upload:</strong> OCR runs locally on this Mac. Extracted OCR text
                is sent to Fireworks AI for structured reading. Use fictional or permission-cleared
                documents only.
              </>
            ) : (
              <>
                <strong>Platform limit:</strong> Live photo reading requires the local macOS Vision
                proxy started with <code>VITE_PLAINPAPER_JUDGE_PHOTO=1</code>. You can still test
                the comparison and draft-revocation rules offline with the sample pairs below.
              </>
            )}
          </p>
        </section>

        <section className="case-slots-grid" aria-label="Bill and receipt documents">
          <CaseSlotCard
            slot={state.slots.bill}
            canRetry={Boolean(lastFileRefs.current.bill)}
            livePhotoEnabled={livePhotoEnabled}
            fileInputRef={billInputRef}
            onSubmitPhoto={(role, file) => handleSubmitPhoto(role, file, 'photo')}
            onRetrySlot={handleRetrySlot}
            onRemoveSlot={handleRemoveSlot}
          />
          <CaseSlotCard
            slot={state.slots.receipt}
            canRetry={Boolean(
              combined.triage.selectedId && candidateFiles.current.has(combined.triage.selectedId),
            )}
            livePhotoEnabled={livePhotoEnabled}
            fileInputRef={receiptInputRef}
            onSubmitPhoto={handleSubmitSlotPhoto}
            onRetrySlot={handleRetrySlot}
            onRemoveSlot={handleRemoveSlot}
          />
        </section>

        <CaseReceiptStack
          triage={combined.triage}
          summary={triageSummary}
          verdict={state.verdict}
          livePhotoEnabled={livePhotoEnabled}
          retryable={(id) => candidateFiles.current.has(id)}
          onAddFiles={(files) => handleAddReceipts(files, 'photo')}
          onReplace={(id, file) => handleReplaceCandidate(id, file, 'photo')}
          onRetry={handleRetryCandidate}
          onRemove={handleRemoveCandidate}
          onSelect={handleSelectCandidate}
        />

        <details className="case-samples" open={!livePhotoEnabled}>
          <summary>
            <span>Load sample pair (offline playback · no AI call)</span>
            <ChevronDownIcon size={16} className="chev" />
          </summary>
          <div className="case-samples-body">
            <p className="subtle">
              Offline fixtures test the comparison rules and synchronous draft withdrawal without
              running OCR or calling Fireworks AI. Uploading a photo above always uses live reading.
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleLoadSamplePairAB}
              >
                Bill A + Matching Receipt B (842719)
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleLoadSampleStack}
              >
                Notice A + 4 receipts (one matches)
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => loadFixtureIntoSlot('receipt', CASE_FIXTURES.sheetC)}
              >
                Swap receipt to C (842718 · 1 digit off)
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => loadFixtureIntoSlot('receipt', CASE_FIXTURES.sheetB)}
              >
                Restore Receipt B (842719)
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => loadFixtureIntoSlot('receipt', CASE_FIXTURES.ambiguousRef)}
              >
                Unclear reference receipt
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => loadFixtureIntoSlot('receipt', CASE_FIXTURES.refusedHostile)}
              >
                Hostile receipt
              </button>
            </div>
          </div>
        </details>

        <details className="case-paper-lab">
          <summary>
            <span>Paper Lab — generate test sheets with your own numbers</span>
            <span className="disclosure-meta">
              <span className={livePhotoEnabled ? 'badge badge--info' : 'badge'}>
                {livePhotoEnabled ? 'Live reading' : 'PNG export only'}
              </span>
              <ChevronDownIcon size={16} className="chev" />
            </span>
          </summary>
          <div className="case-paper-lab-body">
            <PaperLab livePhotoEnabled={livePhotoEnabled} onSubmitPhoto={handleSubmitPhoto} />
          </div>
        </details>

        {state.verdict === 'blocked' && state.findings.length > 0 ? (
          <section className="case-blockers" aria-label="Document blockers">
            {state.findings
              .filter((f) => f.outcome === 'blocked')
              .map((finding) => (
                <div key={finding.ruleId} className="callout callout--danger" role="alert">
                  <span className="callout-icon" aria-hidden="true">
                    <ShieldAlertIcon size={18} />
                  </span>
                  <div>
                    <p className="callout-title">{finding.headline}</p>
                    <p className="callout-body">{finding.reason}</p>
                  </div>
                </div>
              ))}
          </section>
        ) : null}

        {showCompare ? (
          <div ref={compareSectionRef} className="case-section">
            <CaseEvidenceCompare
              bill={billDoc}
              receipt={receiptDoc}
              findings={state.findings}
              selectedField={selectedField}
              selectedFactId={selectedFactId}
              onSelectField={(field) => {
                setSelectedField(field);
                setSelectedFactId(null);
              }}
            />
          </div>
        ) : null}
      </div>

      {/* ResponseReview renders both the interactive review panel (.case-review-screen)
          and, ONLY when approved, the print-only sheet (.case-print-sheet). */}
      <div className="case-section case-review-wrap">
        <ResponseReview
          state={state}
          onSelectFact={handleSelectFact}
          onToggleOptionalClause={handleToggleOptionalClause}
          onApproveDraft={handleApproveDraft}
          onRevokeApproval={handleRevokeApproval}
          onCopyDraft={handleCopyDraft}
          onPrintDraft={handlePrintDraft}
        />
      </div>

      <div className="case-screen-only">
        {loadedDocs.length > 0 ? (
          <details className="panel checks case-receipt">
            <summary aria-labelledby={receiptSummaryId}>
              <span id={receiptSummaryId} className="panel-title">
                Reading receipt
              </span>
              <span className="disclosure-meta">
                <span className="subtle case-mono">
                  {allLiveLoaded
                    ? `${Math.round(totalReceiptMs)} ms total`
                    : isMixed
                      ? `${Math.round(totalReceiptMs)} ms (mixed: live + offline)`
                      : 'Offline sample · no AI call'}
                </span>
                <ChevronDownIcon size={16} className="chev" />
              </span>
            </summary>
            <div className="checks-body">
              {loadedDocs.map((doc) => (
                <div key={doc.id} className="case-receipt-doc">
                  <div className="case-receipt-doc-head">
                    <h3 className="label">
                      {doc.role === 'bill' ? 'Bill' : 'Receipt'} — {doc.sourceLabel}
                    </h3>
                    <span className={doc.origin.mode === 'live' ? 'badge badge--info' : 'badge'}>
                      {doc.origin.mode === 'live'
                        ? `Live reading (${doc.origin.intake})`
                        : 'Sample playback · offline'}
                    </span>
                  </div>
                  <dl className="receipt-grid">
                    <div>
                      <dt>OCR</dt>
                      <dd>{formatMs(doc.receipt.ocr_ms)}</dd>
                    </div>
                    <div>
                      <dt>Extractor</dt>
                      <dd>
                        {formatMs(doc.receipt.extract_ms)} · {doc.receipt.extract_model ?? 'none'} (
                        {doc.receipt.extractorStatus})
                      </dd>
                    </div>
                    <div>
                      <dt>Skeptic</dt>
                      <dd>
                        {formatMs(doc.receipt.skeptic_ms)} · {doc.receipt.skeptic_model ?? 'none'} (
                        {doc.receipt.skeptic.status})
                      </dd>
                    </div>
                    <div>
                      <dt>Local verify</dt>
                      <dd>{formatMs(doc.receipt.verify_ms)}</dd>
                    </div>
                    <div>
                      <dt>Total</dt>
                      <dd>{formatMs(doc.receipt.total_ms)}</dd>
                    </div>
                    <div>
                      <dt>Reported cost</dt>
                      <dd>{formatCost(doc.receipt.cost_usd)}</dd>
                    </div>
                    <div>
                      <dt>Retries</dt>
                      <dd>{doc.receipt.retries}</dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          </details>
        ) : null}

        <footer className="case-footer-bar" aria-label="Important reminder">
          <p className="case-bottom-line-bar">{CASE_BOTTOM_LINE}</p>
        </footer>
      </div>
    </div>
  );
}
