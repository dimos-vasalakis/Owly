import { useEffect, useMemo, useRef, useState } from 'react';
import type { SourceDocument as SourceDoc, VerifiedSpan } from '../lib/types';
import { FileTextIcon } from './icons';

export interface EvidenceItem {
  id: string;
  /** What fact this excerpt backs, e.g. "the deadline". */
  label: string;
  span: VerifiedSpan | null;
}

/**
 * Normalized rectangle in the corrected still image, top-left origin.
 * Values are fractions of the image width/height in [0, 1].
 */
export interface PhotoRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One OCR line in the exact `result.source.text` used for validation. */
export interface PhotoLine {
  /** UTF-16 offsets, half-open, into the exact source text. */
  start: number;
  end: number;
  /** Normalized rectangle on the orientation-corrected still image. */
  rect: PhotoRect;
}

/**
 * Structural boundary with Agent 1's `readPhoto` handoff:
 * a rendering-safe, orientation-corrected still image, its pixel dimensions,
 * and ordered OCR lines whose offsets are UTF-16, half-open, into the exact
 * `result.source.text` used for validation. Geometry stays out of model
 * prompts and exports.
 */
export interface PhotoEvidence {
  /** Object URL (or data URL) of the corrected still image. */
  imageUrl: string;
  /** Pixel dimensions of the corrected still image. */
  width: number;
  height: number;
  alt?: string;
  lines: PhotoLine[];
  /** Optional cleanup hook called by App when the result is cleared. */
  dispose?: () => void;
}

const RECT_EPS = 1e-4;

function finite(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

function rectInBounds(r: PhotoRect): boolean {
  return (
    finite(r.x) &&
    finite(r.y) &&
    finite(r.width) &&
    finite(r.height) &&
    r.width > 0 &&
    r.height > 0 &&
    r.x >= 0 &&
    r.y >= 0 &&
    r.x + r.width <= 1 + RECT_EPS &&
    r.y + r.height <= 1 + RECT_EPS
  );
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function clampRect(r: PhotoRect): PhotoRect {
  const x = clamp01(r.x);
  const y = clamp01(r.y);
  return {
    x,
    y,
    width: Math.max(0, Math.min(clamp01(r.width), 1 - x)),
    height: Math.max(0, Math.min(clamp01(r.height), 1 - y)),
  };
}

export type PhotoGeometryCheck = { ok: true } | { ok: false; reason: string };

/**
 * Validate the OCR line table against the exact source text. Lines must be
 * ordered, non-overlapping, inside the text, and have finite normalized
 * rectangles inside the image. Any failure means no box is drawn.
 */
export function validatePhotoGeometry(photo: PhotoEvidence, sourceText: string): PhotoGeometryCheck {
  if (!photo || typeof photo.imageUrl !== 'string' || photo.imageUrl.trim() === '') {
    return { ok: false, reason: 'No still image is available.' };
  }
  if (!finite(photo.width) || !finite(photo.height) || photo.width <= 0 || photo.height <= 0) {
    return { ok: false, reason: 'The still image has invalid dimensions.' };
  }
  if (!Array.isArray(photo.lines)) {
    return { ok: false, reason: 'No OCR lines are available.' };
  }
  let previousEnd = -1;
  for (const line of photo.lines) {
    if (
      !line ||
      !finite(line.start) ||
      !finite(line.end) ||
      !Number.isInteger(line.start) ||
      !Number.isInteger(line.end)
    ) {
      return { ok: false, reason: 'An OCR line has invalid offsets.' };
    }
    if (line.start < 0 || line.end > sourceText.length || line.start >= line.end) {
      return { ok: false, reason: 'An OCR line falls outside the source text.' };
    }
    if (line.start < previousEnd) {
      return { ok: false, reason: 'OCR lines overlap or are out of order.' };
    }
    previousEnd = line.end;
    if (!line.rect || !rectInBounds(line.rect)) {
      return { ok: false, reason: 'An OCR line has an invalid rectangle.' };
    }
  }
  return { ok: true };
}

export function unionPhotoRects(rects: PhotoRect[]): PhotoRect {
  if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.width));
  const y1 = Math.max(...rects.map((r) => r.y + r.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export interface MappedPhotoLine {
  index: number;
  start: number;
  end: number;
  rect: PhotoRect;
}

export type PhotoSpanMapping =
  | { kind: 'ok'; lines: MappedPhotoLine[]; bounds: PhotoRect; focus: PhotoRect }
  | { kind: 'missing' | 'invalid' | 'ambiguous'; reason: string };

/**
 * Map a checked, uniquely-resolved source span to every overlapping OCR line.
 * Missing, invalid, or ambiguous geometry returns a non-ok kind so the viewer
 * never draws a misleading box.
 */
export function mapSpanToPhotoLines(
  span: VerifiedSpan | null,
  photo: PhotoEvidence,
  sourceText: string,
): PhotoSpanMapping {
  if (!span) return { kind: 'missing', reason: 'No checked line is available for this fact.' };
  if (
    !finite(span.start) ||
    !finite(span.end) ||
    !Number.isInteger(span.start) ||
    !Number.isInteger(span.end)
  ) {
    return { kind: 'invalid', reason: 'The checked span has invalid offsets.' };
  }
  if (span.start < 0 || span.end > sourceText.length || span.start >= span.end) {
    return { kind: 'invalid', reason: 'The checked span falls outside the source text.' };
  }
  if (typeof span.excerpt === 'string' && sourceText.slice(span.start, span.end) !== span.excerpt) {
    return { kind: 'invalid', reason: 'The checked span does not match the source text.' };
  }

  const geometry = validatePhotoGeometry(photo, sourceText);
  if (!geometry.ok) return { kind: 'invalid', reason: geometry.reason };

  const overlapping = photo.lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => line.start < span.end && line.end > span.start);
  if (overlapping.length === 0) {
    return { kind: 'missing', reason: 'No OCR line overlaps this fact.' };
  }

  // Every non-whitespace character in the checked span must be covered by an
  // OCR line; a gap means we cannot point at all of the printed text.
  const covered = new Uint8Array(span.end - span.start);
  for (const { line } of overlapping) {
    const from = Math.max(line.start, span.start);
    const to = Math.min(line.end, span.end);
    for (let i = from; i < to; i++) covered[i - span.start] = 1;
  }
  for (let i = span.start; i < span.end; i++) {
    if (!covered[i - span.start] && !/\s/.test(sourceText[i])) {
      return { kind: 'ambiguous', reason: 'Part of this fact is not covered by an OCR line.' };
    }
  }

  const lines: MappedPhotoLine[] = overlapping.map(({ line, index }) => ({
    index,
    start: line.start,
    end: line.end,
    rect: clampRect(line.rect),
  }));

  const seen = new Set<string>();
  for (const line of lines) {
    const key = `${line.rect.x.toFixed(4)},${line.rect.y.toFixed(4)},${line.rect.width.toFixed(4)},${line.rect.height.toFixed(4)}`;
    if (seen.has(key)) {
      return { kind: 'ambiguous', reason: 'Two OCR lines claim the same area of the page.' };
    }
    seen.add(key);
  }

  // The checked excerpt may cover only part of a long OCR line. Estimate that
  // sub-rectangle by character position so pan/zoom centers the ink that was
  // actually checked, while the boxes still frame every overlapping line.
  const focusRects: PhotoRect[] = overlapping.map(({ line }) => {
    const lineLength = line.end - line.start;
    const from = Math.max(line.start, span.start);
    const to = Math.min(line.end, span.end);
    const startFraction = (from - line.start) / lineLength;
    const endFraction = (to - line.start) / lineLength;
    const rect = clampRect(line.rect);
    return {
      x: rect.x + rect.width * startFraction,
      y: rect.y,
      width: rect.width * Math.max(0, endFraction - startFraction),
      height: rect.height,
    };
  });

  return {
    kind: 'ok',
    lines,
    bounds: unionPhotoRects(lines.map((l) => l.rect)),
    focus: unionPhotoRects(focusRects),
  };
}

export interface PhotoTransform {
  scale: number;
  tx: number;
  ty: number;
}

/**
 * Pan/zoom the still so the union of the target lines is centered and readable.
 * The image always covers the frame (no blank gutters).
 */
export function computePhotoTransform(bounds: PhotoRect | null): PhotoTransform {
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) return { scale: 1, tx: 0, ty: 0 };
  // Zoom in as far as the checked span allows while keeping it inside the frame.
  const scale = Math.min(2.5, Math.max(1, Math.min(0.9 / bounds.width, 0.5 / bounds.height)));
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const clampAxis = (v: number) => Math.min(0, Math.max(1 - scale, v));
  return {
    scale,
    tx: clampAxis(0.5 - scale * cx),
    ty: clampAxis(0.5 - scale * cy),
  };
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

const LANG = { en: 'English', el: 'Greek', other: 'Unknown language' } as const;

function PhotoBox({ rect, active }: { rect: PhotoRect; active: boolean }) {
  return (
    <div
      className="photo-box"
      data-box={active ? 'active' : 'subtle'}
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
  const imageRenderable =
    photo !== undefined &&
    typeof photo.imageUrl === 'string' &&
    photo.imageUrl.trim() !== '' &&
    finite(photo.width) &&
    photo.width > 0 &&
    finite(photo.height) &&
    photo.height > 0;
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

  const photoGeometry = useMemo(() => {
    if (!photo || !imageRenderable) return null;
    return validatePhotoGeometry(photo, source.text);
  }, [photo, imageRenderable, source.text]);

  const subtleBoxes = useMemo(() => {
    if (!photo || !imageRenderable || !photoGeometry?.ok) return [];
    const out: { key: string; rect: PhotoRect }[] = [];
    for (const item of evidence) {
      if (!item.span || item.id === activeId) continue;
      const mapping = mapSpanToPhotoLines(item.span, photo, source.text);
      if (mapping.kind === 'ok') {
        for (const line of mapping.lines) out.push({ key: `${item.id}-${line.index}`, rect: line.rect });
      }
    }
    return out;
  }, [photo, imageRenderable, photoGeometry, evidence, activeId, source.text]);

  const activeMapping = useMemo(() => {
    if (!photo || !imageRenderable || !activeItem?.span) return null;
    return mapSpanToPhotoLines(activeItem.span, photo, source.text);
  }, [photo, imageRenderable, activeItem, source.text]);

  const activeBoxes = activeMapping?.kind === 'ok' ? activeMapping.lines : [];
  const activeBounds = activeMapping?.kind === 'ok' ? activeMapping.focus : null;
  const transform = computePhotoTransform(activeBounds);
  const hasTransform = transform.scale !== 1 || transform.tx !== 0 || transform.ty !== 0;
  const fallbackExcerpt =
    effectiveMode === 'photo' && activeItem?.span && activeMapping && activeMapping.kind !== 'ok'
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
    if (effectiveMode !== 'photo' || !activeItem) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    // On stacked (mobile) layouts, bring the photo itself into view without
    // moving keyboard focus away from the activating control.
    if (window.matchMedia?.('(max-width: 63.99rem)').matches) {
      frameRef.current?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [activeId, effectiveMode, activeItem]);

  let activeAssigned = false;

  return (
    <section
      className="panel viewer"
      aria-labelledby="source-title"
      data-view-mode={effectiveMode}
      data-photo-geometry={photoGeometry ? (photoGeometry.ok ? 'valid' : 'invalid') : 'none'}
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
              />
              <div className="photo-overlay" aria-hidden="true">
                {subtleBoxes.map((box) => (
                  <PhotoBox key={box.key} rect={box.rect} active={false} />
                ))}
                {activeBoxes.map((line) => (
                  <PhotoBox key={`active-${line.index}`} rect={line.rect} active />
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
            ) : highlightCount > 0 ? (
              <>
                <span className="legend-swatch" aria-hidden="true" />
                Underlined lines back {highlightCount} {highlightCount === 1 ? 'fact' : 'facts'} on the card
              </>
            ) : (
              <span>Photo of the page. Checked facts are highlighted where the ink is.</span>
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
