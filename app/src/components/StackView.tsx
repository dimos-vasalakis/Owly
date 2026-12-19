import { useEffect, useRef, useState } from 'react';
import type { CardLanguage } from '../lib/card-translation';
import { PHOTO_INTAKE } from '../lib/browser-ocr';
import { formatIsoDate } from '../lib/ui-copy';
import { findEvidence } from '../lib/verify';
import { STACK_COPY } from '../lib/stack/copy';
import { formatPageRange } from '../lib/stack/grouping';
import { checkedLetterForOpen, hasBlockingTrap, isHostileExtraction, requestedAmount, summaryUnderCard } from '../lib/stack/handoff';
import { STACK_MAX_ACTIONABLE } from '../lib/stack/types';
import { STACK_MAX_SUMMARIZED } from '../lib/stack/types';
import { STACK_SAMPLE_NAME } from '../lib/stack/sample';
import { AskPapers } from './AskPapers';
import type { AskPapersState } from './AskPapers';
import type {
  StackDocumentSummary,
  StackLetterGroup,
  StackLetterResult,
  StackPageKind,
  StackProgressSnapshot,
  StackSummaryState,
} from '../lib/stack/types';
import type { StackCopy } from '../lib/stack/copy';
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
import type { ExtractionResult } from '../lib/types';

interface StackViewProps {
  snapshot: StackProgressSnapshot;
  /** Ask state for this pile, kept by the app so it outlives this view. */
  ask: AskPapersState;
  onRestart: () => void;
  onCancel: () => void;
  onOpenLetter: (letter: StackLetterResult) => void;
  onCheckReceipt: (letter: StackLetterResult) => void;
  /** The document shown on its own page, or null for the overview. */
  openDocId: string | null;
  onOpenDoc: (id: string | null) => void;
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

/** The checked card's facts, shown only when grounded and the card is accepted and not blocked. */
function verifiedCardFacts(extraction: ExtractionResult | undefined, blocked: boolean, language: CardLanguage) {
  const cardResult = extraction?.kind === 'card' ? extraction : null;
  const card = cardResult?.card ?? null;
  const source = cardResult?.source ?? null;
  const accepted = !cardResult?.report || cardResult.report.accepted;
  if (blocked || !accepted || !card || !source) return { sender: null, amount: null, deadline: null, accepted };
  const sender = card.sender.name && findEvidence(source, card.sender.evidence).kind === 'verified' ? card.sender.name : null;
  const amount =
    card.amounts.find(
      (a) => typeof a.value === 'string' && a.value.trim().length > 0 && findEvidence(source, a.evidence).kind === 'verified',
    )?.value ?? null;
  const deadline =
    card.deadline.date && findEvidence(source, card.deadline.evidence).kind === 'verified'
      ? formatIsoDate(card.deadline.date, language)
      : null;
  return { sender, amount, deadline, accepted };
}

/** Key points and the page-by-page lines of one summarised document. */
function KeyPointsAndPages({ group, doc, copy, pageName, blocked, withFacts }: {
  group: StackLetterGroup;
  doc: StackDocumentSummary;
  copy: StackCopy;
  pageName: (page: number) => string;
  blocked: boolean;
  withFacts: boolean;
}) {
  const pageLines = doc.pages.length > 0 ? doc.pages : group.pages.map((index) => ({ index, summary: '' }));
  const factsByPage = new Map<number, Array<{ label: string; value: string }>>();
  if (withFacts) {
    for (const f of doc.facts) {
      const list = factsByPage.get(f.page) ?? [];
      list.push(f);
      factsByPage.set(f.page, list);
    }
  }
  return (
    <>
      {!blocked && doc.key_points.length > 0 ? (
        <div className="stack-points">
          <p className="stack-points-title">{copy.keyPointsTitle}</p>
          <ul>
            {doc.key_points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {group.pages.length > 1 && !doc.injection_detected ? (
        <details className="stack-pages">
          <summary className="stack-pages-summary">
            <span>{copy.pagesToggle(group.pages.length)}</span>
            <ChevronDownIcon size={16} className="stack-ignored-chev" />
          </summary>
          <ol className="stack-pages-list">
            {pageLines.map((p) => (
              <li key={p.index} className="stack-page-row">
                <span className="stack-page-pill mono">{pageName(p.index)}</span>
                <div className="stack-page-body">
                  <p>{p.summary || copy.noPageSummary}</p>
                  {(factsByPage.get(p.index) ?? []).length > 0 ? (
                    <p className="stack-page-facts">
                      {(factsByPage.get(p.index) ?? []).map((f) => (
                        <span key={`${f.label}-${f.value}`}>
                          {f.label}: <span className="mono">{f.value}</span>
                        </span>
                      ))}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </>
  );
}

/** How pages and page ranges are named for this input: pages, photos or pasted parts. */
export function stackNamers(snapshot: StackProgressSnapshot, copy: StackCopy) {
  const photos = snapshot.inputKind === 'images';
  const pasted = snapshot.inputKind === 'text';
  const pageName = (page: number) =>
    photos ? copy.photoLabel(page) : pasted ? copy.partLabel(String(page), false) : copy.pageLabel(String(page), false);
  const rangeName = (pages: readonly number[]) =>
    photos && pages.length === 1
      ? copy.photoLabel(pages[0])
      : pasted
        ? copy.partLabel(formatPageRange(pages), pages.length > 1)
        : copy.pageLabel(formatPageRange(pages), pages.length > 1);
  return { pageName, rangeName };
}

/**
 * The stack's summary of a document, shown under its checked card so one page
 * holds everything: the summary, any caution, its facts by page, key points and
 * the page-by-page lines. Never beside a scam (which opens in safe mode with
 * its own warning reasons and highlighted traps), a flagged or a blocked card.
 */
export function StackDocumentSection({ letter, summary, snapshot }: {
  letter: StackLetterResult;
  summary: StackSummaryState | undefined;
  snapshot: StackProgressSnapshot;
}) {
  const copy = STACK_COPY.en;
  const { group } = letter;
  const doc = summaryUnderCard(letter, summary);
  if (!doc) return null;
  const { pageName } = stackNamers(snapshot, copy);
  const multiPage = group.pages.length > 1;
  return (
    <section className="stack-doc-section" aria-labelledby={`stack-doc-${group.id}`}>
      <h2 id={`stack-doc-${group.id}`} className="stack-doc-section-title">{copy.summaryAndPages}</h2>
      <p className="stack-letter-why">{doc.summary}</p>
      {doc.risk.level === 'caution' && doc.risk.reasons.length > 0 ? (
        <div className="stack-risk" data-tone="warning">
          <p className="stack-risk-title">{copy.riskReasonsTitle}</p>
          <ul>
            {doc.risk.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {doc.facts.length > 0 ? (
        <dl className="stack-facts">
          {doc.facts.map((f) => (
            <div key={`${f.label}-${f.value}-${f.page}`}>
              <dt>
                {f.label}
                {multiPage ? <span className="stack-fact-page">{copy.factPage(f.page)}</span> : null}
              </dt>
              <dd className="mono">{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <KeyPointsAndPages group={group} doc={doc} copy={copy} pageName={pageName} blocked={false} withFacts />
    </section>
  );
}

interface DocumentCardProps {
  group: StackLetterGroup;
  summary: StackSummaryState | undefined;
  letter: StackLetterResult | null;
  copy: StackCopy;
  language: CardLanguage;
  pageName: (page: number) => string;
  rangeName: (pages: readonly number[]) => string;
  onOpenLetter: (letter: StackLetterResult) => void;
  onCheckReceipt: (letter: StackLetterResult) => void;
  pages: StackProgressSnapshot['pages'];
  /** 'row': the compact overview entry. 'page': everything, on the document's own page. */
  mode: 'row' | 'page';
  onOpen?: () => void;
}

/**
 * One document in the stack. On the overview it is a compact row: what it is,
 * a two-line summary, the checked facts, any scam warning, and Open (plus the
 * receipt check on a payment notice). Its own page adds the full summary, key
 * points, every warning reason, the page-by-page breakdown and the checked card.
 */
function DocumentCard({ group, summary, letter, copy, language, pageName, rangeName, onOpenLetter, onCheckReceipt, pages, mode, onOpen }: DocumentCardProps) {
  const row = mode === 'row';
  const doc = summary?.status === 'ready' ? summary.summary ?? null : null;
  const risk = doc?.risk.level ?? 'none';
  const hostile = group.injectionDetected || isHostileExtraction(letter?.extraction) || Boolean(doc?.injection_detected);
  const scam = hostile || risk === 'scam';
  const blocked = hostile || hasBlockingTrap(letter?.extraction);
  const card = letter?.extraction?.kind === 'card' ? letter.extraction.card : null;
  const cardFacts = verifiedCardFacts(letter?.extraction, blocked || scam, language);
  const trapsCount = letter?.extraction?.traps?.length ?? 0;

  const title = blocked ? copy.blockedTitle : doc?.title ?? card?.document_type ?? group.why;
  const body = blocked && !doc?.injection_detected ? copy.blockedBody : doc?.summary ?? card?.summary_plain_language ?? group.why;
  const tone = scam || blocked ? 'danger' : risk === 'caution' ? 'warning' : kindTone(group.kind);

  // Card facts first (checked against the printed line), then summary facts not already shown.
  const shown = new Set<string>();
  const facts: Array<{ label: string; value: string; page?: number }> = [];
  if (cardFacts.sender) facts.push({ label: copy.fromLabel, value: cardFacts.sender });
  const payment = group.kind === 'payment_demand';
  const amount = payment ? cardFacts.amount && requestedAmount(letter?.extraction)?.value : cardFacts.amount;
  if (amount) facts.push({ label: payment ? copy.requestedLabel : copy.amountLabel, value: amount });
  if (cardFacts.deadline) facts.push({ label: copy.deadlineLabel, value: cardFacts.deadline });
  facts.forEach((f) => shown.add(f.value.toLowerCase()));
  if (!row && !payment && !scam && !blocked) {
    for (const f of doc?.facts ?? []) {
      if (facts.length >= 6) break;
      if (shown.has(f.value.toLowerCase())) continue;
      shown.add(f.value.toLowerCase());
      facts.push({ label: f.label, value: f.value, page: f.page });
    }
  }

  const multiPage = group.pages.length > 1;
  const receiptUnavailable = payment && !scam && !blocked && doc !== null && letter?.status === 'ready' &&
    card !== null && cardFacts.accepted && !letter.canCheckReceipt;
  const Title = row ? 'h3' : 'h1';
  const reasons = doc && risk !== 'none' ? (row ? doc.risk.reasons.slice(0, 1) : doc.risk.reasons) : [];
  const Wrapper = row ? 'li' : 'div';

  return (
    <Wrapper id={row ? `doc-${group.id}` : undefined} className="stack-letter" data-mode={mode} data-kind={group.kind} data-status={letter?.status ?? summary?.status} data-tone={tone} data-risk={scam ? 'scam' : risk}>
      <article className="stack-letter-card">
        <div className="stack-letter-top">
          <span className="stack-page-pill mono">{rangeName(group.pages)}</span>
          <span className="stack-kind-pill" data-tone={kindTone(group.kind)}>
            <KindIcon kind={group.kind} />
            <span>{copy.kinds[group.kind]}</span>
          </span>
          {scam ? (
            <span className="stack-kind-pill" data-tone="danger">
              <ShieldAlertIcon size={14} />
              <span>{hostile ? copy.hostileWarning : copy.scamLabel}</span>
            </span>
          ) : risk === 'caution' ? (
            <span className="stack-kind-pill" data-tone="warning">
              <AlertTriangleIcon size={14} />
              <span>{copy.cautionLabel}</span>
            </span>
          ) : trapsCount > 0 ? (
            <span className="stack-kind-pill" data-tone="warning">
              <AlertTriangleIcon size={14} />
              <span>{copy.trapsCount(trapsCount)}</span>
            </span>
          ) : null}
        </div>

        <Title className="stack-letter-title" data-view-heading={row ? undefined : true} tabIndex={row ? undefined : -1}>{title}</Title>
        <p className="stack-letter-why">{body}</p>

        {reasons.length > 0 ? (
          <div className="stack-risk" data-tone={risk === 'scam' ? 'danger' : 'warning'}>
            <p className="stack-risk-title">{copy.riskReasonsTitle}</p>
            <ul>
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {letter && !blocked && letter.extraction?.kind === 'card' && !cardFacts.accepted ? (
          <p className="stack-letter-note">
            <AlertTriangleIcon size={14} /> {copy.unverifiedNote}
          </p>
        ) : null}

        {summary?.status === 'pending' || summary?.status === 'summarizing' ? (
          <p className="stack-letter-loading">
            <ClockIcon size={15} /> {copy.summarizing}
          </p>
        ) : letter && (letter.status === 'pending' || letter.status === 'extracting') ? (
          <p className="stack-letter-loading">
            <ClockIcon size={15} /> {copy.checkingCard}
          </p>
        ) : null}
        {summary?.status === 'failed' ? <p className="stack-letter-note">{copy.summaryFailed}</p> : null}
        {summary?.status === 'skipped_cap' ? <p className="stack-letter-note">{copy.notSummarizedNote(STACK_MAX_SUMMARIZED)}</p> : null}
        {letter?.status === 'skipped_cap' ? <p className="stack-letter-note">{copy.skippedCapNote(STACK_MAX_ACTIONABLE)}</p> : null}
        {letter?.status === 'failed' ? <p className="stack-letter-note">{copy.cardFailed}</p> : null}
        {receiptUnavailable ? <p className="stack-letter-note">{copy.receiptUnavailable}</p> : null}

        {facts.length > 0 ? (
          <dl className="stack-facts">
            {facts.map((f) => (
              <div key={`${f.label}-${f.value}`}>
                <dt>
                  {f.label}
                  {f.page && multiPage ? <span className="stack-fact-page">{copy.factPage(f.page)}</span> : null}
                </dt>
                <dd className="mono">{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {!row && doc ? <KeyPointsAndPages group={group} doc={doc} copy={copy} pageName={pageName} blocked={blocked} withFacts={!scam && !blocked} /> : null}

        {(() => {
          const checked = checkedLetterForOpen(letter, summary, pages);
          const receipt = !scam && PHOTO_INTAKE && checked?.canCheckReceipt ? checked : null;
          if (row) {
            return (
              <div className="stack-letter-actions">
                <button type="button" className="btn btn--secondary" data-open-doc onClick={checked ? () => onOpenLetter(checked) : onOpen} aria-label={`${copy.openDocument}: ${title}`}>
                  {copy.openDocument} <ArrowRightIcon size={15} />
                </button>
                {receipt ? (
                  <button type="button" className="btn btn--primary" onClick={() => onCheckReceipt(receipt)}>
                    <CheckCircleIcon size={15} /> {copy.checkReceipt}
                  </button>
                ) : null}
              </div>
            );
          }
          return checked ? (
            <div className="stack-letter-actions">
              <button type="button" className="btn btn--secondary" onClick={() => onOpenLetter(checked)}>
                {copy.openCard} <ArrowRightIcon size={15} />
              </button>
              {receipt ? (
                <button type="button" className="btn btn--primary" onClick={() => onCheckReceipt(receipt)}>
                  <CheckCircleIcon size={15} /> {copy.checkReceipt}
                </button>
              ) : null}
            </div>
          ) : null;
        })()}
      </article>
    </Wrapper>
  );
}

/**
 * Stack overview: every document in a PDF or a pile of photos, summarised
 * page by page in the Daylight Owl look. Documents that need the reader come
 * first with their checked card; likely scams are called out at the top;
 * filler pages collapse.
 */
export function StackView({
  snapshot,
  ask,
  onRestart,
  onCancel,
  onOpenLetter,
  onCheckReceipt,
  openDocId,
  onOpenDoc,
}: StackViewProps) {
  const [language, setLanguage] = useState<CardLanguage>('en');
  const copy = STACK_COPY[language];
  const { stage, telemetry, actionable, informational, irrelevant, summaries, error } = snapshot;
  const errorText = error ? copy.errorText(error) ?? { message: error.message, recovery: error.recovery } : null;
  const isRunning = stage === 'reading' || stage === 'classifying' || stage === 'extracting';
  const documentCount = actionable.length + informational.length;
  const photos = snapshot.inputKind === 'images';
  const { pageName, rangeName } = stackNamers(snapshot, copy);

  // The open document, if it still exists and the run has not failed; otherwise the overview.
  const openLetter = openDocId ? actionable.find((a) => a.group.id === openDocId) ?? null : null;
  const openGroup = error
    ? null
    : openLetter?.group ?? (openDocId ? informational.find((g) => g.id === openDocId) ?? null : null);
  const shownDocId = openGroup?.id ?? null;

  // Opening a document starts at its heading; Back returns to its row.
  const lastOpened = useRef<string | null>(null);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (shownDocId) {
      lastOpened.current = shownDocId;
      window.scrollTo({ top: 0, behavior: 'instant' });
      document.querySelector<HTMLElement>('.stack-letter[data-mode="page"] [data-view-heading]')?.focus({ preventScroll: true });
    } else if (lastOpened.current) {
      const rowEl = document.getElementById(`doc-${lastOpened.current}`);
      lastOpened.current = null;
      if (rowEl) {
        rowEl.scrollIntoView({ block: 'center', behavior: reduce ? 'instant' : 'smooth' });
        rowEl.querySelector<HTMLElement>('[data-open-doc]')?.focus({ preventScroll: true });
      } else {
        document.querySelector<HTMLElement>('.sv-title')?.focus({ preventScroll: true });
      }
    }
  }, [shownDocId]);

  // Likely scams, for the banner at the top.
  const scams = [...actionable.map((a) => a.group), ...informational].filter((g) => {
    const letter = actionable.find((a) => a.group.id === g.id);
    const doc = summaries[g.id]?.summary;
    return g.injectionDetected || doc?.risk.level === 'scam' || isHostileExtraction(letter?.extraction);
  });

  // A scam filed under "for your records" still needs the reader's attention.
  const needYouCount = new Set([...actionable.map((a) => a.group.id), ...scams.map((g) => g.id)]).size;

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
              : copy.doneTitle(documentCount, needYouCount);

  const docWork = Math.min(documentCount, STACK_MAX_SUMMARIZED) + Math.min(actionable.length, STACK_MAX_ACTIONABLE);
  const docDone =
    Object.values(summaries).filter((x) => x.status === 'ready' || x.status === 'failed').length +
    actionable.filter((a) => a.status === 'ready' || a.status === 'failed').length;
  const progressPct =
    telemetry.totalPages > 0
      ? Math.min(
          100,
          Math.round(
            (telemetry.pagesRead / telemetry.totalPages) * 35 +
              (telemetry.pagesClassified / telemetry.totalPages) * 35 +
              (docWork > 0 ? (docDone / docWork) * 30 : stage === 'done' ? 30 : 0),
          ),
        )
      : 0;

  if (openGroup) {
    const otherScams = scams.filter((g) => g.id !== openGroup.id);
    return (
      <div className="stack enter" data-stage={stage} data-view="document" lang={language}>
        <div className="stack-toolbar">
          <button type="button" className="back-link" onClick={() => onOpenDoc(null)}>
            <ArrowLeftIcon size={15} /> {copy.backToAll}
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
        <p className="stack-source">{snapshot.sourceName}</p>
        {otherScams.length > 0 ? (
          <section className="stack-alert" aria-labelledby="stack-alert-title" data-testid="stack-scam-banner">
            <span className="stack-alert-icon" aria-hidden="true">
              <ShieldAlertIcon size={20} />
            </span>
            <div className="stack-alert-body">
              <h2 id="stack-alert-title" className="stack-alert-title">{copy.scamBannerTitle(otherScams.length)}</h2>
              <p>{copy.scamBannerBody}</p>
              <ul className="stack-alert-list">
                {otherScams.map((g) => {
                  const scamLetter = actionable.find((a) => a.group.id === g.id) ?? snapshot.records.find((r) => r.group.id === g.id) ?? null;
                  const openScam = checkedLetterForOpen(scamLetter, summaries[g.id], snapshot.pages);
                  return (
                    <li key={g.id}>
                      <button type="button" onClick={openScam ? () => onOpenLetter(openScam) : () => onOpenDoc(g.id)}>
                        {summaries[g.id]?.summary?.title ?? g.why} · {rangeName(g.pages)}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ) : null}
        <DocumentCard
          group={openGroup}
          summary={summaries[openGroup.id]}
          letter={openLetter ?? snapshot.records.find((r) => r.group.id === openGroup.id) ?? null}
          copy={copy}
          language={language}
          pageName={pageName}
          rangeName={rangeName}
          onOpenLetter={onOpenLetter}
          onCheckReceipt={onCheckReceipt}
          pages={snapshot.pages}
          mode="page"
        />
      </div>
    );
  }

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
                  {copy
                    .summaryLine(telemetry.totalPages, formatSeconds(telemetry.wallTimeMs), documentCount, actionable.length, telemetry.paymentCount)
                    .replace(/^\d+\s+/, '')}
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
                  return <li key={p.index} className="stack-dot" data-state={state} title={pageName(p.index)} />;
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

      {!error && scams.length > 0 ? (
        <section className="stack-alert" aria-labelledby="stack-alert-title" data-testid="stack-scam-banner">
          <span className="stack-alert-icon" aria-hidden="true">
            <ShieldAlertIcon size={20} />
          </span>
          <div className="stack-alert-body">
            <h2 id="stack-alert-title" className="stack-alert-title">{copy.scamBannerTitle(scams.length)}</h2>
            <p>{copy.scamBannerBody}</p>
            <ul className="stack-alert-list">
              {scams.map((g) => {
                const scamLetter = actionable.find((a) => a.group.id === g.id) ?? snapshot.records.find((r) => r.group.id === g.id) ?? null;
                const openScam = checkedLetterForOpen(scamLetter, summaries[g.id], snapshot.pages);
                return (
                  <li key={g.id}>
                    {openScam ? (
                      <button type="button" onClick={() => onOpenLetter(openScam)}>
                        {summaries[g.id]?.summary?.title ?? g.why} · {rangeName(g.pages)}
                      </button>
                    ) : (
                      <a href={`#doc-${g.id}`}>
                        {summaries[g.id]?.summary?.title ?? g.why} · {rangeName(g.pages)}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ) : null}

      {!error && stage === 'done' && snapshot.pages.length > 0 ? (
        <AskPapers
          state={ask}
          copy={copy.ask}
          snapshot={snapshot}
          suggestions={snapshot.sourceName === STACK_SAMPLE_NAME ? copy.ask.sampleSuggestions : []}
        />
      ) : null}

      {!error && actionable.length > 0 ? (
        <section className="sv-section" aria-labelledby="stack-actionable-heading">
          <h2 id="stack-actionable-heading" className="stack-section-title">
            {copy.actionableHeading}
          </h2>
          <ol className="stack-letters">
            {actionable.map((letter) => (
              <DocumentCard
                key={letter.group.id}
                group={letter.group}
                summary={summaries[letter.group.id]}
                letter={letter}
                copy={copy}
                language={language}
                pageName={pageName}
                rangeName={rangeName}
                onOpenLetter={onOpenLetter}
                onCheckReceipt={onCheckReceipt}
                pages={snapshot.pages}
                mode="row"
                onOpen={() => onOpenDoc(letter.group.id)}
              />
            ))}
          </ol>
        </section>
      ) : null}

      {!error && stage === 'done' && actionable.length === 0 && scams.length === 0 ? (
        <section className="stack-empty" role="status">
          <CheckCircleIcon size={20} />
          <p>{documentCount > 0 ? copy.noUrgentBody : copy.noDocumentsBody}</p>
        </section>
      ) : null}

      {!error && informational.length > 0 ? (
        <section className="sv-section" aria-labelledby="stack-info-heading">
          <h2 id="stack-info-heading" className="stack-section-title">
            {copy.informationalHeading}
          </h2>
          <ol className="stack-letters">
            {informational.map((group) => (
              <DocumentCard
                key={group.id}
                group={group}
                summary={summaries[group.id]}
                letter={snapshot.records.find((r) => r.group.id === group.id) ?? null}
                copy={copy}
                language={language}
                pageName={pageName}
                rangeName={rangeName}
                onOpenLetter={onOpenLetter}
                onCheckReceipt={onCheckReceipt}
                pages={snapshot.pages}
                mode="row"
                onOpen={() => onOpenDoc(group.id)}
              />
            ))}
          </ol>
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
                <span className="mono stack-ignored-page">{photos ? item.label : pageName(item.index)}</span>
                <span className="stack-ignored-why">{item.why}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
