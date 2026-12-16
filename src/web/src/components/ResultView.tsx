import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ExtractionResult, RunOrigin, SourceDocument as SourceDoc, VerifiedSpan } from '../lib/types';
import { findEvidence } from '../lib/verify';
import { toEnvelope } from '../lib/contract';
import { ActionCardView } from './ActionCardView';
import type { ContactStatusView } from './ActionCardView';
import { ExportGate } from './ExportGate';
import { FailureView } from './FailureView';
import { SourceDocument } from './SourceDocument';
import type { EvidenceItem, PhotoEvidence } from './SourceDocument';
import { mapSpanToPhotoLines } from './SourceDocument';
import { WorkflowPanel } from './WorkflowPanel';
import { AlertTriangleIcon, ArrowLeftIcon, CheckCircleIcon } from './icons';

export type TimingOrigin = 'capture' | 'file' | 'submission' | 'sample';

export interface ResultViewProps {
  result: ExtractionResult;
  /** Corrected still + OCR geometry from Agent 1's photo handoff. */
  photo?: PhotoEvidence;
  /**
   * Checked spans keyed by fact id, uniquely resolved by Agent 2's resolver.
   * Used instead of findEvidence whenever a photo is present.
   */
  checkedSpans?: Record<string, VerifiedSpan | null>;
  /** Checked printed contact + synthetic reference comparison (Agent 2's lane). */
  contact?: ContactStatusView;
  /** True while the contact check is still in flight, so timing waits for it. */
  contactPending?: boolean;
  /** performance.now() at capture confirmation / file acceptance / submit. */
  timingStart?: number;
  timingOrigin?: TimingOrigin;
  /**
   * Unique-span resolver for photo results (Agent 2's export). If omitted on a
   * photo result, facts have no span and no box is drawn — never first-match.
   */
  resolveSpan?: (source: SourceDoc, excerpt: string | null) => VerifiedSpan | null;
  onRestart: () => void;
  /** Explicit sample-playback offer on live failure. Never called automatically. */
  onSample?: () => void;
}

interface TimingState {
  firstFactMs: number | null;
  finalCardMs: number | null;
}

function factFieldToEvidenceId(field: string): string | null {
  if (field === 'deadline') return 'deadline';
  if (field === 'sender') return 'sender';
  if (field.startsWith('amounts[') && field.endsWith(']')) return `amount-${field.slice(8, -1)}`;
  if (field.startsWith('required_actions[') && field.endsWith(']')) return `action-${field.slice(17, -1)}`;
  return null;
}

/**
 * Result: action card beside the original letter (stacked on small screens).
 * A fact's "Found in letter" control highlights its exact source line or photo
 * lines and announces it — sighted, keyboard, and screen-reader users get the
 * same answer. Focus stays on the control that was activated.
 */
export function ResultView({
  result,
  photo,
  checkedSpans,
  contact,
  contactPending = false,
  timingStart,
  timingOrigin = 'submission',
  resolveSpan,
  onRestart,
  onSample,
}: ResultViewProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [timing, setTiming] = useState<TimingState>({ firstFactMs: null, finalCardMs: null });
  const today = useMemo(() => new Date(), []);
  const envelope = useMemo(() => toEnvelope(result), [result]);
  const rootRef = useRef<HTMLDivElement>(null);
  const previousResult = useRef<ExtractionResult>(result);

  useEffect(() => {
    if (previousResult.current !== result) {
      previousResult.current = result;
      setActiveId(null);
      setAnnouncement('');
    }
  }, [result]);

  // Reset elapsed measurements whenever a new result is shown.
  useEffect(() => {
    setTiming({ firstFactMs: null, finalCardMs: null });
  }, [result]);

  // Measure end-to-end rendering after the DOM has committed. Both targets
  // are checked in the same animation frame; if they render together, the
  // caller shows one honest elapsed time.
  useEffect(() => {
    if (result.kind !== 'card' || timingStart == null) return;
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      const root = rootRef.current;
      if (!root) return;
      const now = performance.now();
      const hasFact = root.querySelector('[data-checked-fact]') !== null;
      const hasFinal = root.querySelector('[data-final-card]') !== null && !contactPending;
      setTiming((prev) => {
        const firstFactMs = prev.firstFactMs ?? (hasFact ? now - timingStart : null);
        const finalCardMs = prev.finalCardMs ?? (hasFinal ? now - timingStart : null);
        if (firstFactMs === prev.firstFactMs && finalCardMs === prev.finalCardMs) return prev;
        return { firstFactMs, finalCardMs };
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [result, timingStart, contactPending, contact]);

  const photoMode = photo !== undefined;

  const evidence = useMemo<EvidenceItem[]>(() => {
    if (result.kind !== 'card') return [];
    const { card, source } = result;
    const fromText = (excerpt: string | null): VerifiedSpan | null => {
      const s = findEvidence(source, excerpt);
      return s.kind === 'verified' ? s.span : null;
    };
    const checked = (id: string, excerpt: string | null): VerifiedSpan | null => {
      if (photoMode) {
        // A photo box is only ever drawn from a uniquely-resolved checked span.
        // Never use the legacy first-match findEvidence as photo proof.
        if (checkedSpans) return checkedSpans[id] ?? null;
        if (resolveSpan) return resolveSpan(source, excerpt);
        return null;
      }
      if (resolveSpan) return resolveSpan(source, excerpt);
      return fromText(excerpt);
    };
    // Prioritize the appeal deadline and printed phone number; amounts next.
    const items: EvidenceItem[] = [
      { id: 'deadline', label: 'the deadline', span: checked('deadline', card.deadline.evidence) },
    ];
    if (contact?.printed) {
      // The printed contact's span comes from Agent 2's checked contact only.
      items.push({ id: 'contact', label: 'the printed phone number', span: contact.printed.span });
    }
    card.amounts.forEach((a, i) => {
      items.push({ id: `amount-${i}`, label: a.label.toLowerCase(), span: checked(`amount-${i}`, a.evidence) });
    });
    card.required_actions.forEach((r, i) => {
      items.push({ id: `action-${i}`, label: `step ${i + 1}`, span: checked(`action-${i}`, r.evidence) });
    });
    items.push({ id: 'sender', label: 'the sender', span: checked('sender', card.sender.evidence) });
    return items;
  }, [result, photoMode, checkedSpans, resolveSpan, contact]);

  const report = result.kind === 'card' ? result.report : undefined;
  const judgePath = photo !== undefined || contact !== undefined;
  const displayFacts = useMemo(() => {
    if (!report || result.kind !== 'card') return [];
    if (!judgePath) return report.facts;
    const byId = new Map(evidence.map((e) => [e.id, e]));
    return report.facts.map((fact) => {
      const id = factFieldToEvidenceId(fact.field);
      if (!id) return fact;
      return { ...fact, status: byId.get(id)?.span ? ('verified' as const) : ('unverified' as const) };
    });
  }, [report, result.kind, judgePath, evidence]);

  function onEvidence(id: string) {
    const item = evidence.find((e) => e.id === id);
    if (!item?.span) return;
    if (activeId === id) {
      setActiveId(null);
      setAnnouncement('Highlight cleared.');
      return;
    }
    setActiveId(id);
    if (photo && result.kind === 'card') {
      const mapping = mapSpanToPhotoLines(item.span, photo, result.source.text);
      if (mapping.kind === 'ok') {
        setAnnouncement(`Highlighted on the photo: “${item.span.excerpt}” — the line that supports ${item.label}.`);
      } else {
        setAnnouncement(
          `Shown in the letter text: “${item.span.excerpt}” — couldn’t place this line on the photo.`,
        );
      }
    } else {
      setAnnouncement(
        `Highlighted in the original letter: “${item.span.excerpt}” — the line that supports ${item.label}.`,
      );
    }
  }

  if (result.kind === 'failure') {
    // Only an upstream/reading failure offers sample playback. A page-quality
    // refusal (cropped, blurry, conflicting) already read the page; it asks for
    // a better photo instead of implying live reading broke.
    const offerSample =
      result.origin?.mode !== 'fixture' &&
      result.failure === 'needs_human_review' &&
      result.source === null;
    const photoPath = photo !== undefined || timingOrigin === 'capture';
    return (
      <div className="page page--wide" ref={rootRef} data-result-kind="failure">
        <Toolbar onRestart={onRestart}>
          <OriginBadge origin={result.origin} />
        </Toolbar>
        <FailureView
          failure={result}
          onRestart={onRestart}
          onSample={offerSample && onSample ? onSample : undefined}
          photoPath={photoPath}
        />
      </div>
    );
  }

  const matched = displayFacts.filter((f) => f.status === 'verified').length;
  const allFound = report?.accepted === true && matched === displayFacts.length;
  const showElapsed = timingOrigin !== 'sample' && result.origin?.mode !== 'fixture';

  return (
    <div
      className="page page--wide"
      ref={rootRef}
      data-result-kind="card"
      data-judge-path={judgePath ? 'true' : 'false'}
    >
      <Toolbar onRestart={onRestart} current={result.source.label}>
        <OriginBadge origin={result.origin} />
        {showElapsed ? (
          <ElapsedBadge timing={timing} timingStart={timingStart} timingOrigin={timingOrigin} />
        ) : null}
        {report ? (
          allFound ? (
            <span className="toolbar-status" data-tone="success">
              <CheckCircleIcon size={16} /> Found in letter · {matched}/{displayFacts.length} facts
            </span>
          ) : (
            <span className="toolbar-status" data-tone="danger">
              <AlertTriangleIcon size={16} /> Couldn't confirm some facts
            </span>
          )
        ) : null}
      </Toolbar>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <div className="result-layout">
        <div className="result-main">
          <ActionCardView
            card={result.card}
            report={report}
            evidence={evidence}
            activeId={activeId}
            onEvidence={onEvidence}
            today={today}
            contact={contact}
            contactPending={contactPending}
            facts={displayFacts}
          />
          {/* The appeal workflow stays out of the photo judge path; legacy flow is untouched. */}
          {judgePath ? null : <WorkflowPanel envelope={envelope} />}
          <ExportGate card={result.card} report={report} source={result.source} />
        </div>
        <SourceDocument
          source={result.source}
          evidence={evidence}
          activeId={activeId}
          flaggedLines={report?.injection.matches.map((m) => m.line) ?? []}
          photo={photo}
        />
      </div>
    </div>
  );
}

/**
 * Always says where the result came from, in words — so sample playback is
 * never mistaken for a live model answer. The latency here is the upstream
 * model call only; end-to-end elapsed time is shown separately.
 */
export function originLabel(origin: RunOrigin | undefined): string {
  if (origin?.mode === 'live') {
    const parts = ['Live AI reading'];
    if (origin.routed_model) parts.push(origin.routed_model);
    if (typeof origin.latency_ms === 'number') parts.push(`upstream ${(origin.latency_ms / 1000).toFixed(1)} s`);
    if (typeof origin.cost_usd === 'number') parts.push(`$${origin.cost_usd.toFixed(5)}`);
    return parts.join(' · ');
  }
  if (origin?.mode === 'fixture') return 'Sample playback · no AI call';
  return 'Not read · no AI call';
}

function OriginBadge({ origin }: { origin: RunOrigin | undefined }) {
  return (
    <span className="toolbar-origin" data-origin={origin?.mode ?? 'none'}>
      {originLabel(origin)}
    </span>
  );
}

function formatElapsed(ms: number): string {
  if (ms < 100) return '<0.1 s';
  return `${(ms / 1000).toFixed(1)} s`;
}

function elapsedFromLabel(origin: TimingOrigin): string {
  switch (origin) {
    case 'capture':
      return 'photo acceptance';
    case 'file':
      return 'file acceptance';
    case 'sample':
      return 'sample start';
    default:
      return 'submit';
  }
}

function ElapsedBadge({
  timing,
  timingStart,
  timingOrigin,
}: {
  timing: TimingState;
  timingStart: number | undefined;
  timingOrigin: TimingOrigin;
}) {
  if (timingStart == null) return null;
  const { firstFactMs, finalCardMs } = timing;
  if (firstFactMs == null && finalCardMs == null) return null;
  const from = elapsedFromLabel(timingOrigin);
  const sameFrame =
    firstFactMs != null && finalCardMs != null && Math.abs(finalCardMs - firstFactMs) < 1;
  const single = sameFrame || (firstFactMs == null && finalCardMs != null);
  let text: string;
  if (sameFrame) {
    text = `Result in ${formatElapsed(finalCardMs!)} from ${from}`;
  } else if (firstFactMs != null && finalCardMs != null) {
    text = `First fact ${formatElapsed(firstFactMs)} · Final card ${formatElapsed(finalCardMs)} from ${from}`;
  } else if (firstFactMs != null) {
    text = `First fact ${formatElapsed(firstFactMs)} from ${from} · checking contact`;
  } else {
    text = `Result in ${formatElapsed(finalCardMs!)} from ${from}`;
  }
  return (
    <span
      className="toolbar-elapsed"
      data-elapsed={single ? 'single' : 'split'}
      data-first-ms={firstFactMs ?? undefined}
      data-final-ms={finalCardMs ?? undefined}
      title="End-to-end time: includes photo reading, checking, and rendering. Not the model's upstream latency."
    >
      {text}
    </span>
  );
}

function Toolbar({
  onRestart,
  current,
  children,
}: {
  onRestart: () => void;
  current?: string;
  children?: ReactNode;
}) {
  return (
    <nav className="result-toolbar" aria-label="Result">
      <div className="crumbs">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onRestart}>
          <ArrowLeftIcon size={14} /> New letter
        </button>
        {current ? (
          <>
            <span className="crumbs-sep" aria-hidden="true">
              /
            </span>
            <span className="crumbs-current">{current}</span>
          </>
        ) : null}
      </div>
      <div className="toolbar-meta">{children}</div>
    </nav>
  );
}
