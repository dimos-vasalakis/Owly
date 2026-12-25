import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ClipboardEvent, DragEvent, FormEvent, KeyboardEvent } from 'react';
import { APP_SAMPLES, NOTICE_FIXTURE_ID } from '../lib/fixtures';
import { BROWSER_OCR } from '../lib/browser-ocr';
import { liveStatus } from '../lib/extract';
import type { LiveStatus } from '../lib/extract';
import { PHOTO_ACCEPT, validatePhotoFile } from '../lib/photo';
import type { PhotoFileProblem } from '../lib/photo';
import { loadSampleStack } from '../lib/stack/sample';
import { STACK_COPY } from '../lib/stack/copy';
import { STACK_MAX_IMAGES } from '../lib/stack/types';
import type { StackInput } from '../lib/stack/types';
import { AlertTriangleIcon, ArrowRightIcon, CameraIcon, ChevronDownIcon, UploadIcon } from './icons';

interface IntakeProps {
  onText: (text: string) => void;
  onFixture: (fixtureId: string) => void;
  /** Present when either local judge photo mode or hosted browser OCR is enabled. */
  onPhoto?: (file: File) => void;
  /** Multi-page PDF (up to 60 pages) or 2–12 photos at once. */
  onStack?: (input: StackInput) => void;
}

type Fixture = (typeof APP_SAMPLES)[number];
type Drawer = 'samples' | 'paste' | null;

const STACK_ACCEPT = `${PHOTO_ACCEPT},application/pdf,.pdf`;

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function isTextFile(file: File): boolean {
  return file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name);
}

/** Outcome tag for a sample, derived from its expected result — never hand-labeled. */
function outcomeOf(f: Fixture): { label: string; tone: 'success' | 'warning' | 'danger' } {
  if (f.expect?.injection) return { label: 'Hostile', tone: 'danger' };
  if (f.result.kind === 'failure') return { label: 'Refuses', tone: 'warning' };
  return { label: 'Full card', tone: 'success' };
}

/**
 * Intake: one calm focal action. With photo reading on, that is the photo/PDF
 * drop zone; otherwise the text box (with .txt and PDF upload). A single image
 * keeps the exact single-photo confirm path; a PDF or 2–12 photos enter the
 * Stack reader.
 */
export function Intake({ onText, onFixture, onPhoto, onStack }: IntakeProps) {
  const [text, setText] = useState('');
  const [drag, setDrag] = useState(false);
  const [fileMessage, setFileMessage] = useState<string | null>(null);
  const [live, setLive] = useState<LiveStatus | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoProblem, setPhotoProblem] = useState<PhotoFileProblem | null>(null);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const previewUrlRef = useRef<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const pendingPhoto = useRef<File | null>(null);
  const photoMode = !!onPhoto;
  const stackCopy = STACK_COPY;

  // Demo bundle: 24 pages of fictional household paperwork, read exactly like a dropped PDF.
  async function trySampleStack() {
    if (!onStack) return;
    try {
      onStack(await loadSampleStack());
    } catch {
      setFileMessage('The sample bundle could not be loaded. Drop your own PDF or photos instead.');
    }
  }
  const checking = live === null;
  const stackSample = Boolean(onStack && photoMode && (live?.available || (BROWSER_OCR && checking)));
  // One way in: with live reading on, text, one photo, many photos and PDFs
  // all go through the same reader. Without it, the samples still play back.
  const oneWayIn = Boolean(onStack && BROWSER_OCR && (checking || live?.available));

  useEffect(() => {
    let alive = true;
    void liveStatus().then((s) => alive && setLive(s));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
  }, []);

  useEffect(() => {
    if (live && pendingPhoto.current) handleFiles([pendingPhoto.current]);
  }, [live]);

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
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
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

  function handleFiles(fileList: FileList | readonly File[] | null | undefined) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    pendingPhoto.current = null;
    setFileMessage(null);
    setPhotoProblem(null);

    if (files.length === 1) {
      const file = files[0];
      if (isTextFile(file)) {
        clearPhoto();
        void file.text().then((content) => {
          setText(content);
          setDrawer('paste');
        });
        return;
      }
      if (isPdfFile(file) && onStack) {
        clearPhoto();
        if (file.size === 0) {
          setFileMessage(`“${file.name}” is empty. Choose another PDF.`);
          return;
        }
        onStack({ kind: 'pdf', file });
        return;
      }
      if (oneWayIn && onStack) {
        const problem = validatePhotoFile(file);
        if (problem) {
          clearPhoto();
          setPhotoProblem(problem);
          return;
        }
        clearPhoto();
        if (checking) {
          pendingPhoto.current = file;
          return;
        }
        onStack({ kind: 'images', files: [file] });
        return;
      }
      if (onPhoto) {
        selectPhotoFile(file);
        return;
      }
      clearPhoto();
      setFileMessage(`“${file.name}” isn’t a text or PDF file. Paste the text, upload a .txt file, or upload a PDF.`);
      return;
    }

    // Multiple files: only images (2..12) are allowed in a multi-file stack.
    if (!onStack || !onPhoto) {
      clearPhoto();
      setFileMessage('Multiple photos require photo reading to be enabled. Upload one PDF or paste text instead.');
      return;
    }
    if (files.some(isPdfFile)) {
      clearPhoto();
      setFileMessage(stackCopy.intakeMixError);
      return;
    }
    if (files.length > STACK_MAX_IMAGES) {
      clearPhoto();
      setFileMessage(stackCopy.intakeCapImagesError(files.length, STACK_MAX_IMAGES));
      return;
    }
    for (const file of files) {
      const problem = validatePhotoFile(file);
      if (problem) {
        clearPhoto();
        setPhotoProblem(problem);
        return;
      }
    }
    clearPhoto();
    onStack({ kind: 'images', files });
  }

  function onTextFile(event: ChangeEvent<HTMLInputElement>) {
    handleFiles(event.target.files);
    event.target.value = '';
  }

  function onPdfFile(event: ChangeEvent<HTMLInputElement>) {
    handleFiles(event.target.files);
    event.target.value = '';
  }

  function onPhotoInput(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    handleFiles(files);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDrag(false);
    handleFiles(event.dataTransfer.files);
  }

  function chooseAnother() {
    setPhotoProblem(null);
    photoInputRef.current?.click();
  }

  const toggle = (next: Exclude<Drawer, null>) => setDrawer((d) => (d === next ? null : next));

  // A screenshot or photo pasted into the box is read like a dropped file.
  // Text wins: Word or Outlook can put an image beside the text they copy.
  function onPasteFiles(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0 || event.clipboardData.getData('text/plain').trim()) return;
    event.preventDefault();
    handleFiles(files);
  }

  const inbox = (
    <form className="inbox" onSubmit={submit} aria-label="Hand Owly a document">
      <label htmlFor="letter-text" className="sr-only">The letter or document</label>
      <textarea
        id="letter-text"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (checking) setDrawer(e.target.value ? 'paste' : null);
        }}
        onKeyDown={onKeyDown}
        onPaste={onPasteFiles}
        placeholder="Paste the text here, or drop photos or a PDF…"
        aria-describedby="inbox-hint live-line"
      />
      <div className="inbox-bar">
        <label className="btn btn--ghost file-trigger">
          <CameraIcon size={16} /> Add photos or a PDF
          <input
            ref={photoInputRef}
            type="file"
            multiple
            accept={`${STACK_ACCEPT},.txt,.md,text/plain`}
            aria-label="Upload photo or PDF"
            onChange={onPhotoInput}
          />
        </label>
        <span className="inbox-hint" id="inbox-hint">One page or sixty</span>
        <button type="submit" className="btn btn--primary" disabled={!canSubmit}>
          Read it
          <ArrowRightIcon size={16} />
        </button>
      </div>
    </form>
  );

  const composer = (
    <form className="composer" onSubmit={submit} aria-label="Paste a letter">
      <label htmlFor="letter-text" className="composer-label">The letter or document</label>
      <textarea
        id="letter-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Paste the full text of the letter or document…"
        aria-describedby="live-line"
      />
      <div className="composer-actions">
        <label className="btn btn--ghost file-trigger">
          <UploadIcon /> Upload .txt
          <input type="file" accept=".txt,.md,text/plain" onChange={onTextFile} />
        </label>
        {onStack && !photoMode ? (
          <label className="btn btn--ghost file-trigger">
            <UploadIcon /> {stackCopy.intakePdfBtn}
            <input type="file" accept="application/pdf,.pdf" onChange={onPdfFile} />
          </label>
        ) : null}
        <button type="submit" className="btn btn--primary" disabled={!canSubmit}>
          Explain this letter
          <ArrowRightIcon size={16} />
        </button>
      </div>
    </form>
  );

  return (
    <div
      className="intake enter"
      data-drag={drag}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false);
      }}
      onDrop={onDrop}
    >
      <section className="intake-hero" aria-labelledby="intake-title">
        <h1 id="intake-title" className="intake-title" data-view-heading tabIndex={-1}>
          {photoMode ? <>Hand Owly <span className="hl">the paperwork</span></> : <>Drop or paste <span className="hl">the document</span></>}
        </h1>
        <p className="intake-lead">
          {oneWayIn
            ? 'A letter, an email, a long PDF or a pile of photos. Owly reads it, flags scams and traps, and when something asks you to pay, checks your receipts.'
            : photoMode
            ? 'A letter, a long PDF or a pile of photos. Owly summarises each document page by page, flags scams and traps, and checks your receipts against anything that asks you to pay.'
            : 'See what it says, what to do and by when, and check your receipts against anything that asks you to pay. Every fact is marked on the page.'}
        </p>

        {oneWayIn ? (
          inbox
        ) : photoMode && photoFile && photoPreviewUrl ? (
          <section className="confirm" aria-labelledby="photo-confirm-title">
            <input hidden ref={photoInputRef} type="file" multiple accept={STACK_ACCEPT} onChange={onPhotoInput} />
            <div className="confirm-frame">
              <img className="confirm-img" src={photoPreviewUrl} alt="Preview of the page you chose" />
            </div>
            <div className="confirm-side">
              <h2 id="photo-confirm-title" className="confirm-title">Check this photo before reading</h2>
              <p className="confirm-note">The whole page should be visible and upright.</p>
              <div className="confirm-actions">
                <button type="button" className="btn btn--primary btn--lg" onClick={() => onPhoto?.(photoFile)} aria-describedby="photo-disclosure">
                  Read this photo
                </button>
                <button type="button" className="btn btn--secondary" onClick={chooseAnother}>Choose another</button>
              </div>
              <p className="confirm-disclosure" id="photo-disclosure">
                Read on this computer; the text then goes to Claude, Anthropic’s AI. Use fictional documents only.
              </p>
            </div>
          </section>
        ) : photoMode ? (
          <label className="drop">
            <input
              ref={photoInputRef}
              type="file"
              multiple
              accept={STACK_ACCEPT}
              aria-label="Upload photo or PDF"
              onChange={onPhotoInput}
            />
            <span className="drop-icon" aria-hidden="true"><CameraIcon size={28} /></span>
            <span className="drop-cta">{stackCopy.intakeDropCta}</span>
            <span className="drop-hint">{stackCopy.intakeDropHint}</span>
          </label>
        ) : (
          composer
        )}

        {photoProblem ? (
          <div className="problem" role="alert">
            <AlertTriangleIcon size={16} />
            <div>
              <p className="problem-title">{photoProblem.message}</p>
              <ul className="problem-list">
                {photoProblem.recovery.map((step) => <li key={step}>{step}</li>)}
              </ul>
            </div>
          </div>
        ) : null}
        {fileMessage ? (
          <p className="problem" role="alert"><AlertTriangleIcon size={16} /> {fileMessage}</p>
        ) : null}

        <p className="live-line" id="live-line" data-live={checking ? 'checking' : live.available ? 'on' : 'off'} hidden={!!photoFile}>
          <span className="live-dot" aria-hidden="true" />
          {checking ? 'Checking live reading… Text goes to Claude, Anthropic’s AI, for live reads. Use fictional documents only.'
            : live.available ? 'Live reading on: text goes to Claude, Anthropic’s AI. Use fictional documents only.' : 'Live reading off. Sample letters still work.'}
        </p>
      </section>

      <nav className="drawer-links" aria-label="Other ways to start">
        {stackSample ? (
          <button type="button" className="drawer-link drawer-link--primary" disabled={checking} onClick={() => void trySampleStack()}>
            Try a 24-page bundle <ArrowRightIcon size={14} />
          </button>
        ) : null}
        <button type="button" className={stackSample ? 'drawer-link' : 'drawer-link drawer-link--primary'} onClick={() => onFixture(NOTICE_FIXTURE_ID)}>
          Try the €1,240 final notice <ArrowRightIcon size={14} />
        </button>
        <button type="button" className="drawer-link" aria-expanded={drawer === 'samples'} aria-controls="drawer-samples" onClick={() => toggle('samples')}>
          Try a sample letter <ChevronDownIcon size={14} />
        </button>
        {photoMode && !oneWayIn ? (
          <button type="button" className="drawer-link" aria-expanded={drawer === 'paste'} aria-controls="drawer-paste" onClick={() => toggle('paste')}>
            Paste text <ChevronDownIcon size={14} />
          </button>
        ) : null}
      </nav>

      <div id="drawer-samples" className="drawer" hidden={drawer !== 'samples'}>
        <ul className="samples" aria-label="Sample letters (fictional)">
          {APP_SAMPLES.map((f) => {
            const outcome = outcomeOf(f);
            return (
              <li key={f.id}>
                <button type="button" className="sample-card" onClick={() => onFixture(f.id)}>
                  <span className="sample-title">{f.title}</span>
                  <span className="sample-tags">
                    <span className="sample-tag" data-tone={outcome.tone}>{outcome.label}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {photoMode && !oneWayIn ? (
        <div id="drawer-paste" className="drawer" hidden={drawer !== 'paste'}>
          {composer}
        </div>
      ) : null}

      {photoMode && !photoFile ? (
        <section className="case-entry-card" aria-labelledby="case-entry-heading">
          <div className="case-entry-copy">
            <h2 id="case-entry-heading" className="case-entry-title">
              Already paid? Check the receipts first.
            </h2>
            <p className="case-entry-desc">
              Start with the payment notice, then compare up to five receipts against its payment reference.
            </p>
          </div>
          <button type="button" className="btn btn--secondary" onClick={chooseAnother}>
            Upload payment notice
            <ArrowRightIcon size={16} />
          </button>
        </section>
      ) : null}
    </div>
  );
}
