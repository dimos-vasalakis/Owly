import { useEffect, useRef, useState } from 'react';
import type { ExtractStep } from './lib/extract';
import { extract, resolveExtraction } from './lib/extract';
import { FIXTURES } from './lib/fixtures';
import type { ExtractionResult, IntakeInput } from './lib/types';
import { AppHeader } from './components/AppHeader';
import { Intake } from './components/Intake';
import { Processing } from './components/Processing';
import { ResultView } from './components/ResultView';
import { readPhoto, releasePhoto, type PhotoEvidence } from './lib/photo';
import { useDisplayPrefs } from './hooks/useDisplayPrefs';

type View =
  | { name: 'intake' }
  | { name: 'processing' }
  | { name: 'result'; runId: number; result: ExtractionResult; photo?: PhotoEvidence; photoStartedAt?: number };

/**
 * App shell. One linear flow: intake → processing → result.
 * Focus moves to the new view's heading on each transition so keyboard and
 * screen-reader users hear where they are. A run token invalidates in-flight
 * work on restart so a late response cannot repopulate the old result, image,
 * highlight, or timer.
 */
export function App() {
  const [view, setView] = useState<View>({ name: 'intake' });
  const [step, setStep] = useState<ExtractStep['id']>('reading');
  const prefs = useDisplayPrefs();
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
    if (runIdRef.current === runId) setView({ name: 'result', runId, result });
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
    setView({ name: 'result', runId, result, photo, photoStartedAt });
  }

  // Deep links are text sample playback, never photo reads.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('sample');
    if (!id || !FIXTURES.some((f) => f.id === id)) return;
    // &fast=1 skips the simulated latency; same validator path as the UI.
    const input = { kind: 'fixture', fixtureId: id } as const;
    if (params.get('fast') === '1') {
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
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    setView({ name: 'intake' });
    setStep('reading');
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <AppHeader prefs={prefs} onHome={home} />

      <main id="main">
        {view.name === 'intake' ? <Intake
          onText={(text) => void run({ kind: 'text', text })}
          onFixture={(fixtureId) => void run({ kind: 'fixture', fixtureId })}
          onPhoto={__JUDGE_PHOTO_ENABLED__ ? (file) => void runPhoto(file) : undefined}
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
          />
        ) : null}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <p>
            All sample letters are fictional. With live reading on, text you submit is sent to Fireworks AI
            for processing. Don’t use real personal documents in this demo. Not legal or financial advice.
          </p>
          <p>
            <a href="https://github.com/nikolas-sapa/plainpaper">Source on GitHub</a>
          </p>
        </div>
      </footer>
    </>
  );
}
