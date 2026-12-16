import { useEffect, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent, KeyboardEvent } from 'react';
import { FIXTURES } from '../lib/fixtures';
import { liveStatus } from '../lib/extract';
import type { LiveStatus } from '../lib/extract';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckIcon,
  LockIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  UploadIcon,
} from './icons';

interface IntakeProps {
  onText: (text: string) => void;
  onFixture: (fixtureId: string) => void;
}

type Fixture = (typeof FIXTURES)[number];

/** Outcome tag for a sample, derived from its expected result — never hand-labeled. */
function outcomeOf(f: Fixture): { label: string; tone: 'success' | 'warning' | 'danger' } {
  if (f.expect?.injection) return { label: 'Hostile text', tone: 'danger' };
  if (f.result.kind === 'failure') return { label: 'Refuses to guess', tone: 'warning' };
  return { label: 'Full action card', tone: 'success' };
}

const GROUPS = [
  { tone: 'success', title: 'Complete action cards', note: 'Clear letters, every fact traced to its line.' },
  {
    tone: 'warning',
    title: 'Safe refusals',
    note: 'Damaged or contradictory letters. PlainPaper stops instead of guessing.',
  },
  {
    tone: 'danger',
    title: 'Hostile documents',
    note: 'Letters that try to instruct the AI. Flagged, never obeyed.',
  },
] as const;

const GROUP_ICON = { success: ShieldCheckIcon, warning: AlertTriangleIcon, danger: ShieldAlertIcon } as const;

const LANG_LABEL = { en: 'English', el: 'Greek', other: 'Unknown' } as const;

/**
 * Intake: one composer (paste or drop a text file) and a grid of synthetic
 * sample letters. PDF and photo intake arrive with the live pipeline; this
 * build says so instead of pretending.
 */
export function Intake({ onText, onFixture }: IntakeProps) {
  const [text, setText] = useState('');
  const [drag, setDrag] = useState(false);
  const [fileMessage, setFileMessage] = useState<string | null>(null);
  const [live, setLive] = useState<LiveStatus | null>(null);
  useEffect(() => {
    let alive = true;
    void liveStatus().then((s) => alive && setLive(s));
    return () => {
      alive = false;
    };
  }, []);
  const canSubmit = text.trim().length > 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSubmit) onText(text);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && canSubmit) {
      event.preventDefault();
      onText(text);
    }
  }

  function readFile(file: File | undefined) {
    if (!file) return;
    setFileMessage(null);
    const isText = file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name);
    if (!isText) {
      setFileMessage(
        `“${file.name}” isn’t a text file. This demo reads pasted text and .txt files; PDF and photo reading is proven separately in evaluation/intake/.`,
      );
      return;
    }
    file.text().then((content) => {
      setText(content);
      setFileMessage(null);
    });
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    readFile(event.target.files?.[0]);
    event.target.value = '';
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDrag(false);
    readFile(event.dataTransfer.files?.[0]);
  }

  return (
    <div className="page enter">
      <div className="intake-top">
        <section className="hero" aria-labelledby="intake-title">
          <h1 id="intake-title" className="hero-title" data-view-heading tabIndex={-1}>
            Understand an official letter, and know exactly <span className="hl">what to do next.</span>
          </h1>
          <p className="hero-lead">
            Paste a letter from an insurer, tax office, hospital, or landlord. You get one card: what it is, what
            to do, and by when — every fact linked to its line, or a clear “I can’t tell”.
          </p>
          <ul className="promises">
            <li>
              <CheckIcon size={14} /> Every fact shows its source
            </li>
            <li>
              <CheckIcon size={14} /> Says when it can’t be sure
            </li>
            <li>
              <CheckIcon size={14} /> Keyboard-only, adjustable display
            </li>
            <li>
              <CheckIcon size={14} /> English and Greek
            </li>
          </ul>
        </section>

        <form onSubmit={submit} aria-label="Check a letter">
          <div
            className="panel composer"
            data-drag={drag}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
          >
            <div className="composer-head">
              <label htmlFor="letter-text" className="label">
                Your letter
              </label>
              <span className="subtle">Plain text · English or Greek</span>
            </div>
            <textarea
              id="letter-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Paste the full text of the letter here, or drop a .txt file…"
              aria-describedby="letter-privacy"
            />
            <div className="composer-footer">
              <div className="composer-meta" id="letter-privacy">
                <LockIcon size={14} />{' '}
                {live?.available
                  ? 'Live reading on: your text is sent to Fireworks AI for processing. Use fictional letters in this demo.'
                  : 'Live reading off: pasted letters stay on this device and cannot be read — try a sample'}
              </div>
              <div className="composer-actions">
                <label className="btn btn--ghost file-trigger">
                  <UploadIcon /> Upload .txt
                  <input type="file" accept=".txt,.md,text/plain" onChange={onFile} />
                </label>
                <button type="submit" className="btn btn--primary" disabled={!canSubmit}>
                  Explain this letter
                  <span className="kbd" aria-hidden="true">
                    ⌘↵
                  </span>
                </button>
              </div>
            </div>
          </div>
          {fileMessage ? (
            <p className="notice" role="status">
              <AlertTriangleIcon size={14} /> {fileMessage}
            </p>
          ) : null}
        </form>
      </div>

      <section className="section" aria-labelledby="samples-title">
        <div className="section-head">
          <h2 id="samples-title" className="section-title">
            Or try a sample letter
          </h2>
          <p className="note">Fictional documents — no real people or companies.</p>
        </div>
        <div className="sample-groups">
          {GROUPS.map((group) => {
            const items = FIXTURES.filter((f) => outcomeOf(f).tone === group.tone);
            if (items.length === 0) return null;
            const GroupIcon = GROUP_ICON[group.tone];
            const headingId = `samples-${group.tone}`;
            return (
              <div key={group.tone} className="sample-group" data-tone={group.tone}>
                <div className="sample-group-head">
                  <h3 id={headingId} className="sample-group-title">
                    <GroupIcon size={16} /> {group.title}
                  </h3>
                  <p className="sample-group-note">{group.note}</p>
                </div>
                <ul className="sample-list" aria-labelledby={headingId}>
                  {items.map((f) => (
                    <li key={f.id}>
                      <button type="button" className="sample-card" onClick={() => onFixture(f.id)}>
                        <span className="sample-main">
                          <span className="sample-title">{f.title}</span>
                          <span className="sample-blurb">{f.blurb}</span>
                        </span>
                        <span className="sample-lang">{LANG_LABEL[f.source.language]}</span>
                        <ArrowRightIcon className="sample-go" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
