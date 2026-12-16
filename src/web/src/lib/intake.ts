/**
 * Intake result contract shared by the local CLI and the web app.
 *
 * Intake either returns text with provenance or a typed failure. There is no
 * third state: garbled OCR never becomes a document, and an unreadable file
 * never becomes an empty string that the extractor might hallucinate over.
 */

export type IntakeFailureCode =
  | 'empty_text'
  | 'ocr_empty'
  | 'garbled_text'
  | 'unreadable_file'
  | 'unsupported_type'
  | 'tool_unavailable';

export interface IntakeSuccess {
  ok: true;
  kind: 'text' | 'pdf' | 'image';
  text: string;
  /** Provenance and quality metadata. Never document content beyond `text`. */
  meta: {
    characters: number;
    pages?: number;
    lines?: number;
    average_confidence?: number;
    source: string;
  };
}

export interface IntakeError {
  ok: false;
  failure: IntakeFailureCode;
  message: string;
  recovery: string[];
}

export type IntakeResult = IntakeSuccess | IntakeError;

const GARBLED_RECOVERY = [
  'Take a new photo with the page flat, in good light, and the camera steady.',
  'If the scan is all you have, ask a person to read the important lines with you.',
];

/** Heuristic quality gate for OCR text. Conservative on purpose. */
export function checkTextQuality(
  text: string,
  opts: { averageConfidence?: number; kind: 'text' | 'pdf' | 'image'; source: string },
): IntakeResult {
  const trimmed = text.trim();
  if (trimmed === '') {
    return {
      ok: false,
      failure: opts.kind === 'image' ? 'ocr_empty' : 'empty_text',
      message:
        opts.kind === 'image'
          ? 'No text was detected in this photo. It may be blank, too dark, or out of focus.'
          : 'This document contained no readable text.',
      recovery:
        opts.kind === 'image'
          ? ['Take a new photo that fills the frame with the page.', ...GARBLED_RECOVERY]
          : ['Paste the text of the document instead.', 'Or upload a PDF that contains selectable text.'],
    };
  }

  const replacementCount = (trimmed.match(/�/g) ?? []).length;
  const visible = trimmed.replace(/\s/g, '');
  const meaningful = (trimmed.match(/[\p{L}\p{N}]/gu) ?? []).length;
  const density = visible.length === 0 ? 0 : meaningful / visible.length;

  if (replacementCount / trimmed.length > 0.02 || density < 0.5) {
    return {
      ok: false,
      failure: 'garbled_text',
      message:
        'The text from this document is too distorted to read reliably. I will not guess the deadline or the amount from it.',
      recovery: GARBLED_RECOVERY,
    };
  }

  if (opts.kind === 'image' && opts.averageConfidence !== undefined && opts.averageConfidence < 0.5) {
    return {
      ok: false,
      failure: 'garbled_text',
      message:
        'The photo is too blurry to read with confidence. The deadline and amounts in it cannot be trusted.',
      recovery: GARBLED_RECOVERY,
    };
  }

  return {
    ok: true,
    kind: opts.kind,
    text,
    meta: {
      characters: text.length,
      average_confidence: opts.averageConfidence,
      source: opts.source,
    },
  };
}

/** Pasted text: no file, no OCR, no network. */
export function intakePastedText(text: string): IntakeResult {
  return checkTextQuality(text, { kind: 'text', source: 'pasted text' });
}
