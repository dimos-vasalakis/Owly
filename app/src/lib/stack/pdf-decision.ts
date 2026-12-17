/**
 * Pure PDF text-vs-OCR decision and pdf.js text-item line grouping.
 *
 * Node-safe and browser-safe (zero DOM/Canvas/Node imports) so it can be
 * exhaustively unit-tested with `node --test`.
 */
import type { PhotoLine } from '../photo-geometry.ts';
import { STACK_TEXT_LAYER_MIN_MEANINGFUL } from './types.ts';

/** Minimal subset of a pdf.js `TextItem` needed for line reconstruction. */
export interface PdfTextItemLike {
  str: string;
  /** 6-element affine transform `[scaleX, skewY, skewX, scaleY, tx, ty]` in PDF user space (bottom-left origin). */
  transform: readonly number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Count Unicode letters and digits (ignoring punctuation, spaces, symbols). */
export function countMeaningfulChars(text: string): number {
  return (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
}

/**
 * Decide whether a PDF page's embedded text layer is usable as-is or whether
 * the page must be rendered to a canvas and OCR'd with Tesseract.
 *
 * Returns `true` only when:
 * - there are at least `minMeaningful` (default 40) meaningful letters/digits, AND
 * - replacement characters (`\uFFFD`) are <= 2% of total text length (rules out
 *   broken ToUnicode CMap fonts that decode as garbled tofu/replacement chars).
 */
export function shouldUsePdfTextLayer(
  text: string,
  minMeaningful: number = STACK_TEXT_LAYER_MIN_MEANINGFUL,
): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const meaningful = countMeaningfulChars(trimmed);
  if (meaningful < minMeaningful) return false;
  const replacementCount = (trimmed.match(/\uFFFD/g) ?? []).length;
  if (replacementCount / trimmed.length > 0.02) return false;
  return true;
}

interface PositionedChunk {
  str: string;
  hadLeadingSpace: boolean;
  hadTrailingSpace: boolean;
  x0: number;
  x1: number;
  /** Top-down Y coordinate in viewport units (0 = top of page). */
  top: number;
  bottom: number;
  height: number;
}

/**
 * Convert pdf.js `TextItem`s into reading-order lines with normalized `PhotoLine`
 * bounding boxes (`0..1`, top-left origin, matching the OCR geometry contract).
 */
export function pdfTextItemsToLines(
  items: readonly PdfTextItemLike[],
  viewportWidth: number,
  viewportHeight: number,
): { text: string; lines: PhotoLine[] } {
  if (viewportWidth <= 0 || viewportHeight <= 0 || items.length === 0) {
    return { text: '', lines: [] };
  }

  const chunks: PositionedChunk[] = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const hadLeadingSpace = /^\s/u.test(item.str);
    const hadTrailingSpace = /\s$/u.test(item.str);
    const cleaned = item.str.replace(/\s+/gu, ' ').trim();
    if (!cleaned) continue;
    const t = item.transform;
    if (!Array.isArray(t) || t.length < 6) continue;
    const tx = Number(t[4]);
    const ty = Number(t[5]);
    const rawHeight = Math.abs(item.height) || Math.hypot(Number(t[2]) || 0, Number(t[3]) || 0) || 10;
    const rawWidth = Math.max(0, Number(item.width) || 0);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;

    // PDF coordinates have origin at bottom-left; convert to top-left origin.
    const bottom = viewportHeight - ty;
    const top = bottom - rawHeight;
    chunks.push({
      str: cleaned,
      hadLeadingSpace,
      hadTrailingSpace,
      x0: tx,
      x1: tx + rawWidth,
      top,
      bottom,
      height: rawHeight,
    });
  }

  if (chunks.length === 0) return { text: '', lines: [] };

  // Sort top-to-bottom, then left-to-right.
  chunks.sort((a, b) => {
    const tol = Math.max(2, Math.min(a.height, b.height) * 0.45);
    if (Math.abs(a.bottom - b.bottom) <= tol) return a.x0 - b.x0;
    return a.bottom - b.bottom;
  });

  // Group chunks sharing the same baseline into lines.
  const grouped: PositionedChunk[][] = [];
  for (const chunk of chunks) {
    const current = grouped[grouped.length - 1];
    if (!current) {
      grouped.push([chunk]);
      continue;
    }
    const ref = current[0];
    const tol = Math.max(2.5, Math.min(ref.height, chunk.height) * 0.5);
    if (Math.abs(chunk.bottom - ref.bottom) <= tol) {
      current.push(chunk);
    } else {
      grouped.push([chunk]);
    }
  }

  const parts: string[] = [];
  const lines: PhotoLine[] = [];
  let cursor = 0;

  for (const row of grouped) {
    row.sort((a, b) => a.x0 - b.x0);
    let lineText = '';
    let minX = Infinity;
    let maxX = -Infinity;
    let minTop = Infinity;
    let maxBottom = -Infinity;

    for (let i = 0; i < row.length; i++) {
      const c = row[i];
      if (i > 0) {
        const prev = row[i - 1];
        const gap = c.x0 - prev.x1;
        // Insert a space only when items are visually separated or had explicit whitespace,
        // so kerned glyph runs ("842" + "719", "1," + "240.00") stay intact.
        if (gap > Math.max(1, c.height * 0.12) || prev.hadTrailingSpace || c.hadLeadingSpace) {
          lineText += ' ';
        }
      }
      lineText += c.str;
      minX = Math.min(minX, c.x0);
      maxX = Math.max(maxX, c.x1);
      minTop = Math.min(minTop, c.top);
      maxBottom = Math.max(maxBottom, c.bottom);
    }

    const normalized = lineText.replace(/\s+/gu, ' ').trim();
    if (!normalized) continue;
    if (parts.length > 0) cursor += 1; // '\n' separator
    const start = cursor;
    const end = cursor + normalized.length;
    parts.push(normalized);
    cursor = end;

    const x = clamp01(minX / viewportWidth);
    const y = clamp01(minTop / viewportHeight);
    const x2 = clamp01(Math.max(maxX, minX + 1) / viewportWidth);
    const y2 = clamp01(Math.max(maxBottom, minTop + 1) / viewportHeight);
    lines.push({
      start,
      end,
      rect: {
        x,
        y,
        width: clamp01(Math.max(0.005, x2 - x)),
        height: clamp01(Math.max(0.005, y2 - y)),
      },
    });
  }

  return { text: parts.join('\n'), lines };
}
