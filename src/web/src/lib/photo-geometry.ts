/**
 * Shared photo geometry contract.
 *
 * Offsets are UTF-16 code units, half-open, into the exact source text used
 * for validation. Rectangles are normalized [0, 1] with a top-left origin.
 * The browser string APIs (`length`, `slice`) use the same UTF-16 units.
 */
export interface PhotoRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PhotoLine {
  start: number;
  end: number;
  rect: PhotoRect;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function validRect(rect: unknown): PhotoRect | null {
  if (!rect || typeof rect !== 'object') return null;
  const r = rect as Record<string, unknown>;
  if (typeof r.x !== 'number' || typeof r.y !== 'number' || typeof r.width !== 'number' || typeof r.height !== 'number') {
    return null;
  }
  if (![r.x, r.y, r.width, r.height].every(Number.isFinite)) return null;
  if (r.width <= 0 || r.height <= 0) return null;
  if (r.x < 0 || r.y < 0 || r.x + r.width > 1.000001 || r.y + r.height > 1.000001) return null;
  const x = clamp01(r.x);
  const y = clamp01(r.y);
  const width = Math.min(clamp01(r.width), 1 - x);
  const height = Math.min(clamp01(r.height), 1 - y);
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

/**
 * Keep only ordered, in-range, non-overlapping lines. Invalid geometry is
 * dropped rather than shifted or guessed, so a box is never placed wrongly.
 */
export function sanitizePhotoLines(text: string, lines: unknown): PhotoLine[] {
  if (!Array.isArray(lines)) return [];
  const out: PhotoLine[] = [];
  let previousEnd = 0;
  for (const candidate of lines) {
    if (!candidate || typeof candidate !== 'object') continue;
    const line = candidate as Record<string, unknown>;
    if (typeof line.start !== 'number' || typeof line.end !== 'number') continue;
    if (!Number.isInteger(line.start) || !Number.isInteger(line.end)) continue;
    if (line.start < 0 || line.end <= line.start || line.end > text.length) continue;
    if (line.start < previousEnd) continue;
    const rect = validRect(line.rect);
    if (!rect) continue;
    out.push({ start: line.start, end: line.end, rect });
    previousEnd = line.end;
  }
  return out;
}

export function validPhotoDimensions(width: unknown, height: unknown): { width: number; height: number } | null {
  if (typeof width !== 'number' || typeof height !== 'number') return null;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return null;
  return { width, height };
}
