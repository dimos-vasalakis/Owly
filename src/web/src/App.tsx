import { useEffect, useRef, useState } from 'react';
import type { ExtractStep } from './lib/extract';
import { extract, resolveExtraction } from './lib/extract';
import { FIXTURES } from './lib/fixtures';
import type { ExtractionResult, IntakeInput, VerifiedSpan } from './lib/types';
import { AppHeader } from './components/AppHeader';
import { Intake } from './components/Intake';
import { Processing } from './components/Processing';
import { ResultView } from './components/ResultView';
import type { TimingOrigin } from './components/ResultView';
import type { ContactStatusView } from './components/ActionCardView';
import type { PhotoEvidence } from './components/SourceDocument';
import { useDisplayPrefs } from './hooks/useDisplayPrefs';

interface MockRunOptions {
  delayMs?: number;
  contactDelayMs?: number;
}

type View =
  | { name: 'intake' }
  | { name: 'processing'; input: IntakeInput }
  | {
      name: 'result';
      runId: number;
      result: ExtractionResult;
      photo?: PhotoEvidence;
      checkedSpans?: Record<string, VerifiedSpan | null>;
      contact?: ContactStatusView;
      contactPending?: boolean;
      timingStart?: number;
      timingOrigin?: TimingOrigin;
    };

/**
 * Integration seam for Agent 1's `readPhoto(file, { onStep })` from
 * `src/web/src/lib/photo.ts`. On the integration branch this becomes a direct
 * import; on this lane it refuses honestly so no fake photo read can ship.
 * The dev-only judge mock below exercises the viewer with synthetic geometry
 * until that handoff lands.
 */
async function readPhotoForJudge(
  _file: File,
  onStep: (step: ExtractStep['id']) => void,
): Promise<{ result: ExtractionResult; photo?: PhotoEvidence }> {
  onStep('reading');
  onStep('extracting');
  onStep('verifying');
  onStep('done');
  return {
    result: {
      kind: 'failure',
      failure: 'needs_human_review',
      source: null,
      message: 'Photo reading is not connected in this build yet. I will not guess what the photo says.',
      recovery: ['Use a sample letter to see how PlainPaper works.', 'Or paste the letter text instead.'],
      origin: { mode: 'none' },
    },
  };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

  function releasePhoto(photo?: PhotoEvidence | null) {
    if (!photo) return;
    if (typeof photo.dispose === 'function') {
      try {
        photo.dispose();
      } catch {
        /* cleanup must never break the flow */
      }
    }
    if (typeof photo.imageUrl === 'string' && photo.imageUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(photo.imageUrl);
      } catch {
        /* ignore */
      }
    }
  }

  function releaseCurrentPhoto() {
    releasePhoto(currentPhotoRef.current);
    currentPhotoRef.current = null;
  }

  useEffect(() => {
    return () => {
      releaseCurrentPhoto();
    };
    // Cleanup runs on unmount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  async function run(input: IntakeInput) {
    const runId = ++runIdRef.current;
    const startedAt = performance.now();
    releaseCurrentPhoto();
    setView({ name: 'processing', input });
    setStep('reading');
    const onStep = (next: ExtractStep['id']) => {
      if (runIdRef.current === runId) setStep(next);
    };
    const result = await extract(input, { onStep });
    if (runIdRef.current !== runId) return; // late response: never repopulate
    const timingOrigin: TimingOrigin = input.kind === 'fixture' ? 'sample' : 'submission';
    setView({ name: 'result', runId, result, timingStart: startedAt, timingOrigin });
  }

  async function runPhoto(file: File) {
    const runId = ++runIdRef.current;
    const startedAt = performance.now();
    releaseCurrentPhoto();
    setView({ name: 'processing', input: { kind: 'text', text: '' } });
    setStep('reading');
    const onStep = (next: ExtractStep['id']) => {
      if (runIdRef.current === runId) setStep(next);
    };
    const { result, photo } = await readPhotoForJudge(file, onStep);
    if (runIdRef.current !== runId) {
      releasePhoto(photo);
      return;
    }
    currentPhotoRef.current = photo ?? null;
    setView({ name: 'result', runId, result, photo, timingStart: startedAt, timingOrigin: 'capture' });
  }

  async function runMockScenario(scenario: string, opts: MockRunOptions = {}) {
    if (!import.meta.env.DEV) return;
    const runId = ++runIdRef.current;
    const startedAt = performance.now();
    releaseCurrentPhoto();
    setView({ name: 'processing', input: { kind: 'fixture', fixtureId: `mock:${scenario}` } });
    setStep('reading');
    const mod = await import('./dev/judgeMocks');
    const mock = mod.getJudgeMock(scenario);
    const delay = opts.delayMs ?? mock.delayMs ?? 0;
    if (delay > 0) await wait(delay);
    if (runIdRef.current !== runId) {
      releasePhoto(mock.photo);
      return;
    }
    currentPhotoRef.current = mock.photo ?? null;
    const contactDelay = opts.contactDelayMs ?? mock.contactDelayMs ?? 0;
    const base: View = {
      name: 'result',
      runId,
      result: mock.result,
      photo: mock.photo,
      checkedSpans: mock.checkedSpans,
      timingStart: startedAt,
      timingOrigin: mock.timingOrigin ?? 'capture',
    };
    if (contactDelay > 0 && mock.contact) {
      setView({ ...base, contact: undefined, contactPending: true });
      setTimeout(() => {
        if (runIdRef.current !== runId) return;
        setView((prev) =>
          prev.name === 'result' && prev.runId === runId
            ? { ...prev, contact: mock.contact, contactPending: false }
            : prev,
        );
      }, contactDelay);
    } else {
      setView({ ...base, contact: mock.contact, contactPending: false });
    }
    setStep('done');
  }

  // Dev-only test hook so the acceptance harness can drive mock scenarios
  // inside the SPA (including restart/stale-state flows).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as Window & {
      plainpaperJudgeMock?: (scenario: string, opts?: MockRunOptions) => void;
    };
    w.plainpaperJudgeMock = (scenario, opts) => {
      void runMockScenario(scenario, opts);
    };
    return () => {
      delete w.plainpaperJudgeMock;
    };
    // The hook only touches refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Deep link: ?sample=<fixture-id> opens a sample letter directly (demo links, UI checks).
  // In dev, ?judgeMock=<scenario> opens a synthetic photo-evidence mock.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current) return;
    deepLinked.current = true;
    const params = new URLSearchParams(window.location.search);
    const mock = params.get('judgeMock');
    if (import.meta.env.DEV && mock) {
      const delay = Number(params.get('mockDelay') ?? '');
      const contactDelay = Number(params.get('contactDelay') ?? '');
      void runMockScenario(mock, {
        delayMs: Number.isFinite(delay) && delay > 0 ? delay : undefined,
        contactDelayMs: Number.isFinite(contactDelay) && contactDelay > 0 ? contactDelay : undefined,
      });
      return;
    }
    const id = params.get('sample');
    if (!id || !FIXTURES.some((f) => f.id === id)) return;
    // &fast=1 skips the simulated latency; same validator path as the UI.
    if (params.get('fast') === '1') setView({ name: 'result', runId: 0, result: resolveExtraction({ kind: 'fixture', fixtureId: id }) });
    else void run({ kind: 'fixture', fixtureId: id });
    // Run once on load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const home = () => {
    runIdRef.current++;
    releaseCurrentPhoto();
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    setView({ name: 'intake' });
    setStep('reading');
  };

  // Agent 1 adds optional `onPhoto(file)` to Intake; the spread keeps this
  // branch compiling before that handoff and wires it automatically after.
  const intakeProps = {
    onText: (text: string) => void run({ kind: 'text', text }),
    onFixture: (fixtureId: string) => void run({ kind: 'fixture', fixtureId }),
    onPhoto: (file: File) => void runPhoto(file),
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <AppHeader prefs={prefs} onHome={home} />

      <main id="main">
        {view.name === 'intake' ? <Intake {...intakeProps} /> : null}

        {view.name === 'processing' ? <Processing step={step} /> : null}

        {view.name === 'result' ? (
          <ResultView
            key={view.runId}
            result={view.result}
            photo={view.photo}
            checkedSpans={view.checkedSpans}
            contact={view.contact}
            contactPending={view.contactPending}
            timingStart={view.timingStart}
            timingOrigin={view.timingOrigin}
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
