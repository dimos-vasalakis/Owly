import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { PhotoEvidence } from '../lib/photo';
import type { VerifiedSpan } from '../lib/types';
import type { AskCopy } from '../lib/stack/copy';
import { askCandidates, createFetchAsk, locateQuote, selectAskPages } from '../lib/stack/ask';
import type { AskFn } from '../lib/stack/ask';
import { renderPdfPageAsJpeg } from '../lib/stack/pdf-reader';
import { STACK_ASK_MAX_QUESTION, STACK_ASK_MIN_QUESTION } from '../lib/stack/types';
import type { StackAskSentence, StackInput, StackProgressSnapshot } from '../lib/stack/types';
import { SourceDocument } from './SourceDocument';

interface LocatedSentence extends StackAskSentence {
  span: VerifiedSpan;
}

interface AskAnswer {
  sentences: LocatedSentence[];
  dropped: number;
  leftOut: number;
  latencyMs: number;
  model: string | null;
}

type AskStatus =
  | { kind: 'idle' }
  | { kind: 'asking' }
  | { kind: 'answered'; answer: AskAnswer }
  | { kind: 'error'; code: 'rate_limited' | 'live_disabled' | 'failed' };

type PagePicture = { page: number; state: 'loading' } | { page: number; state: 'ready'; photo: PhotoEvidence | null };

export interface AskPapersState {
  status: AskStatus;
  /** The last question asked, so the box still shows it after a round trip. */
  question: string;
  active: number;
  picture: PagePicture | null;
  ask: (question: string) => void;
  select: (index: number) => void;
}

/**
 * Ask state for one pile. Lives in the app shell, above the overview and a
 * document's checked page, so an answer survives opening a document and
 * coming back. A new question cancels the one in flight; a new pile (or no
 * pile) clears everything and frees the page pictures.
 */
export function useAskPapers(snapshot: StackProgressSnapshot | null, input: StackInput | null, askFn?: AskFn): AskPapersState {
  const [status, setStatus] = useState<AskStatus>({ kind: 'idle' });
  const [lastQuestion, setLastQuestion] = useState('');
  const [active, setActive] = useState(0);
  const [picture, setPicture] = useState<PagePicture | null>(null);
  const request = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const pictures = useRef(new Map<number, PhotoEvidence | null>());
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const fetchAsk = useRef<AskFn>(askFn ?? createFetchAsk());

  const releasePictures = useCallback(() => {
    for (const photo of pictures.current.values()) if (photo) URL.revokeObjectURL(photo.imageUrl);
    pictures.current.clear();
  }, []);

  // A new pile starts clean.
  useEffect(() => {
    return () => {
      request.current?.abort();
      seq.current++;
      releasePictures();
      setStatus({ kind: 'idle' });
      setLastQuestion('');
      setPicture(null);
      setActive(0);
    };
  }, [input, releasePictures]);

  const ask = useCallback(async (raw: string) => {
    const question = raw.replace(/\s+/g, ' ').trim();
    const snap = snapshotRef.current;
    if (!snap || question.length < STACK_ASK_MIN_QUESTION || question.length > STACK_ASK_MAX_QUESTION) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const mine = ++seq.current;
    setLastQuestion(question);
    releasePictures();
    setPicture(null);
    setActive(0);
    setStatus({ kind: 'asking' });

    const { candidates, leftOut } = askCandidates(snap);
    const started = performance.now();
    if (candidates.length === 0) {
      setStatus({ kind: 'answered', answer: { sentences: [], dropped: 0, leftOut, latencyMs: 0, model: null } });
      return;
    }
    const outcome = await fetchAsk.current({ question, pages: selectAskPages(question, candidates) }, controller.signal);
    if (mine !== seq.current) return;
    request.current = null;
    if (!outcome.ok) {
      if (outcome.code !== 'cancelled') setStatus({ kind: 'error', code: outcome.code });
      return;
    }
    // Locate each quote again in this browser's own copy of the page: that span
    // is what gets highlighted. A quote that cannot be placed is not shown.
    const sentences: LocatedSentence[] = [];
    let dropped = outcome.response.dropped;
    for (const s of outcome.response.sentences) {
      const page = snap.pages.find((p) => p.index === s.page);
      const span = page ? locateQuote(page.text, s.quote) : null;
      if (span) sentences.push({ ...s, span });
      else dropped++;
    }
    setStatus({
      kind: 'answered',
      answer: {
        sentences,
        dropped,
        leftOut: leftOut + outcome.response.skipped_pages,
        latencyMs: Math.round(performance.now() - started),
        model: outcome.response.meta.routed_model,
      },
    });
  }, [releasePictures]);

  // Show the active sentence's page: its own picture, a PDF page drawn on
  // demand, or (pasted text) the text itself.
  const activePage = status.kind === 'answered' ? status.answer.sentences[active]?.page ?? null : null;
  useEffect(() => {
    if (activePage === null) return;
    const cached = pictures.current.get(activePage);
    if (cached !== undefined) {
      setPicture({ page: activePage, state: 'ready', photo: cached });
      return;
    }
    const snap = snapshotRef.current;
    const page = snap?.pages.find((p) => p.index === activePage);
    if (!snap || !page) return;
    const mine = seq.current;
    const finish = (photo: PhotoEvidence | null) => {
      if (mine !== seq.current) {
        if (photo) URL.revokeObjectURL(photo.imageUrl);
        return;
      }
      pictures.current.set(activePage, photo);
      setPicture((current) => (current?.page === activePage ? { page: activePage, state: 'ready', photo } : current));
    };
    setPicture({ page: activePage, state: 'loading' });
    const alt = `${snap.sourceName}, page ${activePage}`;
    if (page.imageBlob && page.width > 0 && page.height > 0) {
      finish({ imageUrl: URL.createObjectURL(page.imageBlob), width: page.width, height: page.height, lines: page.lines, alt });
    } else if (input?.kind === 'pdf' && page.lines.length > 0) {
      void renderPdfPageAsJpeg(input.file, activePage)
        .then((r) => finish(r ? { imageUrl: URL.createObjectURL(r.blob), width: r.width, height: r.height, lines: page.lines, alt } : null))
        .catch(() => finish(null));
    } else {
      finish(null);
    }
  }, [activePage, input]);

  return { status, question: lastQuestion, active, picture, ask: (q) => void ask(q), select: setActive };
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function AskPapers({
  state,
  copy,
  snapshot,
  suggestions,
}: {
  state: AskPapersState;
  copy: AskCopy;
  snapshot: StackProgressSnapshot;
  suggestions: string[];
}) {
  const [question, setQuestion] = useState(state.question);
  const { status, active, picture } = state;
  const asking = status.kind === 'asking';
  const canAsk = !asking && question.trim().length >= STACK_ASK_MIN_QUESTION;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canAsk) state.ask(question);
  }

  const answer = status.kind === 'answered' ? status.answer : null;
  const current = answer?.sentences[active] ?? null;
  const page = current ? snapshot.pages.find((p) => p.index === current.page) ?? null : null;

  return (
    <section className="ask" aria-labelledby="ask-title" data-testid="ask-papers">
      <h2 id="ask-title" className="stack-section-title">{copy.title}</h2>
      <p className="ask-intro">{copy.intro}</p>
      <form className="ask-form" onSubmit={submit}>
        <label htmlFor="ask-input" className="sr-only">{copy.inputLabel}</label>
        <input
          id="ask-input"
          className="ask-input"
          type="text"
          value={question}
          maxLength={STACK_ASK_MAX_QUESTION}
          placeholder={copy.placeholder}
          autoComplete="off"
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" className="btn btn--sm" disabled={!canAsk} aria-busy={asking}>
          {copy.submit}
        </button>
      </form>
      {suggestions.length > 0 ? (
        <div className="ask-suggestions">
          <span className="ask-suggestions-label">{copy.suggestionsLabel}</span>
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              className="ask-suggestion"
              disabled={asking}
              onClick={() => {
                setQuestion(s);
                state.ask(s);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      <div className="ask-result" aria-live="polite" data-testid="ask-result">
        {asking ? <p className="ask-status">{copy.asking}</p> : null}
        {status.kind === 'error' ? (
          <p className="ask-status ask-status--error">
            {status.code === 'live_disabled' ? copy.liveDisabled : status.code === 'rate_limited' ? copy.rateLimited : copy.failed}
          </p>
        ) : null}
        {answer && answer.sentences.length === 0 ? <p className="ask-status">{copy.notFound}</p> : null}
        {answer && answer.sentences.length > 0 ? (
          <ol className="ask-sentences">
            {answer.sentences.map((s, i) => (
              <li key={`${s.page}-${i}`} className="ask-sentence" data-active={i === active ? 'true' : undefined}>
                <span className="ask-sentence-text">{s.text}</span>
                <button
                  type="button"
                  className="ask-chip"
                  aria-pressed={i === active}
                  aria-label={copy.showPage(s.page)}
                  onClick={() => state.select(i)}
                >
                  {copy.pageChip(s.page)}
                </button>
              </li>
            ))}
          </ol>
        ) : null}
        {answer ? (
          <p className="ask-meta">
            {answer.sentences.length > 0 ? <span>{copy.checkedNote}</span> : null}
            {answer.latencyMs > 0 ? (
              <span>
                {copy.answeredIn(seconds(answer.latencyMs))}
                {answer.model ? <> · <span className="mono">{answer.model}</span></> : null}
              </span>
            ) : null}
            {answer.dropped > 0 ? <span>{copy.dropped(answer.dropped)}</span> : null}
            {answer.leftOut > 0 ? <span>{copy.leftOut(answer.leftOut)}</span> : null}
          </p>
        ) : null}
      </div>

      {current && page ? (
        <div className="ask-source" data-testid="ask-source">
          {picture?.page === current.page && picture.state === 'ready' ? (
            <SourceDocument
              key={`${current.page}-${picture.photo ? 'photo' : 'text'}`}
              title={copy.sourceTitle(current.page)}
              source={{ text: page.text, label: copy.pageChip(current.page), language: 'other' }}
              evidence={[{ id: `ask-${active}`, label: current.text, span: current.span }]}
              activeId={`ask-${active}`}
              photo={picture.photo ?? undefined}
            />
          ) : (
            <p className="ask-status">{copy.loadingPage}</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
