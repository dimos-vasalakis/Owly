import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { ExtractionResult, RunOrigin } from '../lib/types';
import { findEvidence } from '../lib/verify';
import { toEnvelope } from '../lib/contract';
import { ActionCardView } from './ActionCardView';
import { ExportGate } from './ExportGate';
import { FailureView } from './FailureView';
import { SourceDocument } from './SourceDocument';
import type { EvidenceItem } from './SourceDocument';
import { WorkflowPanel } from './WorkflowPanel';
import { ArrowLeftIcon, ShieldAlertIcon, ShieldCheckIcon } from './icons';

/**
 * Result: action card beside the original letter (stacked on small screens).
 * A fact's "Show in letter" control highlights its exact source line and
 * announces it — sighted, keyboard, and screen-reader users get the same answer.
 */
export function ResultView({ result, onRestart }: { result: ExtractionResult; onRestart: () => void }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const today = useMemo(() => new Date(), []);
  const envelope = useMemo(() => toEnvelope(result), [result]);

  const evidence = useMemo<EvidenceItem[]>(() => {
    if (result.kind !== 'card') return [];
    const { card, source } = result;
    const span = (excerpt: string | null) => {
      const s = findEvidence(source, excerpt);
      return s.kind === 'verified' ? s.span : null;
    };
    return [
      { id: 'deadline', label: 'the deadline', span: span(card.deadline.evidence) },
      ...card.amounts.map((a, i) => ({ id: `amount-${i}`, label: a.label.toLowerCase(), span: span(a.evidence) })),
      ...card.required_actions.map((r, i) => ({ id: `action-${i}`, label: `step ${i + 1}`, span: span(r.evidence) })),
      { id: 'sender', label: 'the sender', span: span(card.sender.evidence) },
    ];
  }, [result]);

  function onEvidence(id: string) {
    const item = evidence.find((e) => e.id === id);
    if (!item?.span) return;
    if (activeId === id) {
      setActiveId(null);
      setAnnouncement('Highlight cleared.');
      return;
    }
    setActiveId(id);
    setAnnouncement(`Highlighted in the original letter: “${item.span.excerpt}” — the line that supports ${item.label}.`);
  }

  if (result.kind === 'failure') {
    return (
      <div className="page page--wide">
        <Toolbar onRestart={onRestart}>
          <OriginBadge origin={result.origin} />
        </Toolbar>
        <FailureView failure={result} onRestart={onRestart} />
      </div>
    );
  }

  const report = result.report;
  const matched = report?.facts.filter((f) => f.status === 'verified').length ?? 0;

  return (
    <div className="page page--wide">
      <Toolbar onRestart={onRestart} current={result.source.label}>
        <OriginBadge origin={result.origin} />
        {report ? (
          report.accepted ? (
            <span className="toolbar-status" data-tone="success">
              <ShieldCheckIcon size={16} /> Verified · {matched}/{report.facts.length} facts
            </span>
          ) : (
            <span className="toolbar-status" data-tone="danger">
              <ShieldAlertIcon size={16} /> Needs a person to check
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
          />
          <WorkflowPanel envelope={envelope} />
          <ExportGate card={result.card} report={report} source={result.source} />
        </div>
        <SourceDocument
          source={result.source}
          evidence={evidence}
          activeId={activeId}
          flaggedLines={report?.injection.matches.map((m) => m.line) ?? []}
        />
      </div>
    </div>
  );
}

/**
 * Always says where the result came from, in words — so sample playback is
 * never mistaken for a live model answer.
 */
export function originLabel(origin: RunOrigin | undefined): string {
  if (origin?.mode === 'live') {
    const parts = ['Live AI reading'];
    if (origin.routed_model) parts.push(origin.routed_model);
    if (typeof origin.latency_ms === 'number') parts.push(`${(origin.latency_ms / 1000).toFixed(1)} s`);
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
