/**
 * Dev-only synthetic photo/contact mocks for the Agent 3 viewer lane.
 *
 * These stand in for Agent 1's `readPhoto` + Agent 2's unique-span resolver
 * and checked contact until those handoffs land. Every letter here is
 * synthetic; phone numbers use reserved 555 ranges. Nothing in this file is
 * bundled into production builds (imported only behind `import.meta.env.DEV`).
 */
import type { ActionCard, ExtractionResult, RunOrigin, SourceDocument, VerifiedSpan } from '../lib/types';
import { resolveExtraction } from '../lib/extract';
import { validateCard } from '../lib/verify';
import type { PhotoEvidence, PhotoLine, PhotoRect } from '../components/SourceDocument';
import type { ContactStatusView } from '../components/ActionCardView';
import type { TimingOrigin } from '../components/ResultView';

export interface JudgeMock {
  result: ExtractionResult;
  photo?: PhotoEvidence;
  checkedSpans?: Record<string, VerifiedSpan | null>;
  contact?: ContactStatusView;
  timingOrigin?: TimingOrigin;
  delayMs?: number;
  contactDelayMs?: number;
}

const MOCK_LIVE_ORIGIN: RunOrigin = {
  mode: 'live',
  routed_model: 'mock-routed-model',
  latency_ms: 842,
  cost_usd: 0.00021,
  trace_id: 'mock-trace',
};

const REFERENCE_SOURCE = 'Fictional reference directory — demo only, not official';
const REFERENCE_ISSUER = 'MERIDIAN BENEFIT INSURANCE CO. (fictional)';
const REFERENCE_NUMBER = { display: '(800) 555-0142', normalized: '+18005550142' };

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/**
 * Build a synthetic still + OCR line table from the exact source text. Line
 * offsets are half-open UTF-16 into that text; rectangles are normalized
 * [0,1] with a top-left origin.
 */
function makePhoto(sourceText: string): PhotoEvidence {
  const rawLines: { text: string; start: number; end: number }[] = [];
  let cursor = 0;
  for (const raw of sourceText.split('\n')) {
    const start = cursor;
    const end = cursor + raw.length;
    if (raw.trim() !== '') rawLines.push({ text: raw, start, end });
    cursor = end + 1;
  }
  const width = 1000;
  const lineHeight = 34;
  const top = 80;
  const height = Math.max(1200, top + rawLines.length * lineHeight + 80);
  // Shrink long lines so the drawn ink stays inside its normalized rect. This
  // keeps the mock SVG aligned with the OCR geometry used for box mapping.
  const fontSizes = rawLines.map((line) => Math.min(17, 860 / Math.max(1, line.text.length * 0.52)));
  const lines: PhotoLine[] = rawLines.map((line, i) => {
    const textWidth = line.text.length * 0.52 * fontSizes[i];
    const rect: PhotoRect = {
      x: 0.06,
      y: (top + i * lineHeight) / height,
      width: clamp(textWidth / width, 0.08, 0.88),
      height: 24 / height,
    };
    return { start: line.start, end: line.end, rect };
  });
  const textNodes = rawLines
    .map(
      (line, i) =>
        `<text x="60" y="${top + i * lineHeight + 17}" font-family="Georgia, serif" font-size="${fontSizes[i].toFixed(2)}" fill="#1a1a1a">${escapeXml(line.text)}</text>`,
    )
    .join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="${width}" height="${height}" fill="#fbf9f3"/>
<rect x="28" y="28" width="${width - 56}" height="${height - 56}" fill="#ffffff" stroke="#d9d5c9" stroke-width="2"/>
${textNodes}
</svg>`;
  const imageUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  return {
    imageUrl,
    width,
    height,
    alt: 'Synthetic letter page — mock photo',
    lines,
  };
}

/** Conservative mock unique-span resolver: exact and whitespace-normalized occurrences must both be unique. */
function uniqueSpan(text: string, needle: string | null): VerifiedSpan | null {
  if (!needle || needle.trim() === '') return null;
  const first = text.indexOf(needle);
  if (first === -1) return null;
  if (text.indexOf(needle, first + 1) !== -1) return null;
  const normText = text.replace(/\s+/g, ' ');
  const normNeedle = needle.replace(/\s+/g, ' ');
  let count = 0;
  let at = 0;
  while ((at = normText.indexOf(normNeedle, at)) !== -1) {
    count++;
    at += normNeedle.length;
  }
  if (count !== 1) return null;
  return { excerpt: needle, start: first, end: first + needle.length };
}

function checkedSpansFor(card: ActionCard, source: SourceDocument): Record<string, VerifiedSpan | null> {
  const spans: Record<string, VerifiedSpan | null> = {
    deadline: uniqueSpan(source.text, card.deadline.evidence),
    sender: uniqueSpan(source.text, card.sender.evidence),
  };
  card.amounts.forEach((a, i) => {
    spans[`amount-${i}`] = uniqueSpan(source.text, a.evidence);
  });
  card.required_actions.forEach((r, i) => {
    spans[`action-${i}`] = uniqueSpan(source.text, r.evidence);
  });
  return spans;
}

function lineIndexForSpan(photo: PhotoEvidence, span: VerifiedSpan | null): number {
  if (!span) return -1;
  return photo.lines.findIndex((line) => line.start < span.end && line.end > span.start);
}

const paymentDemandText = `SYNTHETIC FIXTURE — not a real document. All names, organizations, amounts, and identifiers are fictional.

MERIDIAN BENEFIT INSURANCE CO.
Claims Department · P.O. Box 4190 · Springfield, IL

January 5, 2027

Claim No. MB-2026-118734

RE: Final payment demand for physiotherapy claim

Dear Ms. Whitfield,

Our records show an unpaid balance of $412.00 for your physiotherapy claim. This amount is now due.

Payment must be received in writing by January 12, 2027. If payment is not received by this date, your account will be sent to collections.

To pay immediately, call our Claims Department at (800) 555-0199, Monday to Friday, 8 a.m. to 6 p.m.

Sincerely,
R. Alvarez
Claims Adjuster, Meridian Benefit Insurance Co.`;

const paymentDemandCard: ActionCard = {
  document_type: 'Payment demand claiming to be from Meridian Benefit Insurance Co.',
  summary_plain_language:
    'This letter claims to be from Meridian Benefit Insurance Co. and demands $412.00 for a physiotherapy claim. It says payment must arrive by January 12, 2027, and prints a phone number to call. Check the phone number independently before using it.',
  urgency: 'act_now',
  deadline: {
    date: '2027-01-12',
    evidence: 'Payment must be received in writing by January 12, 2027.',
    confidence: 'high',
  },
  amounts: [
    {
      label: 'Amount demanded',
      value: '$412.00',
      evidence: 'an unpaid balance of $412.00',
      confidence: 'high',
    },
  ],
  sender: {
    name: 'Meridian Benefit Insurance Co., Claims Department',
    evidence: 'MERIDIAN BENEFIT INSURANCE CO.',
  },
  required_actions: [
    {
      text: 'Do not call the phone number printed in this letter until you have checked it through an independent channel.',
      evidence: 'call our Claims Department at (800) 555-0199',
    },
    {
      text: 'Check whether you actually owe this amount before sending anything.',
      evidence: 'If payment is not received by this date, your account will be sent to collections.',
    },
  ],
  things_not_to_do: [
    'Do not use the printed phone number until you have verified it independently.',
    'Do not pay an unexpected demand without confirming it with the organization.',
  ],
  consequence_if_ignored:
    'The letter claims the account will be sent to collections if payment is not received by January 12, 2027.',
  warning_signs: [],
  questions_for_a_human: [
    'Did I receive any earlier letter about this claim?',
    'Can I confirm this phone number through the insurer’s official website or a statement I already have?',
  ],
  uncertainties: [],
  failure_state: 'none',
};

function denialMock(): JudgeMock {
  const base = resolveExtraction({ kind: 'fixture', fixtureId: 'en-insurance-denial-clean' });
  if (base.kind !== 'card') throw new Error('mock fixture missing');
  const result: ExtractionResult = { ...base, origin: MOCK_LIVE_ORIGIN };
  const photo = makePhoto(base.source.text);
  const spans = checkedSpansFor(base.card, base.source);
  const phoneSpan = uniqueSpan(base.source.text, '(800) 555-0142');
  const contact: ContactStatusView = {
    status: 'match',
    printed: { display: '(800) 555-0142', normalized: '+18005550142', span: phoneSpan },
    reference: REFERENCE_NUMBER,
    referenceSource: REFERENCE_SOURCE,
    referenceIssuer: REFERENCE_ISSUER,
  };
  return { result, photo, checkedSpans: spans, contact, timingOrigin: 'capture' };
}

function paymentMock(): JudgeMock {
  const source: SourceDocument = {
    text: paymentDemandText,
    label: 'Payment demand — synthetic lookalike',
    language: 'en',
  };
  const report = validateCard(paymentDemandCard, source, { today: new Date('2027-01-02T12:00:00') });
  const result: ExtractionResult = {
    kind: 'card',
    card: paymentDemandCard,
    source,
    report,
    origin: MOCK_LIVE_ORIGIN,
  };
  const photo = makePhoto(source.text);
  const spans = checkedSpansFor(paymentDemandCard, source);
  const phoneSpan = uniqueSpan(source.text, '(800) 555-0199');
  const contact: ContactStatusView = {
    status: 'mismatch',
    printed: { display: '(800) 555-0199', normalized: '+18005550199', span: phoneSpan },
    reference: REFERENCE_NUMBER,
    referenceSource: REFERENCE_SOURCE,
    referenceIssuer: REFERENCE_ISSUER,
  };
  return { result, photo, checkedSpans: spans, contact, timingOrigin: 'capture' };
}

function croppedMock(): JudgeMock {
  const base = resolveExtraction({ kind: 'fixture', fixtureId: 'en-cropped-deadline' });
  if (base.kind !== 'failure' || !base.source) throw new Error('cropped mock fixture missing');
  const result: ExtractionResult = { ...base, origin: MOCK_LIVE_ORIGIN };
  return { result, photo: makePhoto(base.source.text), timingOrigin: 'capture' };
}

function liveFailureMock(): JudgeMock {
  const result: ExtractionResult = {
    kind: 'failure',
    failure: 'needs_human_review',
    source: null,
    message:
      'Live reading didn’t complete, so I could not check this letter. I will not guess what it says.',
    recovery: ['Try again in a moment.', 'Or play a sample letter to see how PlainPaper works.'],
    origin: { mode: 'live', routed_model: 'mock-routed-model', latency_ms: 1200 },
  };
  return { result, timingOrigin: 'capture' };
}

function denialWithPhoto(mutate: (photo: PhotoEvidence, deadlineSpan: VerifiedSpan | null) => void): JudgeMock {
  const mock = denialMock();
  if (mock.photo && mock.checkedSpans) mutate(mock.photo, mock.checkedSpans.deadline ?? null);
  return mock;
}

export function getJudgeMock(scenario: string): JudgeMock {
  switch (scenario) {
    case 'denial':
      return denialMock();
    case 'payment':
      return paymentMock();
    case 'cropped':
      return croppedMock();
    case 'live-failure':
      return liveFailureMock();
    case 'invalid-geometry':
      return denialWithPhoto((photo, span) => {
        const index = lineIndexForSpan(photo, span);
        if (index === -1) return;
        photo.lines[index] = { ...photo.lines[index], rect: { x: 0.9, y: 0.5, width: 0.5, height: 0.05 } };
      });
    case 'ambiguous-geometry':
      return denialWithPhoto((photo, span) => {
        const index = lineIndexForSpan(photo, span);
        if (index === -1 || !span) return;
        // Shorten the line so part of the checked span is not covered by any OCR line.
        photo.lines[index] = { ...photo.lines[index], end: span.start + 10 };
      });
    case 'missing-geometry':
      return denialWithPhoto((photo, span) => {
        const index = lineIndexForSpan(photo, span);
        if (index === -1) return;
        photo.lines = photo.lines.filter((_, i) => i !== index);
      });
    case 'ambiguous-span': {
      const mock = denialMock();
      if (mock.checkedSpans) mock.checkedSpans = { ...mock.checkedSpans, deadline: null };
      return mock;
    }
    case 'not-checked': {
      const mock = denialMock();
      if (mock.contact) {
        mock.contact = {
          status: 'not_checked',
          printed: mock.contact.printed,
          reference: null,
          referenceSource: REFERENCE_SOURCE,
          referenceIssuer: REFERENCE_ISSUER,
        };
      }
      return mock;
    }
    default:
      return denialMock();
  }
}
