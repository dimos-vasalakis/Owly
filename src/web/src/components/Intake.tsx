import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent, KeyboardEvent } from 'react';
import { FIXTURES } from '../lib/fixtures';
import { liveStatus } from '../lib/extract';
import type { LiveStatus } from '../lib/extract';
import { PHOTO_ACCEPT, validatePhotoFile } from '../lib/photo';
import type { PhotoFileProblem } from '../lib/photo';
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
  /** Optional so the existing text-only app shell keeps working until wired. */
  onPhoto?: (file: File) => void;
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
 * Intake: pasted text, .txt upload, one frozen JPEG/PNG photo with a
 * disclosure before confirmation, and the synthetic sample grid.
 */
export function Intake({ onText, onFixture, onPhoto }: IntakeProps) {
  const [text, setText] = useState('');
  const [drag, setDrag] = useState(false);
  const [fileMessage, setFileMessage] = useState<string | null>(null);
  const [live, setLive] = useState<LiveStatus | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoProblem, setPhotoProblem] = useState<PhotoFileProblem | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    void liveStatus().then((s) => alive && setLive(s));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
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

  function clearPhoto() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPhotoPreviewUrl(null);
    setPhotoFile(null);
  }

  function selectPhotoFile(file: File) {
    const problem = validatePhotoFile(file);
    if (problem) {
      clearPhoto();
      setPhotoProblem(problem);
      setFileMessage(null);
      return;
    }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    setPhotoPreviewUrl(url);
    setPhotoFile(file);
    setPhotoProblem(null);
    setFileMessage(null);
  }

  function readFile(file: File | undefined) {
    if (!file) return;
    setFileMessage(null);
    const isText = file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name);
    if (isText) {
      clearPhoto();
      setPhotoProblem(null);
      file.text().then((content) => {
        setText(content);
        setFileMessage(null);
      });
      return;
    }
    if (onPhoto) {
      selectPhotoFile(file);
      return;
    }
    clearPhoto();
    setPhotoProblem(null);
    setFileMessage(
      `“${file.name}” isn’t a text file. This copy accepts pasted text and .txt files; photo reading is available when the local demo host is connected.`,
    );
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    readFile(event.target.files?.[0]);
    event.target.value = '';
  }

  function onPhotoInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) selectPhotoFile(file);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDrag(false);
    readFile(event.dataTransfer.files?.[0]);
  }

  function confirmPhoto() {
    if (!photoFile) return;
    if (!onPhoto) {
      setPhotoProblem({
        code: 'unsupported_type',
        message: 'Photo reading is not connected in this build.',
        recovery: ['Use pasted text or a .txt file.'],
      });
      return;
    }
    onPhoto(photoFile);
  }

  function retakePhoto() {
    clearPhoto();
    setPhotoProblem(null);
    setFileMessage(null);
    cameraInputRef.current?.click();
  }

  function cancelPhoto() {
    clearPhoto();
    setPhotoProblem(null);
    setFileMessage(null);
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
              <span className="subtle">
                {onPhoto ? 'Text or .txt · English or Greek; photo demo · US English' : 'Plain text · English or Greek'}
              </span>
            </div>
            <textarea
              id="letter-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={
                onPhoto
                  ? 'Paste the full text of the letter here, drop a .txt file, or add a JPEG/PNG photo…'
                  : 'Paste the full text of the letter here, or drop a .txt file…'
              }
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
                {onPhoto ? (
                  <>
                    <label className="btn btn--ghost file-trigger">
                      Take photo
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept={PHOTO_ACCEPT}
                        capture="environment"
                        onChange={onPhotoInput}
                      />
                    </label>
                    <label className="btn btn--ghost file-trigger">
                      <UploadIcon /> Upload photo
                      <input type="file" accept={PHOTO_ACCEPT} onChange={onPhotoInput} />
                    </label>
                  </>
                ) : null}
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

          {photoFile && photoPreviewUrl ? (
            <section className="panel photo-confirm" aria-labelledby="photo-confirm-title">
              <div className="photo-confirm-head">
                <h2 id="photo-confirm-title" className="photo-confirm-title">
                  Check this photo before reading
                </h2>
                <p className="photo-confirm-note">Make sure the whole page is visible and upright.</p>
              </div>
              <div className="photo-preview-frame">
                <img className="photo-preview" src={photoPreviewUrl} alt="Frozen preview of the page you chose" />
              </div>
              <p className="photo-disclosure" id="photo-disclosure">
                <LockIcon size={14} /> The photo goes to this demo host for OCR. The OCR text can then go to
                Fireworks AI for live extraction. Upload only the fictional US-English demo letters. The separate
                contact reference is preset to fictional Maple Harbor Health Plan.
              </p>
              <div className="photo-actions">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={confirmPhoto}
                  aria-describedby="photo-disclosure"
                >
                  Read this photo
                </button>
                <button type="button" className="btn btn--secondary" onClick={retakePhoto}>
                  Retake
                </button>
                <button type="button" className="btn btn--ghost" onClick={cancelPhoto}>
                  Cancel
                </button>
              </div>
            </section>
          ) : null}

          {photoProblem ? (
            <div className="photo-problem" role="alert">
              <AlertTriangleIcon size={16} />
              <div>
                <p className="photo-problem-title">{photoProblem.message}</p>
                <ul className="photo-recovery">
                  {photoProblem.recovery.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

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
