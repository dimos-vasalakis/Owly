import { useState } from 'react';
import type { ExtractionResult, FailureStateValue } from '../lib/types';
import { SourceDocument } from './SourceDocument';
import type { Icon } from './icons';
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  FileTextIcon,
  HelpCircleIcon,
  ShieldCheckIcon,
} from './icons';

const TONE: Record<FailureStateValue, 'warning' | 'danger' | 'neutral'> = {
  none: 'neutral',
  needs_better_scan: 'warning',
  needs_human_review: 'neutral',
  conflicting_information: 'danger',
};

const FAILURE_UI: Record<FailureStateValue, { title: string; badge: string; Icon: Icon }> = {
  none: { title: '', badge: '', Icon: HelpCircleIcon },
  needs_better_scan: { title: 'I can’t read this letter safely', badge: 'Needs a better copy', Icon: AlertTriangleIcon },
  needs_human_review: { title: 'I can’t read this letter yet', badge: 'Needs a person', Icon: HelpCircleIcon },
  conflicting_information: { title: 'This letter contradicts itself', badge: 'Conflicting information', Icon: AlertTriangleIcon },
};

/**
 * Failure states are product states, not error pages: plain copy, concrete
 * next steps, and no invented certainty.
 */
export function FailureView({
  failure,
  onRestart,
}: {
  failure: Extract<ExtractionResult, { kind: 'failure' }>;
  onRestart: () => void;
}) {
  const [showSource, setShowSource] = useState(false);
  const ui = FAILURE_UI[failure.failure];

  return (
    <section className="failure enter" data-failure={failure.failure} aria-labelledby="failure-title">
      <article className="card">
        <header className="card-head">
          <h1 id="failure-title" className="card-title" data-view-heading tabIndex={-1}>
            {ui.title}
          </h1>
          <p className="status-line" data-tone={TONE[failure.failure]}>
            <ui.Icon size={16} />
            <strong>{ui.badge}</strong>
            <span className="status-line-sub">PlainPaper stopped instead of guessing.</span>
          </p>
          <p className="card-summary">{failure.message}</p>
        </header>

        <section className="card-section" aria-labelledby="recover-title">
          <header className="section-head">
            <h2 id="recover-title" className="section-heading">
              <CheckCircleIcon size={16} /> What you can do
            </h2>
          </header>
          <ol className="steps">
            {failure.recovery.map((step, index) => (
              <li className="steps-item" key={index}>
                <p className="steps-text">{step}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="card-section" aria-labelledby="safe-title">
          <h2 id="safe-title" className="section-heading" data-tone="success">
            <ShieldCheckIcon size={16} /> Stopping here is the safe answer
          </h2>
          <p className="section-body">
            A wrong deadline or amount can cost you money or a right you still have. No answer is better than a guess.
          </p>
        </section>
      </article>

      <div className="actions">
        <button type="button" className="btn btn--primary" onClick={onRestart}>
          <ArrowLeftIcon /> Try another letter
        </button>
        {failure.source ? (
          <button
            type="button"
            className="btn btn--secondary"
            aria-expanded={showSource}
            aria-controls="failure-source"
            onClick={() => setShowSource((v) => !v)}
          >
            <FileTextIcon /> {showSource ? 'Hide' : 'Show'} the text I could read
            <ChevronDownIcon style={{ transform: showSource ? 'rotate(180deg)' : undefined }} />
          </button>
        ) : null}
      </div>

      {failure.source && showSource ? (
        <div id="failure-source" className="failure-source enter">
          <SourceDocument source={failure.source} evidence={[]} activeId={null} compact />
        </div>
      ) : null}
    </section>
  );
}
