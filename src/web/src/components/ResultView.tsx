import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { ExtractionResult, RunOrigin, VerifiedSpan } from '../lib/types';
import type { PhotoEvidence } from '../lib/photo';
import { findEvidence, formatDeadlineDate, resolveUniqueSpan, verifyDemoAmount, verifyDemoDeadline } from '../lib/verify';
import { checkPrintedContact } from '../lib/contact-check';
import { JUDGE_DEMO_ISSUER_KEY } from '../lib/reference/judge-directory';
import { toEnvelope } from '../lib/contract';
import { ActionCardView, SourceControl } from './ActionCardView';
import { ContactCheck } from './ContactCheck';
import { ExportGate } from './ExportGate';
import { FailureView } from './FailureView';
import { SourceDocument, type EvidenceItem } from './SourceDocument';
import { WorkflowPanel } from './WorkflowPanel';
import { AlertTriangleIcon, ArrowLeftIcon, CheckCircleIcon } from './icons';

type CardResult = Extract<ExtractionResult, { kind: 'card' }>;
type Refusal = Extract<ExtractionResult, { kind: 'failure' }>;

interface ResultProps {
  result: ExtractionResult;
  photo?: PhotoEvidence;
  /** Set at confirmation, even if the server sends no displayable still. */
  photoStartedAt?: number;
  onRestart: () => void;
  onSample: () => void;
}

export function ResultView({ result, photo, photoStartedAt, onRestart, onSample }: ResultProps) {
  const photoPath = photoStartedAt !== undefined;
  if (result.kind === 'failure') {
    const offer = result.readingFailed || (result.origin?.mode !== 'fixture' &&
      result.failure === 'needs_human_review' && result.source === null);
    return <RefusalResult failure={result} photoPath={photoPath} onRestart={onRestart} onSample={offer ? onSample : undefined} />;
  }
  if (!photoPath) return <TextResult result={result} onRestart={onRestart} />;

  if (result.source.language === 'el') {
    return <RefusalResult photoPath onRestart={onRestart} failure={{
      kind: 'failure', failure: 'needs_human_review', source: result.source, origin: result.origin,
      message: 'The fictional photo demo checks English US letters only.',
      recovery: ['Use the text intake for your synthetic Greek letter.'],
    }} />;
  }
  const deadline = verifyDemoDeadline(result.card, result.source);
  const needsAppealDate = /\bappeal\b/i.test(result.source.text);
  const conflict = result.report?.failure_state === 'conflicting_information';
  const unsafe = result.report?.injection.detected || conflict || result.card.failure_state === 'conflicting_information';
  if (unsafe || (needsAppealDate && !deadline) || result.card.failure_state !== 'none') {
    const scan = !unsafe && ((needsAppealDate && !deadline) || result.card.failure_state === 'needs_better_scan');
    return <RefusalResult photoPath onRestart={onRestart} failure={{
      kind: 'failure',
      failure: scan ? 'needs_better_scan' : 'needs_human_review',
      origin: result.origin,
      source: result.source,
      message: scan && needsAppealDate ? 'Couldn’t confirm the appeal deadline from this photo.' :
        'Couldn’t confirm enough from this photo to show a card.',
      recovery: ['If you can’t make out the important lines, ask a person to read the original with you.'],
    }} />;
  }
  return <PhotoResult result={result} photo={photo} deadline={deadline} startedAt={photoStartedAt} onRestart={onRestart} />;
}

function RefusalResult({ failure, photoPath, onRestart, onSample }: {
  failure: Refusal; photoPath: boolean; onRestart: () => void; onSample?: () => void;
}) {
  return (
    <div className="page page--wide" data-result-kind="failure">
      <Toolbar onRestart={onRestart}><OriginBadge origin={failure.origin} /></Toolbar>
      <FailureView failure={failure} photoPath={photoPath} onRestart={onRestart} onSample={onSample} />
    </div>
  );
}

function useEvidenceSelection(evidence: EvidenceItem[]) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  function onEvidence(id: string) {
    const item = evidence.find((e) => e.id === id);
    if (!item?.span) return;
    setActiveId(activeId === id ? null : id);
    setAnnouncement(activeId === id ? 'Highlight cleared.' :
      `Found in letter: “${item.span.excerpt}” — excerpt for ${item.label}.`);
  }
  return { activeId, onEvidence, announcement };
}

function PhotoResult({ result, photo, deadline, startedAt, onRestart }: {
  result: CardResult; photo?: PhotoEvidence; deadline: VerifiedSpan | null; startedAt: number; onRestart: () => void;
}) {
  const { card, source } = result;
  const { contact, amounts, evidence } = useMemo(() => {
    // Re-anchor the typed proxy result and reject any disagreement between its
    // formatted/normalized number and the exact printed span.
    const checked = result.checkedContact;
    const span = checked && resolveUniqueSpan(source, checked.span.excerpt);
    const contact = checked && span && span.start === checked.span.start && span.end === checked.span.end &&
      span.excerpt === checked.display ? checkPrintedContact(source, span.excerpt, checked.normalized) ?? undefined : undefined;
    const amounts = card.amounts.map((amount, i) => ({
      id: `amount-${i}`, label: 'the amount due', span: verifyDemoAmount(amount, source),
    }));
    const evidence: EvidenceItem[] = [
      { id: 'deadline', label: 'the deadline', span: deadline },
      { id: 'contact', label: 'the printed phone number', span: contact?.span ?? null },
      ...amounts,
    ];
    return { contact, amounts, evidence };
  }, [source, result.checkedContact, deadline, card.amounts]);
  const deadlinePassed = deadline && card.deadline.date &&
    new Date(`${card.deadline.date}T23:59:59.999`).getTime() < Date.now();
  const { activeId, onEvidence, announcement } = useEvidenceSelection(evidence);
  const hasFact = evidence.some(({ span }) => span !== null);
  const [elapsed, setElapsed] = useState<number>();
  useEffect(() => {
    if (result.origin?.mode !== 'live') return;
    // All facts and the synchronous contact comparison commit together. Wait
    // through a paint opportunity instead of reporting proxy/header latency.
    let next = 0;
    const frame = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => setElapsed(performance.now() - startedAt));
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(next); };
  }, [result.origin?.mode, startedAt]);

  function control(item: EvidenceItem) {
    return <SourceControl evidenceId={item.id} label={item.label} evidence={item} activeId={activeId} onEvidence={onEvidence} />;
  }

  // Do not render the model's summary, urgency, actions, labels, warnings or
  // report prose: they can repeat withheld values in arbitrary formats. The
  // local result uses checked fields and static guidance only. No photo draft
  // or export is produced; the frozen v1 text workflow stays unchanged.
  return (
    <div className="page page--wide" data-result-kind="card" data-judge-path="true">
      <Toolbar onRestart={onRestart}>
        <OriginBadge origin={result.origin} />
        {elapsed !== undefined ? (
          <span className="toolbar-elapsed" data-elapsed="single" data-first-ms={hasFact ? elapsed : undefined} data-final-ms={elapsed}>
            Result in {elapsed < 100 ? '<0.1' : (elapsed / 1000).toFixed(1)} s from photo acceptance
          </span>
        ) : null}
      </Toolbar>
      <p className="sr-only" role="status">{announcement}</p>
      <div className="result-layout">
        <div className="result-main" data-final-card>
          <article className="card" aria-labelledby="photo-result-title">
            <header className="card-head">
              <h1 id="photo-result-title" className="card-title" data-view-heading tabIndex={-1}>
                {deadline ? 'Appeal deadline in this letter' : 'What I could check in the photo'}
              </h1>
              <p className="card-summary">These details are from the printed page. They don’t establish that the letter is genuine.</p>
            </header>
            <div className="keyfacts">
              <div className="keyfact">
                <h2 className="keyfact-label">Appeal deadline</h2>
                {deadline ? <p className="keyfact-value">{formatDeadlineDate(card.deadline.date)}</p> : null}
                {deadlinePassed ? <p className="keyfact-none">This printed date has already passed.</p> : null}
                {control(evidence[0])}
              </div>
              {amounts.map((item) => (
                <div className="keyfact" key={item.id}>
                  <h2 className="keyfact-label">Amount due in letter</h2>
                  {item.span ? <p className="keyfact-value">{item.span.excerpt.match(/\$\s*[\d,]+(?:\.\d{2})?/)?.[0]}</p> : null}
                  {control(item)}
                </div>
              ))}
            </div>
            <section className="card-section" aria-labelledby="photo-next-title">
              <h2 id="photo-next-title" className="section-heading">What to check next</h2>
              <p>{deadlinePassed ? 'Ask the issuer through an independent channel whether you still have options.' :
                deadline ? 'If you want to appeal, check how to send it and confirm the instructions independently.' :
                'Check the original letter and use an independent contact before calling or paying.'}</p>
            </section>
          </article>
          <ContactCheck contact={contact} issuerKey={JUDGE_DEMO_ISSUER_KEY}
            onShowInLetter={contact ? () => onEvidence('contact') : undefined} active={activeId === 'contact'} />
        </div>
        <SourceDocument source={source} evidence={evidence} activeId={activeId} photo={photo} />
      </div>
    </div>
  );
}

function TextResult({ result, onRestart }: { result: CardResult; onRestart: () => void }) {
  const { card, report, source } = result;
  const evidence = [
    { id: 'deadline', label: 'the deadline', quote: card.deadline.evidence },
    ...card.amounts.map((a, i) => ({ id: `amount-${i}`, label: a.label.toLowerCase(), quote: a.evidence })),
    ...card.required_actions.map((r, i) => ({ id: `action-${i}`, label: `step ${i + 1}`, quote: r.evidence })),
    { id: 'sender', label: 'the sender', quote: card.sender.evidence },
  ].map(({ id, label, quote }) => {
    const status = findEvidence(source, quote);
    return { id, label, span: status.kind === 'verified' ? status.span : null };
  });
  const { activeId, onEvidence, announcement } = useEvidenceSelection(evidence);
  return (
    <div className="page page--wide" data-result-kind="card">
      <Toolbar onRestart={onRestart} current={source.label}>
        <OriginBadge origin={result.origin} />
        {report ? report.accepted ? (
          <span className="toolbar-status" data-tone="success">
            <CheckCircleIcon size={16} /> Found in letter · {report.facts.filter((f) => f.status === 'verified').length}/{report.facts.length} facts
          </span>
        ) : <span className="toolbar-status" data-tone="danger"><AlertTriangleIcon size={16} /> Couldn't confirm some facts</span> : null}
      </Toolbar>
      <p className="sr-only" role="status">{announcement}</p>
      <div className="result-layout">
        <div className="result-main">
          <ActionCardView card={card} report={report} evidence={evidence} activeId={activeId} onEvidence={onEvidence} today={new Date()} />
          <WorkflowPanel envelope={toEnvelope(result)} />
          <ExportGate card={card} report={report} source={source} />
        </div>
        <SourceDocument source={source} evidence={evidence} activeId={activeId}
          flaggedLines={report?.injection.matches.map((m) => m.line)} />
      </div>
    </div>
  );
}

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
