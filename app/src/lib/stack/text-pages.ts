import type { StackReadPage } from './types.ts';

/** About one printed page of text: summaries and checks read pasted text in parts this size. */
export const TEXT_PAGE_CHARS = 3_000;

/**
 * Split pasted text into page-sized parts at paragraph breaks, so a long
 * contract pasted in one go is read and summarised part by part like a PDF.
 * A paragraph longer than a part is cut at line breaks, then hard-wrapped.
 */
export function splitTextIntoPages(raw: string, size = TEXT_PAGE_CHARS): StackReadPage[] {
  const text = raw.replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  // Paragraphs that fit; longer ones become their lines; over-long lines are hard-cut.
  const pieces: string[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    if (paragraph.length <= size) {
      pieces.push(paragraph);
      continue;
    }
    for (const line of paragraph.split('\n')) {
      for (let i = 0; i < line.length; i += size) pieces.push(line.slice(i, i + size));
    }
  }

  const parts: string[] = [];
  let current = '';
  for (const piece of pieces) {
    if (current && current.length + piece.length + 2 > size) {
      parts.push(current);
      current = '';
    }
    current = current ? `${current}\n\n${piece}` : piece;
  }
  if (current) parts.push(current);

  return parts.map((part, i) => ({
    index: i + 1,
    source: 'text',
    label: parts.length === 1 ? 'Text' : `Part ${i + 1}`,
    text: part,
    width: 0,
    height: 0,
    lines: [],
    ocrMs: 0,
  }));
}
