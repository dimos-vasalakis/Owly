import { useEffect, useRef, useState } from 'react';
import type { ExtractStep } from './lib/extract';
import { extract, resolveExtraction } from './lib/extract';
import { FIXTURES } from './lib/fixtures';
import type { ExtractionResult, IntakeInput } from './lib/types';
import { AppHeader } from './components/AppHeader';
import { Intake } from './components/Intake';
import { Processing } from './components/Processing';
import { ResultView } from './components/ResultView';
import { CaseWorkspace, type CaseBillBridge } from './components/case/CaseWorkspace';
import { readPhoto, releasePhoto, type PhotoEvidence } from './lib/photo';
import { useDisplayPrefs } from './hooks/useDisplayPrefs';
import { NocturneGradient } from './components/design/NocturneGradient';
import { Landing } from './components/landing/Landing';
import { WorkspaceSidebar, type OwlStatus } from './components/WorkspaceNavigation';

type View =
  | { name: 'intake' }
  | { name: 'processing' }
  | {
      name: 'result';
      runId: number;
      result: ExtractionResult;
      photo?: PhotoEvidence;
      photoStartedAt?: number;
      /** Set when this notice can be carried into the receipt check without re-upload. */
      bridge?: CaseBillBridge;
    }
  | { name: 'case'; bridge?: CaseBillBridge; key: number };

/** The sample notice that is the same fictional letter as case Sheet A. */
const BRIDGE_SAMPLE_ID = 'en-final-notice-paid';

function bridgeForInput(input: IntakeInput): CaseBillBridge | undefined {
  return input.kind === 'fixture' && input.fixtureId === BRIDGE_SAMPLE_ID ? { kind: 'fixture' } : undefined;
}

type Route = 'landing' | 'app';

/** `/` with no query is the landing page; `/app` and every deep link (?sample, ?mode) is the app. */
function routeFromLocation(): Route {
  if (typeof window === 'undefined') return 'app';
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '' && !window.location.search ? 'landing' : 'app';
}

/** What the sidebar owl shows for each view. */
function owlFor(view: View): OwlStatus {
  switch (view.name) {
    case 'processing':
      return { state: 'working', mood: 'neutral', label: 'Reading the letter' };
    case 'case':
      return { state: 'idle', mood: 'neutral', label: 'Comparing bill & receipt' };
    case 'result':
      if (view.result.kind === 'failure') return { state: 'blocked', mood: 'neutral', label: 'Could not read this one' };
      if (view.result.report && !view.result.report.accepted) return { state: 'waiting', mood: 'neutral', label: 'Needs your eyes' };
      return { state: 'idle', mood: 'happy', label: 'Checked' };
    default:
      return { state: 'idle', mood: 'neutral', label: 'Ready' };
  }
}

function initialViewFromLocation(): View {
  if (typeof window === 'undefined') return { name: 'intake' };
  const params = new URLSearchParams(window.location.search);
  const sampleId = params.get('sample');
  if (sampleId && FIXTURES.some((f) => f.id === sampleId)) {
    return { name: 'intake' };
  }
  if (params.get('mode') === 'case') {
    return { name: 'case', key: 0 };
  }
  return { name: 'intake' };
}

/**
 * App shell. One linear flow: intake → processing → result.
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
    document.title = route === 'landing' ? 'PlainPaper · Vet the notice. Check the receipt.' : 'PlainPaper Access';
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
  const [step, setStep] = useState<ExtractStep['id']>('reading');
  const previousView = useRef<View['name'] | null>(null);
  const runIdRef = useRef(0);
  const currentPhotoRef = useRef<PhotoEvidence | null>(null);

  const photoRequest = useRef<AbortController | null>(null);

  function clearPhoto() {
    photoRequest.current?.abort();
    photoRequest.current = null;
    releasePhoto(currentPhotoRef.current);
    currentPhotoRef.current = null;
  }

  useEffect(() => () => {
    runIdRef.current++;
    clearPhoto();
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
      document.querySelector<HTMLElement>('[data-view-heading]')?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    });
    return () => cancelAnimationFrame(id);
  }, [view.name]);

  function beginRun() {
    const runId = ++runIdRef.current;
    clearPhoto();
    setView({ name: 'processing' });
    setStep('reading');
    return { runId, onStep: (next: ExtractStep['id']) => {
      if (runIdRef.current === runId) setStep(next);
    } };
  }

  async function run(input: IntakeInput) {
    const { runId, onStep } = beginRun();
    const result = await extract(input, { onStep });
    if (runIdRef.current === runId) setView({ name: 'result', runId, result, bridge: bridgeForInput(input) });
  }

  async function runPhoto(file: File) {
    const photoStartedAt = performance.now();
    const { runId, onStep } = beginRun();
    const controller = new AbortController();
    photoRequest.current = controller;
    const { result, photo } = await readPhoto(file, { onStep, signal: controller.signal });
    if (runIdRef.current !== runId) {
      releasePhoto(photo);
      return;
    }
    photoRequest.current = null;
    currentPhotoRef.current = photo ?? null;
    setView({ name: 'result', runId, result, photo, photoStartedAt, bridge: { kind: 'photo', file } });
  }

  // Deep links are text sample playback, never photo reads.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('sample');
    if (!id || !FIXTURES.some((f) => f.id === id)) return;
    // &fast=1 skips the simulated latency; same validator path as the UI.
    const input = { kind: 'fixture', fixtureId: id } as const;
    if (params.get('fast') === '1') {
      setView({ name: 'result', runId: 0, result: resolveExtraction(input), bridge: bridgeForInput(input) });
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
    if (window.location.pathname !== '/app' || window.location.search) window.history.replaceState(null, '', '/app');
    setView({ name: 'intake' });
    setStep('reading');
  };

  const openCase = (bridge?: CaseBillBridge) => {
    runIdRef.current++;
    clearPhoto();
    const targetUrl = '/app?mode=case';
    if (window.location.pathname + window.location.search !== targetUrl) {
      window.history.replaceState(null, '', targetUrl);
    }
    setView({ name: 'case', bridge, key: runIdRef.current });
    setStep('reading');
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <div className="ws" data-view={view.name}>
        <NocturneGradient className="ws-ground" />
        <div className="ws-panel">
          <WorkspaceSidebar
            owl={owlFor(view)}
            section={view.name === 'case' ? 'case' : 'letter'}
            onNew={home}
            onCase={() => openCase()}
            onLanding={onLanding}
          />
          <div className="ws-main">
      <AppHeader prefs={prefs} onHome={home} inCaseView={view.name === 'case'} />

      <main id="main" data-view={view.name}>
        {view.name === 'intake' ? <Intake
          onText={(text) => void run({ kind: 'text', text })}
          onFixture={(fixtureId) => void run({ kind: 'fixture', fixtureId })}
          onPhoto={__JUDGE_PHOTO_ENABLED__ ? (file) => void runPhoto(file) : undefined}
          onCompareCase={() => openCase()}
        /> : null}

        {view.name === 'processing' ? <Processing step={step} /> : null}

        {view.name === 'result' ? (
          <ResultView
            key={view.runId}
            result={view.result}
            photo={view.photo}
            photoStartedAt={view.photoStartedAt}
            onRestart={home}
            onSample={() => void run({ kind: 'fixture', fixtureId: 'en-insurance-denial-clean' })}
            onCheckReceipts={view.bridge ? () => openCase(view.bridge) : undefined}
          />
        ) : null}

        {view.name === 'case' ? (
          <CaseWorkspace
            key={view.key}
            onBackToSingleLetter={home}
            livePhotoEnabled={__JUDGE_PHOTO_ENABLED__}
            initialBill={view.bridge}
          />
        ) : null}
      </main>

      {view.name === 'intake' ? (
        <footer className="footer">
          <p>
            Fictional demo letters only. Not legal or financial advice.{' '}
            <a href="https://github.com/nikolas-sapa/plainpaper">Source</a>
          </p>
        </footer>
      ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
