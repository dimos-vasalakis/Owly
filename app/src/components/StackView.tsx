import { useEffect, useState } from 'react';
import type { CardLanguage } from '../lib/card-translation';
import { formatIsoDate } from '../lib/ui-copy';
import { findEvidence } from '../lib/verify';
import { STACK_COPY } from '../lib/stack/copy';
import { formatPageRange } from '../lib/stack/grouping';
import { hasBlockingTrap, isHostileExtraction } from '../lib/stack/handoff';
import { STACK_MAX_ACTIONABLE } from '../lib/stack/types';
import type { StackLetterResult, StackPageKind, StackProgressSnapshot } from '../lib/stack/types';
import { LanguageSwitch } from './VerdictParts';
import {
  AlertOctagonIcon,
  AlertTriangleIcon,
  ArchiveIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ClockIcon,
  FileTextIcon,
  ShieldAlertIcon,
} from './icons';

interface StackViewProps {
  snapshot: StackProgressSnapshot;
  onRestart: () => void;
  onCancel: () => void;
  onOpenLetter: (letter: StackLetterResult) => void;
  onCheckReceipt: (letter: StackLetterResult) => void;
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function KindIcon({ kind }: { kind: StackPageKind }) {
  switch (kind) {
    case 'payment_demand':
      return <AlertOctagonIcon size={15} />;
    case 'deadline_or_action':
      return <ClockIcon size={15} />;
    case 'informational':
      return <FileTextIcon size={15} />;
    default:
      return <ArchiveIcon size={15} />;
  }
}

function kindTone(kind: StackPageKind): 'danger' | 'warning' | 'neutral' {
  if (kind === 'payment_demand') return 'danger';
  if (kind === 'deadline_or_action') return 'warning';
  return 'neutral';
}

function LiveElapsed({ running, wallTimeMs }: { running: boolean; wallTimeMs: number }) {
  const [startOffset] = useState(() => performance.now() - wallTimeMs);
  const [liveMs, setLiveMs] = useState(wallTimeMs);

  useEffect(() => {
    if (!running) {
      setLiveMs(wallTimeMs);
      return;
    }
    let raf = 0;
    const tick = () => {
      setLiveMs(Math.max(wallTimeMs, Math.round(performance.now() - startOffset)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, wallTimeMs, startOffset]);

  return <span className="mono">{formatSeconds(running ? liveMs : wallTimeMs)}</span>;
}

/**
 * Stack Overview: progressive multi-page PDF / multi-photo triage screen in
 * the Daylight Owl aesthetic. Shows live speed telemetry, urgent letters first
 * with grounded facts and receipt hand-off, and collapses irrelevant pages.
 */
export function StackView({
  snapshot,
  onRestart,
  onCancel,
  onOpenLetter,
  onCheckReceipt,
}: StackViewProps) {
  const [language, setLanguage] = useState<CardLanguage>('en');
  const copy = STACK_COPY[language];
  const { stage, telemetry, actionable, informational, irrelevant, error } = snapshot;
  const errorText = error ? copy.errorText(error) ?? { message: error.message, recovery: error.recovery } : null;
  const isRunning = stage === 'reading' || stage === 'classifying' || stage === 'extracting';

  const headingText =
    stage === 'reading'
      ? copy.readingTitle
      : stage === 'classifying'
        ? copy.classifyingTitle
        : stage === 'extracting'
          ? copy.extractingTitle
          : stage === 'cancelled'
            ? copy.cancelledTitle
            : stage === 'error'
              ? copy.errorTitle
              : copy.doneTitle(actionable.length, telemetry.paymentCount);

  const progressPct =
    telemetry.totalPages > 0
      ? Math.min(
          100,
          Math.round(
            ((telemetry.pagesRead * 0.4 +
              telemetry.pagesClassified * 0.4 +
              (telemetry.actionableFound > 0
                ? (telemetry.actionableExtracted / Math.min(telemetry.actionableFound, STACK_MAX_ACTIONABLE)) *
                  telemetry.totalPages *
                  0.2
                : stage === 'done'
                  ? telemetry.totalPages * 0.2
                  : 0)) /
              telemetry.totalPages) *
              100,
          ),
        )
      : 0;

  return (
    <div className="stack enter" data-stage={stage} lang={language}>
      <div className="stack-toolbar">
        <button type="button" className="back-link" onClick={onRestart}>
          <ArrowLeftIcon size={15} /> {copy.backHome}
        </button>
        <div className="stack-toolbar-right">
          {isRunning ? (
            <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
              {copy.cancel}
            </button>
          ) : null}
          <LanguageSwitch language={language} pending={null} label={copy.languageLabel} onSelect={setLanguage} />
        </div>
      </div>

      <header className="sv-head">
        <p className="stack-source">{snapshot.sourceName}</p>
        <h1 className="sv-title" data-view-heading tabIndex={-1}>
          {headingText}
        </h1>

        {stage !== 'error' && stage !== 'cancelled' ? (
          <div className="stack-summary" role="status" aria-live="polite" data-testid="stack-summary">
            <p className="stack-summary-line">
              {stage === 'done' ? (
                <>
                  <span className="mono">{telemetry.totalPages}</span>{' '}
                  {copy.summaryLine(
                    telemetry.totalPages,
                    formatSeconds(telemetry.wallTimeMs),
                    actionable.length,
                    telemetry.paymentCount,
                  ).replace(/^\d+\s+/, '')}
                </>
              ) : (
                <>
                  {copy.progressLine(telemetry.pagesRead, telemetry.totalPages, telemetry.pagesClassified)} ·{' '}
                  <LiveElapsed running={isRunning} wallTimeMs={telemetry.wallTimeMs} />
                </>
              )}
            </p>
            {telemetry.pagesRead > 0 ? (
              <p className="stack-meta">
                <span>{copy.ocrBreakdown(telemetry.textPages, telemetry.ocrPages)}</span>
                {telemetry.models.length > 0 ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="mono">{telemetry.models.join(', ')}</span>
                  </>
                ) : null}
                {telemetry.costUsd !== null ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="mono">${telemetry.costUsd.toFixed(4)}</span>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        ) : null}

        {isRunning ? (
          <div className="stack-progress-wrap">
            <div
              className="stack-progress-track"
              role="progressbar"
              aria-label={headingText}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
            >
              <div className="stack-progress-fill" style={{ width: `${Math.max(6, progressPct)}%` }} />
            </div>
            {snapshot.pages.length > 0 ? (
              <ul className="stack-live-strip" aria-hidden="true">
                {snapshot.pages.slice(0, 60).map((p) => {
                  const cls = snapshot.classifications[p.index];
                  const state = cls
                    ? cls.kind === 'payment_demand'
                      ? 'payment'
                      : cls.kind === 'deadline_or_action'
                        ? 'action'
                        : cls.kind === 'informational'
                          ? 'info'
                          : 'ignore'
                    : 'read';
                  return <li key={p.index} className="stack-dot" data-state={state} title={`Page ${p.index}`} />;
                })}
              </ul>
            ) : null}
          </div>
        ) : null}
      </header>

      {errorText ? (
        <section className="stack-error" role="alert">
          <div className="stack-error-icon" aria-hidden="true">
            <AlertTriangleIcon size={20} />
          </div>
          <div className="stack-error-body">
            <p className="stack-error-msg">{errorText.message}</p>
            {errorText.recovery.length > 0 ? (
              <ul className="stack-error-list">
                {errorText.recovery.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            ) : null}
            <div className="stack-error-actions">
              <button type="button" className="btn btn--primary" onClick={onRestart}>
                {copy.tryAgain}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {!error && actionable.length > 0 ? (
        <section className="sv-section" aria-labelledby="stack-actionable-heading">
          <h2 id="stack-actionable-heading" className="stack-section-title">
            {copy.actionableHeading}
          </h2>
          <ol className="stack-letters">
            {actionable.map((letter) => {
              const range = formatPageRange(letter.group.pages);
              const multi = letter.group.pages.length > 1;
              const pageBadge = copy.pageLabel(range, multi);
              const cardResult = letter.extraction?.kind === 'card' ? letter.extraction : null;
              const card = cardResult?.card ?? null;
              const source = cardResult?.source ?? null;
              const accepted = !cardResult?.report || cardResult.report.accepted;
              const hostile = isHostileExtraction(letter.extraction) || letter.group.injectionDetected;
              const blocked = hostile || hasBlockingTrap(letter.extraction);
              const trapsCount = letter.extraction?.traps?.length ?? 0;

              // Only surface facts grounded in source text on accepted, non-blocked cards.
              const verifiedSender =
                !blocked && accepted && card && source && card.sender.name &&
                findEvidence(source, card.sender.evidence).kind === 'verified'
                  ? card.sender.name
                  : null;
              const primaryAmount =
                !blocked && accepted && card && source
                  ? card.amounts.find(
                      (a) =>
                        typeof a.value === 'string' &&
                        a.value.trim().length > 0 &&
                        findEvidence(source, a.evidence).kind === 'verified',
                    ) ?? null
                  : null;
              const verifiedDeadline =
                !blocked && accepted && card && source && card.deadline.date &&
                findEvidence(source, card.deadline.evidence).kind === 'verified'
                  ? formatIsoDate(card.deadline.date, language)
                  : null;
              const hasVerifiedFacts = Boolean(verifiedSender || primaryAmount?.value || verifiedDeadline);

              const title = blocked
                ? copy.blockedTitle
                : card?.document_type ?? verifiedSender ?? letter.group.why;
              const bodyCopy = blocked
                ? copy.blockedBody
                : card?.summary_plain_language ?? letter.group.why;
              const tone = blocked ? 'danger' : kindTone(letter.group.kind);

              return (
                <li
                  key={letter.group.id}
                  className="stack-letter"
                  data-kind={letter.group.kind}
                  data-status={letter.status}
                  data-tone={tone}
                >
                  <article className="stack-letter-card">
                    <div className="stack-letter-top">
                      <span className="stack-page-pill mono">{pageBadge}</span>
                      <span className="stack-kind-pill" data-tone={tone}>
                        <KindIcon kind={letter.group.kind} />
                        <span>{copy.kinds[letter.group.kind]}</span>
                      </span>
                      {hostile ? (
                        <span className="stack-kind-pill" data-tone="danger">
                          <ShieldAlertIcon size={14} />
                          <span>{copy.hostileWarning}</span>
                        </span>
                      ) : trapsCount > 0 ? (
                        <span className="stack-kind-pill" data-tone="warning">
                          <AlertTriangleIcon size={14} />
                          <span>{copy.trapsCount(trapsCount)}</span>
                        </span>
                      ) : null}
                    </div>

                    <h3 className="stack-letter-title">{title}</h3>
                    <p className="stack-letter-why">{bodyCopy}</p>

                    {!blocked && cardResult && !accepted ? (
                      <p className="stack-letter-note">
                        <AlertTriangleIcon size={14} /> {copy.unverifiedNote}
                      </p>
                    ) : null}

                    {letter.status === 'pending' || letter.status === 'extracting' ? (
                      <p className="stack-letter-loading" role="status">
                        <ClockIcon size={15} /> {copy.checkingCard}
                      </p>
                    ) : null}

                    {letter.status === 'skipped_cap' ? (
                      <p className="stack-letter-note">{copy.skippedCapNote(STACK_MAX_ACTIONABLE)}</p>
                    ) : null}

                    {letter.status === 'failed' ? (
                      <p className="stack-letter-note">{copy.cardFailed}</p>
                    ) : null}

                    {hasVerifiedFacts ? (
                      <dl className="stack-facts">
                        {verifiedSender ? (
                          <div>
                            <dt>{copy.fromLabel}</dt>
                            <dd>{verifiedSender}</dd>
                          </div>
                        ) : null}
                        {primaryAmount?.value ? (
                          <div>
                            <dt>{copy.amountLabel}</dt>
                            <dd className="mono">{primaryAmount.value}</dd>
                          </div>
                        ) : null}
                        {verifiedDeadline ? (
                          <div>
                            <dt>{copy.deadlineLabel}</dt>
                            <dd className="mono">{verifiedDeadline}</dd>
                          </div>
                        ) : null}
                      </dl>
                    ) : null}

                    {letter.status === 'ready' && letter.extraction ? (
                      <div className="stack-letter-actions">
                        <button
                          type="button"
                          className="btn btn--secondary"
                          onClick={() => onOpenLetter(letter)}
                        >
                          {copy.openCard} <ArrowRightIcon size={15} />
                        </button>
                        {letter.canCheckReceipt ? (
                          <button
                            type="button"
                            className="btn btn--primary"
                            onClick={() => onCheckReceipt(letter)}
                          >
                            <CheckCircleIcon size={15} /> {copy.checkReceipt}
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {!error && stage === 'done' && actionable.length === 0 ? (
        <section className="stack-empty" role="status">
          <CheckCircleIcon size={20} />
          <p>{copy.noUrgentBody}</p>
        </section>
      ) : null}

      {!error && informational.length > 0 ? (
        <section className="sv-section" aria-labelledby="stack-info-heading">
          <h2 id="stack-info-heading" className="stack-section-title">
            {copy.informationalHeading}
          </h2>
          <ul className="stack-info-list">
            {informational.map((group) => {
              const range = formatPageRange(group.pages);
              return (
                <li key={group.id} className="stack-info-row">
                  <span className="stack-page-pill mono">
                    {copy.pageLabel(range, group.pages.length > 1)}
                  </span>
                  <span className="stack-info-why">{group.why}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {!error && irrelevant.length > 0 ? (
        <details className="stack-ignored">
          <summary className="stack-ignored-summary">
            <span>{copy.ignoredToggle(irrelevant.length)}</span>
            <ChevronDownIcon size={16} className="stack-ignored-chev" />
          </summary>
          <ul className="stack-ignored-list">
            {irrelevant.map((item) => (
              <li key={item.index} className="stack-ignored-row">
                <span className="mono stack-ignored-page">
                  {snapshot.inputKind === 'pdf' ? copy.pageLabel(String(item.index), false) : item.label}
                </span>
                <span className="stack-ignored-why">{item.why}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
