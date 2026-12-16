import type { ActionCard, Urgency, VerificationReport, VerifiedSpan } from '../lib/types';
import { formatDeadlineDate } from '../lib/verify';
import { URGENCY_COPY } from '../lib/urgency';
import type { EvidenceItem } from './SourceDocument';
import type { Icon } from './icons';
import {
  AlertOctagonIcon,
  AlertTriangleIcon,
  ArchiveIcon,
  BanIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ClockIcon,
  EyeIcon,
  FileTextIcon,
  HelpCircleIcon,
  MessageIcon,
  HighlighterIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from './icons';

type Tone = 'danger' | 'warning' | 'info' | 'neutral' | 'success';

const URGENCY_UI: Record<Urgency, { tone: Tone; Icon: Icon; short: string }> = {
  act_now: { tone: 'danger', Icon: AlertOctagonIcon, short: 'Act now' },
  act_soon: { tone: 'warning', Icon: ClockIcon, short: 'Act soon' },
  review: { tone: 'info', Icon: EyeIcon, short: 'Review' },
  file_only: { tone: 'neutral', Icon: ArchiveIcon, short: 'No action needed' },
  unknown: { tone: 'neutral', Icon: HelpCircleIcon, short: 'Urgency unclear' },
};

function daysUntil(iso: string, today: Date): number {
  const target = new Date(`${iso}T12:00:00`);
  const start = new Date(today);
  start.setHours(12, 0, 0, 0);
  return Math.round((target.getTime() - start.getTime()) / 86_400_000);
}

function relativeDays(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1) return `In ${days} days`;
  if (days === -1) return 'Yesterday — already passed';
  return `${Math.abs(days)} days ago — already passed`;
}

/** Countdown tone follows the card's urgency so the two never disagree; a passed date is always danger. */
function daysTone(days: number, urgency: Urgency): Tone {
  if (days < 0) return 'danger';
  if (urgency === 'act_now') return 'danger';
  if (urgency === 'act_soon') return 'warning';
  return 'neutral';
}


export type ContactStatus = 'match' | 'mismatch' | 'not_checked';

export interface ContactNumberView {
  /** Number as printed in the letter (checked excerpt), never a raw model value. */
  display: string;
  normalized: string;
  /** Uniquely resolved span for the printed number, or null when not grounded. */
  span: VerifiedSpan | null;
}

/**
 * Result composition for the independent printed-contact comparison
 * (Agent 2 owns comparison logic and ContactCheck). The synthetic reference
 * directory is always labeled as fictional and separate from the letter.
 */
export interface ContactStatusView {
  status: ContactStatus;
  printed: ContactNumberView | null;
  reference: { display: string; normalized: string } | null;
  /** Provenance label for the directory, e.g. "Fictional reference directory — demo only, not official". */
  referenceSource: string;
  /** Issuer key the reference was selected by, independent of letter text. */
  referenceIssuer?: string;
  /** Optional extra detail; the core safe copy below is always shown. */
  detail?: string;
}

const CONTACT_UI: Record<
  ContactStatus,
  { label: string; tone: Tone; Icon: Icon; message: string }
> = {
  match: {
    label: 'Match',
    tone: 'success',
    Icon: CheckCircleIcon,
    message: 'Contact matches the reference. This does not authenticate the letter.',
  },
  mismatch: {
    label: 'Mismatch',
    tone: 'danger',
    Icon: AlertTriangleIcon,
    message: 'Don’t use the printed number yet. Find the organization’s contact through an independent channel.',
  },
  not_checked: {
    label: 'Not checked',
    tone: 'neutral',
    Icon: HelpCircleIcon,
    message: 'No comparable number or reference. This is not a green light.',
  },
};

/** Compact evidence control. Verified → toggle that highlights the line; unverified → static label. */
export function SourceControl({
  evidenceId,
  label,
  evidence,
  activeId,
  onEvidence,
}: {
  evidenceId: string;
  label: string;
  evidence: EvidenceItem | undefined;
  activeId: string | null;
  onEvidence: (id: string) => void;
}) {
  if (!evidence?.span) {
    return (
      <span className="badge badge--warning">
        <AlertTriangleIcon size={12} /> Couldn't confirm
      </span>
    );
  }
  const active = activeId === evidenceId;
  return (
    <button type="button" className="source-btn" aria-pressed={active} onClick={() => onEvidence(evidenceId)}>
      <HighlighterIcon size={14} />
      {active ? 'Showing in letter' : 'Found in letter'}
      <span className="sr-only"> — the line that supports {label}</span>
    </button>
  );
}

/**
 * The action card: one document, read top to bottom. Sections are separated
 * by hairlines; colour marks state only (icons and short status text).
 */
export function ActionCardView({
  card,
  report,
  evidence,
  activeId,
  onEvidence,
  today,
  contact,
  contactPending = false,
  facts,
}: {
  card: ActionCard;
  report?: VerificationReport;
  evidence: EvidenceItem[];
  activeId: string | null;
  onEvidence: (id: string) => void;
  today: Date;
  contact?: ContactStatusView;
  contactPending?: boolean;
  /** Optional checked-fact statuses (judge path uses uniquely-resolved spans). */
  facts?: VerificationReport['facts'];
}) {
  const urgency = URGENCY_UI[card.urgency];
  const UrgencyIcon = urgency.Icon;
  const byId = new Map(evidence.map((e) => [e.id, e]));
  const deadlineDate = formatDeadlineDate(card.deadline.date);
  const days = card.deadline.date ? daysUntil(card.deadline.date, today) : null;
  const unverified = evidence.filter((e) => e.span === null);
  const control = (id: string, label: string) => (
    <SourceControl evidenceId={id} label={label} evidence={byId.get(id)} activeId={activeId} onEvidence={onEvidence} />
  );
  const stepCount = card.required_actions.length;
  const contactUi = contact ? CONTACT_UI[contact.status] : null;
  const ContactIcon = contactUi?.Icon ?? null;
  const shownFacts = facts ?? report?.facts ?? [];
  const allFound = report ? report.accepted && shownFacts.every((f) => f.status === 'verified') : false;

  return (
    <article className="card enter" aria-labelledby="card-title" data-final-card>
      {/* Summary */}
      <header className="card-head">
        <h1 id="card-title" className="card-title" data-view-heading tabIndex={-1}>
          {card.document_type ?? 'An official letter I could not identify'}
        </h1>
        <p className="status-line" data-tone={urgency.tone}>
          <UrgencyIcon size={16} />
          <strong>{urgency.short}</strong>
          <span className="status-line-sub">{URGENCY_COPY[card.urgency].sub}</span>
        </p>
        <div className="from-line">
          <FileTextIcon size={16} />
          <span>
            From <strong>{card.sender.name ?? 'a sender I could not identify'}</strong>
          </span>
          {control('sender', 'the sender')}
        </div>
        <p className="card-summary">{card.summary_plain_language}</p>
      </header>

      {/* Safety notices come before any fact. */}
      {report?.injection.detected ? (
        <div className="alert alert--danger" role="note">
          <ShieldAlertIcon className="alert-icon" size={18} />
          <div>
            <p className="alert-title">This letter contains text aimed at an AI, not at you</p>
            <div className="alert-body">
              <p>PlainPaper reads letter text as text only. This line was not obeyed — judge it yourself:</p>
              {report.injection.matches.map((m, i) => (
                <p key={i} className="quote">
                  {m.line.trim()}
                </p>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {report && !report.accepted ? (
        <div className="alert alert--warning" role="note">
          <AlertTriangleIcon className="alert-icon" size={18} />
          <div>
            <p className="alert-title">Check this card with a person before acting on it</p>
            <div className="alert-body">
              <p>The automatic checks found {report.issues.length === 1 ? 'a problem' : `${report.issues.length} problems`}:</p>
              <ul>
                {report.issues.map((issue, i) => (
                  <li key={i}>{issue.message}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      {/* Key facts */}
      <section className="card-facts" aria-labelledby="facts-title">
        <h2 id="facts-title" className="sr-only">
          Key facts
        </h2>
        <div className="keyfacts">
          <div className="keyfact" data-checked-fact>
            <div className="keyfact-label">
              <CalendarIcon size={14} /> {card.urgency === 'file_only' ? 'Date' : 'Deadline'}
            </div>
            <p className="keyfact-value">{deadlineDate ?? 'None found'}</p>
            {days !== null ? (
              <div className="keyfact-sub">
                <span className="countdown" data-tone={daysTone(days, card.urgency)}>
                  <ClockIcon size={14} /> {relativeDays(days)}
                </span>
              </div>
            ) : (
              <p className="keyfact-none">This letter gives no date to act by.</p>
            )}
            {card.deadline.date || card.deadline.evidence ? (
              <div className="keyfact-foot">{control('deadline', 'the deadline')}</div>
            ) : null}
          </div>

          {card.amounts.map((amount, i) => (
            <div className="keyfact" key={`amount-${i}`} data-checked-fact>
              <div className="keyfact-label">{amount.label}</div>
              <p className="keyfact-value">{amount.value ?? 'Not readable'}</p>
              <div className="keyfact-foot">{control(`amount-${i}`, amount.label.toLowerCase())}</div>
            </div>
          ))}
        </div>
      </section>


      {/* Printed contact comparison: separate from the letter, reference is fictional. */}
      {contact && contactUi && ContactIcon ? (
        <section
          className="card-section contact-check"
          aria-labelledby="contact-title"
          data-contact-status={contact.status}
          data-checked-fact
        >
          <header className="section-head">
            <h2 id="contact-title" className="section-heading">
              <MessageIcon size={16} /> Phone number in this letter
            </h2>
            <span className={`badge badge--${contactUi.tone}`}>
              <ContactIcon size={12} /> {contactUi.label}
            </span>
          </header>
          <div className="contact-grid">
            <div className="contact-cell">
              <div className="contact-label">Number printed in the letter</div>
              <p className="contact-value">
                {contact.printed ? contact.printed.display : 'No confirmed phone number found'}
              </p>
              <p className="contact-source">Checked in the letter text</p>
              {contact.printed ? (
                <div className="keyfact-foot">{control('contact', 'the printed phone number')}</div>
              ) : null}
            </div>
            <div className="contact-cell">
              <div className="contact-label">Reference directory</div>
              <p className="contact-value">{contact.reference ? contact.reference.display : 'No reference entry'}</p>
              <p className="contact-source">
                <strong>{contact.referenceSource}</strong>
                {contact.referenceIssuer ? ` · ${contact.referenceIssuer}` : ''}
              </p>
            </div>
          </div>
          <p className="contact-message">
            <ContactIcon size={16} />
            <span>
              <strong>{contactUi.label}:</strong> {contactUi.message}
              {contact.detail ? ` ${contact.detail}` : ''}
            </span>
          </p>
        </section>
      ) : contactPending && !contact ? (
        <section className="card-section contact-check" aria-labelledby="contact-title" data-contact-pending>
          <header className="section-head">
            <h2 id="contact-title" className="section-heading">
              <MessageIcon size={16} /> Phone number in this letter
            </h2>
            <span className="badge">Checking…</span>
          </header>
          <p className="muted">Comparing the printed number with the fictional reference directory.</p>
        </section>
      ) : null}

      {/* Steps */}
      <section className="card-section" aria-labelledby="todo-title">
        <header className="section-head">
          <h2 id="todo-title" className="section-heading">
            <CheckCircleIcon size={16} /> What to do
          </h2>
          {stepCount > 0 ? (
            <span className="section-meta">
              {stepCount} {stepCount === 1 ? 'step' : 'steps'}, in order
            </span>
          ) : null}
        </header>
        {stepCount === 0 ? (
          <p className="muted">No action is listed. If that seems wrong, ask a person to read the letter with you.</p>
        ) : (
          <ol className="steps">
            {card.required_actions.map((action, i) => (
              <li className="steps-item" key={i}>
                <div>
                  <p className="steps-text">{action.text}</p>
                  <div className="steps-foot">{control(`action-${i}`, `step ${i + 1}`)}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Do not / consequence */}
      {card.things_not_to_do.length > 0 || card.consequence_if_ignored ? (
        <div className="card-split">
          {card.things_not_to_do.length > 0 ? (
            <section className="card-section" aria-labelledby="avoid-title">
              <h2 id="avoid-title" className="section-heading" data-tone="danger">
                <BanIcon size={16} /> Don’t
              </h2>
              <ul className="bullets">
                {card.things_not_to_do.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {card.consequence_if_ignored ? (
            <section className="card-section" aria-labelledby="ignore-title">
              <h2 id="ignore-title" className="section-heading" data-tone="warning">
                <AlertTriangleIcon size={16} /> If you do nothing
              </h2>
              <p className="section-body">{card.consequence_if_ignored}</p>
            </section>
          ) : null}
        </div>
      ) : null}

      {card.warning_signs.length > 0 ? (
        <section className="card-section" aria-labelledby="signs-title">
          <h2 id="signs-title" className="section-heading" data-tone="warning">
            <AlertTriangleIcon size={16} /> Warning signs in this letter
          </h2>
          <ul className="bullets">
            {card.warning_signs.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Uncertainty: always present, even when empty. */}
      {card.uncertainties.length === 0 && unverified.length === 0 ? (
        <section className="card-section" aria-labelledby="unsure-title">
          <h2 id="unsure-title" className="section-heading" data-tone="success">
            <ShieldCheckIcon size={16} /> Nothing left unconfirmed
          </h2>
          <p className="section-body">
            Every fact above was matched word-for-word against the original letter by separate checking code — not
            by the model.
          </p>
        </section>
      ) : (
        <section className="card-section" aria-labelledby="unsure-title">
          <h2 id="unsure-title" className="section-heading" data-tone="warning">
            <HelpCircleIcon size={16} /> What I could not confirm
          </h2>
          <ul className="bullets">
            {card.uncertainties.map((u, i) => (
              <li key={i}>
                <strong>{u.text}</strong> {u.suggestion}
              </li>
            ))}
            {unverified.length > 0 ? (
              <li>
                <strong>
                  {unverified.length === 1
                    ? "One fact couldn't be confirmed in the letter."
                    : `${unverified.length} facts couldn't be confirmed in the letter.`}
                </strong>{' '}
                They are marked “Couldn't confirm”. Check them against the paper copy.
              </li>
            ) : null}
          </ul>
        </section>
      )}

      {card.questions_for_a_human.length > 0 ? (
        <section className="card-section" aria-labelledby="ask-title">
          <h2 id="ask-title" className="section-heading">
            <MessageIcon size={16} /> Worth asking a person
          </h2>
          <ul className="bullets">
            {card.questions_for_a_human.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* How it was checked */}
      {report ? (
        <details className="disclosure card-checks">
          <summary>
            <span className="section-heading" data-tone={allFound ? 'success' : 'danger'}>
              {allFound ? <ShieldCheckIcon size={16} /> : <ShieldAlertIcon size={16} />}
              How this card was checked
            </span>
            <span className="disclosure-meta">
              <span className="section-meta">
                {shownFacts.filter((f) => f.status === 'verified').length}/{shownFacts.length} facts found in letter
              </span>
              <ChevronDownIcon className="chev" />
            </span>
          </summary>
          <div className="disclosure-body">
            <p className="muted">
              A model read the letter and proposed these facts. Ordinary, deterministic code then checked each quoted
              line against the original text, confirmed dates and amounts appear in it, and looked for contradictions
              and embedded instructions. Anything it could not confirm is labeled — never shown as certain.
            </p>
            <ul className="check-list">
              {shownFacts.map((f, i) => (
                <li key={i}>
                  {f.status === 'verified' ? (
                    <CheckCircleIcon className="check-ok" size={16} />
                  ) : (
                    <XCircleIcon className="check-bad" size={16} />
                  )}
                  <span>
                    {f.label} — {f.status === 'verified' ? 'Found in letter' : "Couldn't confirm"}
                  </span>
                </li>
              ))}
              {report.issues
                .filter((i) => i.severity === 'warning')
                .map((i, k) => (
                  <li key={`w-${k}`}>
                    <AlertTriangleIcon className="check-warn" size={16} />
                    <span>{i.message}</span>
                  </li>
                ))}
            </ul>
          </div>
        </details>
      ) : null}
    </article>
  );
}
