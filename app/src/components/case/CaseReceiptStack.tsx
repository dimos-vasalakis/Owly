import { useId, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import type { CardLanguage } from '../../lib/card-translation.ts';
import { CASE_COPY, explainCandidate, renderExplanation } from '../../lib/case/case-copy.ts';
import { TRIAGE_MAX_CANDIDATES } from '../../lib/case/triage.ts';
import type { TriageOutcome, TriageState, TriageSummary } from '../../lib/case/triage.ts';
import type { CaseVerdict } from '../../lib/case/types.ts';
import { LanguageSwitch } from '../VerdictParts.tsx';
import { UploadIcon } from '../icons.tsx';

const PHOTO_ACCEPT = 'image/jpeg,image/png';

const OUTCOME_TONE: Record<TriageOutcome, 'neutral' | 'danger' | 'warning' | 'success'> = {
  reading: 'neutral',
  match: 'success',
  conflict: 'danger',
  insufficient: 'warning',
  blocked: 'danger',
};

export interface CaseReceiptStackProps {
  triage: TriageState;
  summary: TriageSummary;
  verdict: CaseVerdict;
  livePhotoEnabled: boolean;
  retryable: (id: string) => boolean;
  onAddFiles: (files: File[]) => void;
  onReplace: (id: string, file: File) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onSelect: (id: string | null) => void;
}

/**
 * The candidate receipt stack (Decision 0005). Each receipt shows its own
 * verdict and one fixed-copy reason in EN · ES · ΕΛ. Printed values are shown
 * exactly as read; the reply itself stays in English.
 */
export function CaseReceiptStack({
  triage,
  summary,
  verdict,
  livePhotoEnabled,
  retryable,
  onAddFiles,
  onReplace,
  onRetry,
  onRemove,
  onSelect,
}: CaseReceiptStackProps) {
  const [language, setLanguage] = useState<CardLanguage>('en');
  const [dragActive, setDragActive] = useState(false);
  const headingId = useId();
  const addInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | null>(null);
  const copy = CASE_COPY[language];
  const full = triage.candidates.length >= TRIAGE_MAX_CANDIDATES;
  const selected = triage.candidates.find((c) => c.id === triage.selectedId) ?? null;
  const selectedEval = summary.evaluations.find((e) => e.candidateId === selected?.id) ?? null;
  const checklist =
    selectedEval && selectedEval.outcome !== 'reading'
      ? copy.checklist[summary.ambiguous && selectedEval.outcome === 'match' ? 'insufficient' : selectedEval.outcome]
      : null;

  const takeFiles = (list: FileList | null) => Array.from(list ?? []);

  const handleAdd = (event: ChangeEvent<HTMLInputElement>) => {
    const files = takeFiles(event.target.files);
    event.target.value = '';
    if (files.length) onAddFiles(files);
  };

  const handleReplace = (event: ChangeEvent<HTMLInputElement>) => {
    const [file] = takeFiles(event.target.files);
    event.target.value = '';
    const id = replaceTarget.current;
    replaceTarget.current = null;
    if (file && id) onReplace(id, file);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (!livePhotoEnabled) return;
    const files = takeFiles(event.dataTransfer.files);
    if (files.length) onAddFiles(files);
  };

  return (
    <section
      className="panel case-stack"
      aria-labelledby={headingId}
      data-drag={dragActive ? 'true' : 'false'}
      data-stack-count={triage.candidates.length}
      onDragOver={(event) => {
        if (!livePhotoEnabled) return;
        event.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
      lang={language}
    >
      <header className="panel-head case-stack-head">
        <div className="case-slot-title-wrap">
          <h2 id={headingId} className="panel-title">
            {copy.stackTitle}{' '}
            <span className="subtle case-mono">
              {triage.candidates.length}/{TRIAGE_MAX_CANDIDATES}
            </span>
          </h2>
          <p className="subtle">{copy.stackHint}</p>
        </div>
        <LanguageSwitch language={language} pending={null} label={copy.switcherLabel} onSelect={setLanguage} />
      </header>

      <input
        ref={addInputRef}
        className="sr-only"
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        tabIndex={-1}
        disabled={!livePhotoEnabled || full}
        aria-label="Add receipt photos"
        onChange={handleAdd}
      />
      <input
        ref={replaceInputRef}
        className="sr-only"
        type="file"
        accept={PHOTO_ACCEPT}
        tabIndex={-1}
        disabled={!livePhotoEnabled}
        aria-label="Replace this receipt photo"
        onChange={handleReplace}
      />

      <div className="case-stack-verdict" data-tone={verdictTone(verdict)} lang={language}>
        <p className="case-stack-verdict-text">{copy.verdict[verdict]}</p>
        {summary.ambiguous ? (
          <p className="case-stack-note" role="alert">
            <strong>{copy.explanation.ambiguous_match.title}.</strong>{' '}
            {copy.explanation.ambiguous_match.detail({})}
          </p>
        ) : null}
        {triage.overflow > 0 ? (
          <p className="case-stack-note" role="alert">
            {copy.overflow(triage.overflow, TRIAGE_MAX_CANDIDATES)}
          </p>
        ) : null}
      </div>

      {triage.candidates.length > 0 ? (
        <ol className="case-stack-list" aria-label={copy.stackTitle}>
          {triage.candidates.map((candidate, index) => {
            const evaluation = summary.evaluations.find((e) => e.candidateId === candidate.id);
            const outcome = evaluation?.outcome ?? 'reading';
            const reason = evaluation
              ? renderExplanation(explainCandidate(evaluation, candidate.document), language)
              : null;
            const isSelected = candidate.id === triage.selectedId;
            return (
              <li
                key={candidate.id}
                className="case-stack-item"
                data-candidate-outcome={outcome}
                data-selected={isSelected ? 'true' : 'false'}
              >
                <div className="case-stack-item-head">
                  <span className="case-stack-index case-mono" aria-hidden="true">
                    {index + 1}
                  </span>
                  <p className="case-stack-label" lang="en">
                    {candidate.sourceLabel}
                  </p>
                  <span className="pill" data-tone={OUTCOME_TONE[outcome]}>
                    {copy.outcome[outcome]}
                  </span>
                </div>
                {reason ? (
                  <p className="case-stack-reason">
                    <strong>{reason.title}.</strong> {reason.detail}
                  </p>
                ) : null}
                <div className="case-stack-actions">
                  <button
                    type="button"
                    className={isSelected ? 'btn btn--primary btn--sm' : 'btn btn--secondary btn--sm'}
                    aria-pressed={isSelected}
                    onClick={() => onSelect(isSelected ? null : candidate.id)}
                    disabled={candidate.status === 'reading' && !isSelected}
                  >
                    {isSelected ? copy.actions.comparing(index + 1) : copy.actions.compare(index + 1)}
                  </button>
                  {livePhotoEnabled ? (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => {
                        replaceTarget.current = candidate.id;
                        replaceInputRef.current?.click();
                      }}
                    >
                      {copy.actions.replace}<span className="sr-only"> {copy.actions.receipt(index + 1)}</span>
                    </button>
                  ) : null}
                  {candidate.status === 'failed' && retryable(candidate.id) ? (
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => onRetry(candidate.id)}>
                      {copy.actions.retry}<span className="sr-only"> {copy.actions.receipt(index + 1)}</span>
                    </button>
                  ) : null}
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => onRemove(candidate.id)}>
                    {copy.actions.remove}<span className="sr-only"> {copy.actions.receipt(index + 1)}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}

      {livePhotoEnabled ? (
        <button
          type="button"
          className="btn btn--secondary btn--sm case-stack-add"
          onClick={() => addInputRef.current?.click()}
          disabled={full}
        >
          <UploadIcon size={14} /> {copy.actions.add}
        </button>
      ) : null}

      {checklist ? (
        <div className="case-stack-checklist">
          <h3 className="label">{copy.checklistTitle}</h3>
          <ul>
            {checklist.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="subtle case-stack-foot">
        {copy.replyLanguageNote} <strong>{copy.bottomLine}</strong>
      </p>
    </section>
  );
}

function verdictTone(verdict: CaseVerdict): 'neutral' | 'danger' | 'warning' | 'success' {
  switch (verdict) {
    case 'match_ready':
      return 'success';
    case 'conflict':
    case 'blocked':
      return 'danger';
    case 'insufficient':
    case 'chronology_blocked':
      return 'warning';
    case 'needs_documents':
      return 'neutral';
  }
}
