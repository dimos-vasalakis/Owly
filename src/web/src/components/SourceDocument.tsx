import { useEffect, useMemo, useRef } from 'react';
import type { SourceDocument as SourceDoc, VerifiedSpan } from '../lib/types';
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

const LANG = { en: 'English', el: 'Greek', other: 'Unknown language' } as const;

/**
 * The original letter on a paper sheet. Verified evidence is softly
 * highlighted; the selected fact's line is strongly highlighted and scrolled
 * into view within the viewer. Marks are not interactive — selection happens
 * from the card, and a live region there announces the excerpt.
 */
export function SourceDocument({
  source,
  evidence,
  activeId,
  flaggedLines = [],
  compact = false,
}: {
  source: SourceDoc;
  evidence: EvidenceItem[];
  activeId: string | null;
  /** Exact source lines the validator flagged as instructions to the system. */
  flaggedLines?: string[];
  compact?: boolean;
}) {
  const activeRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const subtle = useMemo(
    () =>
      mergeIntervals(
        evidence
          .filter((e) => e.span !== null && e.id !== activeId)
          .map((e) => ({ start: e.span!.start, end: e.span!.end })),
      ),
    [evidence, activeId],
  );

  const active = useMemo(
    () => evidence.find((e) => e.id === activeId && e.span !== null)?.span ?? null,
    [evidence, activeId],
  );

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

  const highlightCount = evidence.filter((e) => e.span !== null).length;

  useEffect(() => {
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
  }, [activeId]);

  let activeAssigned = false;

  return (
    <section className="panel viewer" aria-labelledby="source-title">
      <header className="panel-head viewer-head">
        <div className="viewer-head-text">
          <h2 id="source-title" className="panel-title">
            <FileTextIcon /> Original letter
          </h2>
          <div className="viewer-sub">{source.label}</div>
        </div>
        <span className="badge">{LANG[source.language]}</span>
      </header>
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
    </section>
  );
}
