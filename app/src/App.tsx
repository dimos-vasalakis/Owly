import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExtractStep } from './lib/extract';
import { extract, liveStatus, resolveExtraction } from './lib/extract';
import { APP_SAMPLES, NOTICE_FIXTURE_ID } from './lib/fixtures';
import type { ExtractionResult, IntakeInput } from './lib/types';
import { createNoticeHandoffPayload } from './lib/case/handoff';
import { releaseCaseDocumentMedia } from './lib/case/read';
import { CASE_FIXTURES } from '../../tests/case-fixtures.ts';
import { withSamplePicture } from './lib/sample-images';
import { AppHeader, type JourneyProgress, type JourneyStep, type OwlStatus } from './components/AppHeader';
import { Intake } from './components/Intake';
import { Processing } from './components/Processing';
import { ResultView, type ScamSafeMode } from './components/ResultView';
import { StackDocumentSection, StackView } from './components/StackView';
import { AskPapers, useAskPapers } from './components/AskPapers';
import { CaseWorkspace } from './components/case/CaseWorkspace';
import { TriageWorkspace, type NoticeSource, type TriagePhase } from './components/triage/TriageWorkspace';
import { readPhoto, releasePhoto, type PhotoEvidence } from './lib/photo';
import { useDisplayPrefs } from './hooks/useDisplayPrefs';
import { DaylightSky } from './components/design/DaylightSky';
import { Landing } from './components/landing/Landing';
import { BROWSER_OCR, PHOTO_INTAKE } from './lib/browser-ocr';
import { documentToOpen, runStackPipeline, stackSourceName } from './lib/stack/pipeline';
import { loadSampleStack } from './lib/stack/sample';
import { STACK_COPY } from './lib/stack/copy';
import { buildCaseBillFromStackLetter, isHostileExtraction, isScamDocument } from './lib/stack/handoff';
import { formatPageRange } from './lib/stack/grouping';
import { renderPdfPageAsJpeg } from './lib/stack/pdf-reader';
import type { StackInput, StackLetterResult, StackProgressSnapshot } from './lib/stack/types';

type StackViewState = {
  name: 'stack';
  runId: number;
  input: StackInput;
  snapshot: StackProgressSnapshot;
};

type ResultViewState = {
  name: 'result';
  runId: number;
  result: ExtractionResult;
  photo?: PhotoEvidence;
  photoStartedAt?: number;
  fromStack?: StackViewState;
  stackLetter?: StackLetterResult;
  backLabel?: string;
  scam?: ScamSafeMode;
};

type TriageReturnView = ResultViewState | StackViewState;

type TriageSession = { key: number; notice: NoticeSource | null; fromKey: string | null };

type View =
  | { name: 'intake' }
  | { name: 'processing' }
  | ResultViewState
  | StackViewState
  | { name: 'triage'; notice: NoticeSource | null; from: TriageReturnView | null }
  | { name: 'case' };

type Route = 'landing' | 'app';

const REPO_URL = 'https://github.com/dimos-vasalakis/PlainPaper-hackathon';

/** `/` with no query is the landing page; `/app` and every deep link (?sample, ?mode) is the app. */
function routeFromLocation(): Route {
  if (typeof window === 'undefined') return 'app';
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '' && !window.location.search ? 'landing' : 'app';
}

/** What the owl in the bar shows for each view. */
function owlFor(view: View, phase: TriagePhase): OwlStatus {
  switch (view.name) {
    case 'processing':
      return { state: 'working', mood: 'neutral', label: 'Reading the document' };
    case 'stack': {
      const { stage, telemetry, actionable } = view.snapshot;
      if (stage === 'reading' || stage === 'classifying') {
        return { state: 'working', mood: 'neutral', label: `Reading pages (${telemetry.pagesRead}/${telemetry.totalPages || '…'})` };
      }
      if (stage === 'extracting') return { state: 'working', mood: 'neutral', label: 'Summarising documents' };
      if (stage === 'error') return { state: 'blocked', mood: 'neutral', label: 'Could not read these pages' };
      if (stage === 'cancelled') return { state: 'waiting', mood: 'neutral', label: 'Reading stopped' };
      if (telemetry.scamCount > 0) {
        return { state: 'blocked', mood: 'neutral', label: telemetry.scamCount === 1 ? '1 looks like a scam' : `${telemetry.scamCount} look like scams` };
      }
      return {
        state: 'idle',
        mood: 'happy',
        label:
          actionable.length > 0
            ? `${actionable.length} ${actionable.length === 1 ? 'needs' : 'need'} you`
            : `${telemetry.documentCount} ${telemetry.documentCount === 1 ? 'document' : 'documents'} read`,
      };
    }
    case 'triage':
      if (phase.approved) return { state: 'idle', mood: 'happy', label: 'Reply approved' };
      if (phase.replyReady) return { state: 'idle', mood: 'happy', label: 'One receipt matches' };
      return { state: 'idle', mood: 'neutral', label: 'Checking receipts' };
    case 'case':
      return { state: 'idle', mood: 'neutral', label: 'Comparing bill & receipt' };
    case 'result':
      if (view.scam) return { state: 'blocked', mood: 'neutral', label: 'Looks like a scam' };
      if (view.result.kind === 'failure') return { state: 'blocked', mood: 'neutral', label: 'Could not read this one' };
      if (view.result.report && !view.result.report.accepted) return { state: 'waiting', mood: 'neutral', label: 'Needs your eyes' };
      return { state: 'idle', mood: 'happy', label: 'Notice checked' };
    default:
      return { state: 'idle', mood: 'neutral', label: 'Ready' };
  }
}

function initialViewFromLocation(): View {
  if (typeof window === 'undefined') return { name: 'intake' };
  const params = new URLSearchParams(window.location.search);
  const sampleId = params.get('sample');
  if (sampleId && APP_SAMPLES.some((f) => f.id === sampleId)) {
    return { name: 'intake' };
  }
  const mode = params.get('mode');
  if (mode === 'case') return { name: 'case' };
  if (mode === 'triage') {
    // The no-key demo path: the sample notice, ready for receipts.
    return { name: 'triage', notice: { kind: 'fixture', document: withSamplePicture(CASE_FIXTURES.sheetA) }, from: null };
  }
  return { name: 'intake' };
}

function initialStackSnapshot(input: StackInput): StackProgressSnapshot {
  const totalPages = input.kind === 'images' ? input.files.length : 0;
  return {
    stage: 'reading',
    sourceName: stackSourceName(input),
    inputKind: input.kind,
    totalPages,
    pages: [],
    classifications: {},
    actionable: [],
    informational: [],
    irrelevant: [],
    summaries: {},
    records: [],
    telemetry: {
      totalPages,
      pagesRead: 0,
      pagesClassified: 0,
      textPages: 0,
      ocrPages: 0,
      classifyCalls: 0,
      actionableFound: 0,
      actionableExtracted: 0,
      paymentCount: 0,
      irrelevantCount: 0,
      documentCount: 0,
      documentsSummarized: 0,
      scamCount: 0,
      wallTimeMs: 0,
      readMs: 0,
      classifyMs: 0,
      extractMs: 0,
      models: [],
      costUsd: null,
    },
    error: null,
  };
}

/**
 * App shell. One journey: vet the notice → check receipts → review the reply.
 * Focus moves to the new view's heading on each transition so keyboard and
 * screen-reader users hear where they are. A run token invalidates in-flight
 * work on restart so a late response cannot repopulate the old result, image,
 * highlight, or timer.
 */
export function App() {
  const [route, setRoute] = useState<Route>(routeFromLocation);
  const prefs = useDisplayPrefs();

  useEffect(() => {
    const onPop = () => setRoute(routeFromLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.title = route === 'landing' ? 'Owly · The owl reads the fine print before you pay' : 'Owly';
  }, [route]);

  const go = (next: Route) => {
    window.history.pushState(null, '', next === 'landing' ? '/' : '/app');
    setRoute(next);
    window.scrollTo({ top: 0 });
  };

  if (route === 'landing') {
    return (
      <>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <Landing onOpenApp={() => go('app')} />
      </>
    );
  }
  return <Workspace prefs={prefs} onLanding={() => go('landing')} />;
}

function Workspace({ prefs, onLanding }: { prefs: ReturnType<typeof useDisplayPrefs>; onLanding: () => void }) {
  const [view, setView] = useState<View>(initialViewFromLocation);
  // The document open on its own page inside the stack overview; kept while a
  // checked card or receipt check is open, so Back lands on that document.
  const [stackDocId, setStackDocId] = useState<string | null>(null);
  // The overview row a checked card or receipt check was opened from, so Back focuses it.
  const stackReturnId = useRef<string | null>(null);
  // One receipt check per vetted notice. It stays mounted (hidden) while the
  // notice is on screen, so stepping back and forward keeps the receipts,
  // the selection and any approval, and never re-reads a photo.
  const triageKey = useRef(0);
  const [session, setSession] = useState<TriageSession | null>(() =>
    view.name === 'triage' ? { key: 0, notice: view.notice, fromKey: view.from ? `${view.from.name}-${view.from.runId}` : null } : null,
  );
  const [step, setStep] = useState<ExtractStep['id']>('reading');
  const [phase, setPhase] = useState<TriagePhase>({ replyReady: false, approved: false });
  const previousView = useRef<View['name'] | null>(null);
  const runIdRef = useRef(0);
  const currentPhotoRef = useRef<PhotoEvidence | null>(null);
  /** The run that produced the current notice result, to decide whether it can hand off. */
  const lastInput = useRef<{ kind: 'fixture'; fixtureId: string } | { kind: 'photo'; file: File } | { kind: 'text' } | null>(null);

  const photoRequest = useRef<AbortController | null>(null);
  const stackRequest = useRef<AbortController | null>(null);
  const latestStackRef = useRef<StackViewState | null>(null);
  const receiptHandoffSeq = useRef(0);
  // Ask your papers: one answer per pile, shared by the overview and a
  // document's checked page, so it survives opening a document and coming back.
  // latestStackRef changes together with setView, so this render sees it.
  const askStack = latestStackRef.current;
  const ask = useAskPapers(askStack?.snapshot ?? null, askStack?.input ?? null);

  function clearPhoto() {
    photoRequest.current?.abort();
    photoRequest.current = null;
    releasePhoto(currentPhotoRef.current);
    currentPhotoRef.current = null;
  }

  function clearStack() {
    stackRequest.current?.abort();
    stackRequest.current = null;
    latestStackRef.current = null;
    setStackDocId(null);
    stackReturnId.current = null;
  }

  useEffect(() => () => {
    runIdRef.current++;
    clearPhoto();
    clearStack();
  }, []);

  useEffect(() => {
    // Keep the browser's natural tab order on first load: the skip link and
    // header controls must come before the intake heading. Only move focus
    // when the view actually changes.
    if (previousView.current === null || previousView.current === view.name) {
      previousView.current = view.name;
      return;
    }
    previousView.current = view.name;
    const id = requestAnimationFrame(() => {
      // Back on the overview from a checked card or receipt check: land on that document's row.
      const row = view.name === 'stack' && stackReturnId.current ? document.getElementById(`doc-${stackReturnId.current}`) : null;
      const open = row?.querySelector<HTMLElement>('[data-open-doc]');
      if (row && open) {
        row.scrollIntoView({ block: 'center' });
        open.focus({ preventScroll: true });
        return;
      }
      // A kept receipt check may sit hidden in the page; focus the visible view's heading.
      const headings = document.querySelectorAll<HTMLElement>('[data-view-heading]');
      [...headings].find((h) => !h.closest('[hidden]'))?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    });
    return () => cancelAnimationFrame(id);
  }, [view.name]);

  function beginRun() {
    const runId = ++runIdRef.current;
    clearPhoto();
    clearStack();
    setSession(null);
    setView({ name: 'processing' });
    setStep('reading');
    return { runId, onStep: (next: ExtractStep['id']) => {
      if (runIdRef.current === runId) setStep(next);
    } };
  }

  async function run(input: IntakeInput) {
    const { runId, onStep } = beginRun();
    lastInput.current = input.kind === 'fixture' ? { kind: 'fixture', fixtureId: input.fixtureId } : { kind: 'text' };
    const result = await extract(input, { onStep });
    if (runIdRef.current === runId) setView({ name: 'result', runId, result });
  }

  // Asked once per visit: is live reading switched on here?
  const liveCheck = useRef<Promise<boolean> | null>(null);
  function liveReading(): Promise<boolean> {
    liveCheck.current ??= liveStatus().then((status) => {
      // A failed check is asked again next time, not remembered for the visit.
      if (!status.available) liveCheck.current = null;
      return status.available;
    });
    return liveCheck.current;
  }

  /**
   * Pasted text takes the same way in as photos and PDFs: the reader sorts it,
   * summarises it and opens it. A known sample letter still plays back
   * offline, and without live reading the text card explains what is missing.
   */
  // Ask early, so a paste does not wait on the check.
  useEffect(() => {
    if (BROWSER_OCR) void liveReading();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function readText(text: string) {
    const sample = resolveExtraction({ kind: 'text', text }).origin?.mode === 'fixture';
    // Same rule as the intake's one box: the hosted reader (browser OCR build) with live reading on.
    if (sample || !BROWSER_OCR) return run({ kind: 'text', text });
    const before = runIdRef.current;
    const live = await liveReading();
    // The user started something else while we asked: leave it alone.
    if (runIdRef.current !== before) return;
    return live ? runStack({ kind: 'text', text }) : run({ kind: 'text', text });
  }

  async function runPhoto(file: File) {
    const photoStartedAt = performance.now();
    const { runId, onStep } = beginRun();
    lastInput.current = { kind: 'photo', file };
    const controller = new AbortController();
    photoRequest.current = controller;
    const { result, photo } = await readPhoto(file, { onStep, signal: controller.signal });
    if (runIdRef.current !== runId) {
      releasePhoto(photo);
      return;
    }
    photoRequest.current = null;
    currentPhotoRef.current = photo ?? null;
    setView({ name: 'result', runId, result, photo, photoStartedAt });
  }

  async function runStack(input: StackInput) {
    const runId = ++runIdRef.current;
    clearPhoto();
    clearStack();
    lastInput.current = null;
    setSession(null);
    const controller = new AbortController();
    stackRequest.current = controller;

    const initial: StackViewState = {
      name: 'stack',
      runId,
      input,
      snapshot: initialStackSnapshot(input),
    };
    latestStackRef.current = initial;
    setView(initial);

    const finalSnapshot = await runStackPipeline(input, {
      signal: controller.signal,
      onProgress: (snap) => {
        if (runIdRef.current !== runId) return;
        const nextState: StackViewState = { name: 'stack', runId, input, snapshot: snap };
        latestStackRef.current = nextState;
        setView((prev) => (prev.name === 'stack' && prev.runId === runId ? nextState : prev));
      },
    });

    if (runIdRef.current !== runId) return;
    stackRequest.current = null;
    const doneState: StackViewState = { name: 'stack', runId, input, snapshot: finalSnapshot };
    latestStackRef.current = doneState;
    // One document: open it straight onto its own checked page.
    const lone = documentToOpen(finalSnapshot);
    if (lone) {
      stackReturnId.current = lone.group.id;
      openStackLetter(doneState, lone, { lone: true });
      return;
    }
    setView((prev) => (prev.name === 'stack' && prev.runId === runId ? doneState : prev));
  }

  function cancelStack() {
    stackRequest.current?.abort();
  }

  function openStackLetter(stackState: StackViewState, letter: StackLetterResult, opts: { lone?: boolean } = {}) {
    if (!letter.extraction) return;
    clearPhoto();
    const pageRange = formatPageRange(letter.group.pages);
    const multi = letter.group.pages.length > 1;
    const { sourceName } = stackState.snapshot;
    const where =
      stackState.input.kind === 'text'
        ? multi ? `${sourceName} · Parts ${pageRange}` : sourceName
        : stackState.input.kind === 'images' && stackState.input.files.length === 1
          ? sourceName
          : `${sourceName} · ${multi ? `Pages ${pageRange}` : `Page ${pageRange}`}`;
    const firstPage = stackState.snapshot.pages.find((p) => p.index === letter.group.startPage);
    // Label the source clearly with the page number(s) so evidence links point back to the stack page.
    const extraction: ExtractionResult =
      letter.extraction.kind === 'card'
        ? {
            ...letter.extraction,
            source: {
              ...letter.extraction.source,
              label: where,
            },
          }
        : letter.extraction;

    let photo: PhotoEvidence | undefined;
    if (firstPage?.imageBlob && !multi && firstPage.width > 0 && firstPage.height > 0) {
      const imageUrl = URL.createObjectURL(firstPage.imageBlob);
      photo = {
        imageUrl,
        width: firstPage.width,
        height: firstPage.height,
        alt: `Page ${pageRange} from ${stackState.snapshot.sourceName}`,
        lines: firstPage.lines,
      };
      currentPhotoRef.current = photo;
    }

    const summaryState = stackState.snapshot.summaries[letter.group.id];
    const hostileScam = Boolean(letter.group.injectionDetected || isHostileExtraction(letter.extraction) || summaryState?.summary?.injection_detected);
    const scamSummary = !hostileScam && summaryState?.status === 'ready' && summaryState.summary?.risk.level === 'scam' ? summaryState.summary : null;
    const scam: ScamSafeMode | undefined = isScamDocument(letter.group, summaryState, letter.extraction)
      ? {
          reasons: (scamSummary?.risk.reasons ?? []).map((text, i) => ({ text, quote: scamSummary?.risk.quotes?.[i] ?? null })),
          summary: scamSummary?.summary,
          hostile: hostileScam,
        }
      : undefined;

    setView({
      name: 'result',
      runId: stackState.runId,
      result: extraction,
      photo,
      fromStack: stackState,
      stackLetter: letter,
      backLabel: opts.lone ? STACK_COPY.en.backToAll : STACK_COPY.en.backToStack(pageRange, multi),
      scam,
    });
  }

  async function openStackReceiptCheck(stackState: StackViewState, letter: StackLetterResult, returnTo: TriageReturnView) {
    const fromKey = `stack-${stackState.runId}-${letter.group.id}`;
    // Reuse the existing triage session immediately without re-rendering or allocating a new Blob URL.
    if (session && session.fromKey === fromKey) {
      setView({ name: 'triage', notice: session.notice, from: returnTo });
      return;
    }

    const seq = ++receiptHandoffSeq.current;
    const firstPage = stackState.snapshot.pages.find((p) => p.index === letter.group.startPage);
    let imageBlob = firstPage?.imageBlob ?? null;
    let imageWidth = firstPage?.width;
    let imageHeight = firstPage?.height;

    // For text-layer PDF notices, render the notice page on demand so receipt matching shows the page still too.
    if (!imageBlob && stackState.input.kind === 'pdf') {
      const rendered = await renderPdfPageAsJpeg(stackState.input.file, letter.group.startPage);
      if (runIdRef.current !== stackState.runId || receiptHandoffSeq.current !== seq) return;
      if (rendered) {
        imageBlob = rendered.blob;
        imageWidth = rendered.width;
        imageHeight = rendered.height;
      }
    }

    if (runIdRef.current !== stackState.runId || receiptHandoffSeq.current !== seq) return;
    const billDoc = buildCaseBillFromStackLetter(letter, stackState.snapshot.pages, {
      imageBlob,
      imageWidth,
      imageHeight,
    });
    if (!billDoc) return;
    const isSample = stackState.input.kind === 'pdf' && stackState.input.isSample === true;
    openTriage({ kind: 'document', document: billDoc, isSample }, returnTo, fromKey);
  }

  // Deep links are text sample playback, never photo reads. `?stack=sample`
  // reads the demo PDF bundle through the live stack reader.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('stack') === 'sample') {
      let cancelled = false;
      const start = window.setTimeout(() => {
        void loadSampleStack().then(
          (input) => {
            if (!cancelled) void runStack(input);
          },
          // The intake stays open; its own sample button explains the failure.
          (error: unknown) => console.warn('Owly: the sample bundle could not be loaded', error),
        );
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(start);
      };
    }
    const id = params.get('sample');
    if (!id || !APP_SAMPLES.some((f) => f.id === id)) return;
    // &fast=1 skips the simulated latency; same validator path as the UI.
    const input = { kind: 'fixture', fixtureId: id } as const;
    if (params.get('fast') === '1') {
      lastInput.current = { kind: 'fixture', fixtureId: id };
      setView({ name: 'result', runId: 0, result: resolveExtraction(input) });
      return;
    }
    // StrictMode tears down the first effect before the queued read begins.
    const start = window.setTimeout(() => void run(input), 0);
    return () => window.clearTimeout(start);
    // Run once on load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const home = () => {
    runIdRef.current++;
    clearPhoto();
    clearStack();
    lastInput.current = null;
    setSession(null);
    if (window.location.pathname !== '/app' || window.location.search) window.history.replaceState(null, '', '/app');
    setView({ name: 'intake' });
    setStep('reading');
  };

  const openTriage = (notice: NoticeSource | null, from: TriageReturnView | null, explicitKey?: string) => {
    const fromKey = explicitKey ?? (from ? `${from.name}-${from.runId}` : null);
    if (session && fromKey && session.fromKey === fromKey) {
      // Back to the same notice's receipts: release any unused newly created document media and keep session.
      if (notice?.kind === 'document' && notice.document !== (session.notice?.kind === 'document' ? session.notice.document : null)) {
        releaseCaseDocumentMedia(notice.document);
      }
      setView({ name: 'triage', notice: session.notice, from });
      return;
    }
    setPhase({ replyReady: false, approved: false });
    setSession({ key: ++triageKey.current, notice, fromKey });
    setView({ name: 'triage', notice, from });
  };

  /** Can this notice result hand off to receipt triage without a new upload? */
  function handoffFor(current: ResultViewState): NoticeSource | null {
    if (current.fromStack) return null;
    const input = lastInput.current;
    if (!input || current.result.kind !== 'card') return null;
    if (input.kind === 'fixture') {
      return input.fixtureId === NOTICE_FIXTURE_ID ? { kind: 'fixture', document: withSamplePicture(CASE_FIXTURES.sheetA) } : null;
    }
    if (input.kind === 'photo' && PHOTO_INTAKE) {
      const handoff = createNoticeHandoffPayload(input.file, current.result);
      return handoff.ok ? { kind: 'photo', file: handoff.payload.file, label: handoff.payload.sourceLabel } : null;
    }
    return null;
  }

  const resultHandoff = view.name === 'result' && !view.scam ? handoffFor(view) : null;
  const hasStackReceiptHandoff = PHOTO_INTAKE && Boolean(view.name === 'result' && !view.scam && view.fromStack && view.stackLetter?.canCheckReceipt);

  const onPhaseChange = useCallback((next: TriagePhase) => {
    setPhase((prev) => (prev.replyReady === next.replyReady && prev.approved === next.approved ? prev : next));
  }, []);

  const progress: JourneyProgress = useMemo(() => {
    const reachable = new Set<JourneyStep>();
    const done = new Set<JourneyStep>();
    let current: JourneyStep = 'vet';
    if (view.name === 'result') {
      if (resultHandoff || hasStackReceiptHandoff) reachable.add('receipts');
    } else if (view.name === 'stack') {
      if (PHOTO_INTAKE && view.snapshot.actionable.some((a) => a.canCheckReceipt)) reachable.add('receipts');
    } else if (view.name === 'triage') {
      current = phase.replyReady ? 'reply' : 'receipts';
      if (view.from) {
        reachable.add('vet');
        done.add('vet');
      }
      reachable.add('receipts');
      if (phase.replyReady) {
        reachable.add('reply');
        done.add('receipts');
      }
      if (phase.approved) done.add('reply');
    } else if (view.name === 'case') {
      current = 'receipts';
    }
    return {
      current,
      reachable,
      done,
      onStep: (target) => {
        if (target === 'vet' && view.name === 'triage' && view.from) {
          if (view.from.name === 'stack' && latestStackRef.current && latestStackRef.current.runId === view.from.runId) {
            setView(latestStackRef.current);
          } else {
            setView(view.from);
          }
        } else if (target === 'receipts' && view.name === 'result' && (resultHandoff || hasStackReceiptHandoff)) {
          if (view.fromStack && view.stackLetter) {
            void openStackReceiptCheck(view.fromStack, view.stackLetter, view);
          } else if (resultHandoff) {
            openTriage(resultHandoff, view);
          }
        } else if (target === 'receipts' && view.name === 'stack') {
          const payment = view.snapshot.actionable.find((a) => a.canCheckReceipt);
          if (payment) void openStackReceiptCheck(view, payment, view);
        } else if (view.name === 'triage') {
          const id = target === 'reply' ? 'triage-reply' : 'triage-receipts';
          const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
          document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        }
      },
    };
    // resultHandoff derives from view and a ref; view covers it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, phase]);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <div className="ws" data-view={view.name}>
        <DaylightSky className="ws-ground" />
        <AppHeader prefs={prefs} owl={owlFor(view, phase)} progress={progress} onHome={home} onLanding={onLanding} />

        <div className="ws-main">
          <main id="main" data-view={view.name}>
            {view.name === 'intake' ? <Intake
              onText={(text) => void readText(text)}
              onFixture={(fixtureId) => void run({ kind: 'fixture', fixtureId })}
              onPhoto={PHOTO_INTAKE ? (file) => void runPhoto(file) : undefined}
              onStack={(input) => void runStack(input)}
            /> : null}

            {view.name === 'processing' ? <Processing step={step} /> : null}

            {view.name === 'stack' ? (
              <StackView
                snapshot={view.snapshot}
                ask={ask}
                onRestart={home}
                onCancel={cancelStack}
                onOpenLetter={(letter) => {
                  stackReturnId.current = letter.group.id;
                  openStackLetter(view, letter);
                }}
                onCheckReceipt={(letter) => {
                  stackReturnId.current = letter.group.id;
                  void openStackReceiptCheck(view, letter, view);
                }}
                openDocId={stackDocId}
                onOpenDoc={setStackDocId}
              />
            ) : null}

            {view.name === 'result' ? (
              <ResultView
                key={`${view.runId}-${view.stackLetter?.group.id ?? 'single'}`}
                result={view.result}
                photo={view.photo}
                photoStartedAt={view.photoStartedAt}
                backLabel={view.backLabel}
                scam={view.scam}
                extra={view.fromStack && view.stackLetter && !view.scam ? (() => {
                  // One page per document: its summary and pages sit under the checked card.
                  const latest = latestStackRef.current;
                  const snap = (latest && latest.runId === view.fromStack.runId ? latest : view.fromStack).snapshot;
                  const letter = view.stackLetter;
                  return (
                    <>
                      <AskPapers state={ask} snapshot={snap} copy={STACK_COPY.en.ask} suggestions={[]} />
                      <StackDocumentSection letter={letter} summary={snap.summaries[letter.group.id]} snapshot={snap} />
                    </>
                  );
                })() : undefined}
                onRestart={() => {
                  if (view.fromStack) {
                    clearPhoto();
                    const latest = latestStackRef.current;
                    setView(latest && latest.runId === view.fromStack.runId ? latest : view.fromStack);
                  } else {
                    home();
                  }
                }}
                onSample={() => void run({ kind: 'fixture', fixtureId: NOTICE_FIXTURE_ID })}
                onAlreadyPaid={
                  hasStackReceiptHandoff
                    ? () => void openStackReceiptCheck(view.fromStack!, view.stackLetter!, view)
                    : resultHandoff
                      ? () => openTriage(resultHandoff, view)
                      : undefined
                }
              />
            ) : null}

            {session ? (
              <div className="triage-host" hidden={view.name !== 'triage'}>
                <TriageWorkspace
                  key={session.key}
                  notice={session.notice}
                  livePhotoEnabled={PHOTO_INTAKE}
                  onBackToNotice={
                    view.name === 'triage' && view.from
                      ? () => {
                          const target = view.from!;
                          if (target.name === 'stack' && latestStackRef.current && latestStackRef.current.runId === target.runId) {
                            setView(latestStackRef.current);
                          } else {
                            setView(target);
                          }
                        }
                      : undefined
                  }
                  onPhaseChange={onPhaseChange}
                />
              </div>
            ) : null}

            {view.name === 'case' ? (
              <CaseWorkspace
                onBackToSingleLetter={home}
                livePhotoEnabled={PHOTO_INTAKE}
              />
            ) : null}
          </main>

          {view.name === 'intake' ? (
            <footer className="footer">
              <p>
                Fictional demo letters only. Not legal or financial advice.{' '}
                <a href={REPO_URL}>Source</a>
              </p>
            </footer>
          ) : null}
        </div>
      </div>
    </>
  );
}
