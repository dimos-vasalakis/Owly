import { useEffect, useMemo, useRef, useState } from 'react';
import type { SourceDocument as SourceDoc, VerifiedSpan } from '../lib/types';
import type { PhotoEvidence, PhotoRect } from '../lib/photo';
import { mapSpanToPhotoLines, computePhotoTransform, validPhotoDimensions } from '../lib/photo-geometry';
import { FileTextIcon } from './icons';

export interface EvidenceItem {
  id: string;
  /** What fact this excerpt backs, e.g. "the deadline". */
  label: string;
  span: VerifiedSpan | null;
}

interface Interval {
  start: number;
  end: number;
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const i of sorted) {
    const last = merged[merged.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else merged.push({ ...i });
  }
  return merged;
}

interface Segment {
  start: number;
  end: number;
  active: boolean;
  subtle: boolean;
  flagged: boolean;
}

function buildSegments(textLen: number, subtle: Interval[], active: Interval | null, flagged: Interval[] = []): Segment[] {
  const points = new Set<number>([0, textLen]);
  for (const i of [...subtle, ...flagged]) {
    points.add(i.start);
    points.add(i.end);
  }
  if (active) {
    points.add(active.start);
    points.add(active.end);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const segments: Segment[] = [];
  for (let k = 0; k < sorted.length - 1; k++) {
    const start = sorted[k];
    const end = sorted[k + 1];
    if (end <= start) continue;
    segments.push({
      start,
      end,
      subtle: subtle.some((i) => i.start <= start && end <= i.end),
      active: active !== null && active.start <= start && end <= active.end,
      flagged: flagged.some((i) => i.start <= start && end <= i.end),
    });
  }
  return segments;
}

const LANG = { en: 'English', es: 'Spanish', el: 'Greek', other: 'Unknown language' } as const;

function PhotoBox({ rect }: { rect: PhotoRect }) {
  return (
    <div
      className="photo-box"
      data-box="active"
      style={{
        left: `${rect.x * 100}%`,
        top: `${rect.y * 100}%`,
        width: `${rect.width * 100}%`,
        height: `${rect.height * 100}%`,
      }}
    />
  );
}

/**
 * The original letter: a corrected still photo with boxes on the OCR lines
 * behind each checked fact, and the plain text viewer alongside it. Verified
 * evidence is softly marked; the selected fact is strongly marked. Marks are
 * not interactive — selection happens from the card, and a live region there
 * announces the excerpt. Focus never leaves the activating control.
 */
export function SourceDocument({
  source,
  evidence,
  activeId,
  flaggedLines = [],
  compact = false,
  photo,
}: {
  source: SourceDoc;
  evidence: EvidenceItem[];
  activeId: string | null;
  /** Exact source lines the validator flagged as instructions to the system. */
  flaggedLines?: string[];
  compact?: boolean;
  /** Optional corrected still + OCR geometry from Agent 1's photo handoff. */
  photo?: PhotoEvidence;
}) {
  const activeRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [imageState, setImageState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const imageRenderable = imageState !== 'failed' && !!photo?.imageUrl &&
    validPhotoDimensions(photo.width, photo.height) !== null;
  const [mode, setMode] = useState<'photo' | 'text'>(imageRenderable ? 'photo' : 'text');
  const effectiveMode: 'photo' | 'text' = imageRenderable ? mode : 'text';

  useEffect(() => {
    if (!imageRenderable && mode !== 'text') setMode('text');
  }, [imageRenderable, mode]);

  const subtle = useMemo(
    () =>
      mergeIntervals(
        evidence
          .filter((e) => e.span !== null && e.id !== activeId)
          .map((e) => ({ start: e.span!.start, end: e.span!.end })),
      ),
    [evidence, activeId],
  );

  const activeItem = useMemo(
    () => evidence.find((e) => e.id === activeId && e.span !== null) ?? null,
    [evidence, activeId],
  );
  const active = activeItem?.span ?? null;

  const flagged = useMemo(
    () =>
      flaggedLines
        .map((line) => ({ start: source.text.indexOf(line), end: source.text.indexOf(line) + line.length }))
        .filter((i) => i.start !== -1 && i.end > i.start),
    [source.text, flaggedLines],
  );

  const segments = useMemo(
    () => buildSegments(source.text.length, subtle, active, flagged),
    [source.text, subtle, active, flagged],
  );

  const activeMapping = useMemo(() => {
    if (!photo || !imageRenderable || imageState !== 'ready' || !activeItem?.span) return null;
    return mapSpanToPhotoLines(activeItem.span, photo.lines, source.text);
  }, [photo, imageRenderable, imageState, activeItem, source.text]);

  const activeBoxes = activeMapping?.lines ?? [];
  const activeBounds = activeMapping?.bounds ?? null;
  const transform = computePhotoTransform(activeBounds);
  const hasTransform = transform.scale !== 1 || transform.tx !== 0 || transform.ty !== 0;
  const fallbackExcerpt =
    effectiveMode === 'photo' && activeItem?.span && !activeMapping && imageState === 'ready'
      ? activeItem.span.excerpt
      : null;

  const highlightCount = evidence.filter((e) => e.span !== null).length;

  useEffect(() => {
    if (effectiveMode !== 'text') return;
    const mark = activeRef.current;
    const canvas = canvasRef.current;
    if (!mark || !canvas) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    // Scroll inside the viewer only, so the card the person is reading stays put.
    const top =
      mark.getBoundingClientRect().top - canvas.getBoundingClientRect().top + canvas.scrollTop - canvas.clientHeight / 3;
    canvas.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
    // On stacked (mobile) layouts, also bring the viewer itself into view.
    if (window.matchMedia?.('(max-width: 63.99rem)').matches) {
      canvas.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [activeId, effectiveMode]);

  useEffect(() => {
    if (effectiveMode !== 'photo' || !activeId) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    // On stacked (mobile) layouts, bring the photo itself into view without
    // moving keyboard focus away from the activating control.
    if (window.matchMedia?.('(max-width: 63.99rem)').matches) {
      frameRef.current?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [activeId, effectiveMode]);

  let activeAssigned = false;

  return (
    <section
      className="panel viewer"
      aria-labelledby="source-title"
      data-view-mode={effectiveMode}
    >
      <header className="panel-head viewer-head">
        <div className="viewer-head-text">
          <h2 id="source-title" className="panel-title">
            <FileTextIcon /> Original letter
          </h2>
          <div className="viewer-sub">{source.label}</div>
        </div>
        {imageRenderable ? (
          <div className="viewer-tabs" role="group" aria-label="Source view">
            <button
              type="button"
              className="viewer-tab"
              aria-pressed={effectiveMode === 'photo'}
              onClick={() => setMode('photo')}
            >
              Photo
            </button>
            <button
              type="button"
              className="viewer-tab"
              aria-pressed={effectiveMode === 'text'}
              onClick={() => setMode('text')}
            >
              Text
            </button>
          </div>
        ) : (
          <span className="badge">{LANG[source.language]}</span>
        )}
      </header>

      {effectiveMode === 'photo' && photo ? (
        <div className="photo-viewer">
          <div
            className="photo-frame"
            ref={frameRef}
            style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
          >
            {activeBoxes.length > 0 ? (
              <span className="photo-frame-label" aria-hidden="true">
                Found in letter
              </span>
            ) : null}
            <div
              className="photo-stage"
              data-zoomed={hasTransform ? 'true' : 'false'}
              style={{
                transform: `translate(${transform.tx * 100}%, ${transform.ty * 100}%) scale(${transform.scale})`,
              }}
            >
              <img
                className="photo-still"
                src={photo.imageUrl}
                alt={photo.alt ?? `${source.label} — photo of the page`}
                draggable={false}
                onLoad={({ currentTarget: img }) => setImageState(
                  img.naturalWidth === photo.width && img.naturalHeight === photo.height ? 'ready' : 'failed',
                )}
                onError={() => setImageState('failed')}
              />
              <div className="photo-overlay" aria-hidden="true">
                {activeBoxes.map((line) => (
                  <PhotoBox key={`active-${line.start}`} rect={line.rect} />
                ))}
              </div>
            </div>
          </div>

          {fallbackExcerpt !== null ? (
            <div className="viewer-fallback" role="note">
              <p className="viewer-fallback-title">Couldn’t place this line on the photo</p>
              <p className="viewer-fallback-body">The checked line is still shown from the letter text:</p>
              <p className="viewer-fallback-quote">
                <mark>{fallbackExcerpt}</mark>
              </p>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMode('text')}>
                Show the letter text
              </button>
            </div>
          ) : null}

          <footer className="viewer-legend photo-legend">
            {activeBoxes.length > 0 ? (
              <>
                <span className="legend-swatch" aria-hidden="true" />
                Highlighted on the photo: {activeBoxes.length} {activeBoxes.length === 1 ? 'line' : 'lines'} found in
                the letter
              </>
            ) : (
              <span>Choose a checked fact to highlight its line.</span>
            )}
          </footer>
        </div>
      ) : (
        <>
          {/* Scrollable region: focusable so keyboard users can scroll the letter (axe: scrollable-region-focusable). */}
          <div
            className="viewer-canvas"
            ref={canvasRef}
            style={compact ? { maxHeight: '28rem' } : undefined}
            tabIndex={0}
            role="region"
            aria-label={`Original letter text: ${source.label}`}
          >
            <div className="paper" lang={source.language === 'other' ? undefined : source.language}>
              {segments.map((seg, index) => {
                const text = source.text.slice(seg.start, seg.end);
                if (seg.active) {
                  const first = !activeAssigned;
                  activeAssigned = true;
                  return (
                    <mark
                      key={index}
                      data-active="true"
                      ref={
                        first
                          ? (el) => {
                              activeRef.current = el;
                            }
                          : undefined
                      }
                    >
                      {text}
                    </mark>
                  );
                }
                if (seg.flagged)
                  return (
                    <mark key={index} className="flag">
                      <span className="sr-only">Flagged as an instruction to the system: </span>
                      {text}
                    </mark>
                  );
                if (seg.subtle) return <mark key={index}>{text}</mark>;
                return <span key={index}>{text}</span>;
              })}
            </div>
          </div>
          {highlightCount > 0 ? (
            <footer className="viewer-legend">
              <span className="legend-swatch" aria-hidden="true" />
              Underlined lines back {highlightCount} {highlightCount === 1 ? 'fact' : 'facts'} on the card
            </footer>
          ) : null}
        </>
      )}
    </section>
  );
}
