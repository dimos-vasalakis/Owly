import { CASE_FIXTURES } from '../../../tests/case-fixtures.ts';

/**
 * Pictures of the offline sample documents, so the sample run shows the paper
 * people actually hold. The notice and receipts B, C and D are phone photos of
 * the printed fixtures (cleaned: straightened, cropped, white-balanced; D is
 * the B photo cut off above the payment reference, which is what D's text is).
 * E is a rendered online-banking PDF of E's exact fixture text.
 *
 * Keyed by content digest, so only these exact fixture documents get a picture
 * and every line on a picture is a line of the document's text.
 */
export type SampleImage = { src: string; kind: 'photo' | 'pdf'; alt: string };

export const SAMPLE_IMAGES: Readonly<Record<string, SampleImage>> = {
  [CASE_FIXTURES.sheetA.contentDigest]: {
    src: '/samples/notice.webp',
    kind: 'photo',
    alt: 'Phone photo of the North Quay Housing final payment notice: amount EUR 1,240.00, payment reference 842719, due 18 Jan 2027.',
  },
  [CASE_FIXTURES.sheetB.contentDigest]: {
    src: '/samples/receipt-b.webp',
    kind: 'photo',
    alt: 'Phone photo of receipt B, a Harborview Bank transfer to North Quay Housing: EUR 1,240.00, payment reference 842719.',
  },
  [CASE_FIXTURES.triageWrongFieldC.contentDigest]: {
    src: '/samples/receipt-c.webp',
    kind: 'photo',
    alt: 'Phone photo of receipt C, a Harborview Bank transfer: payment reference 842718, bank transaction ID 842719.',
  },
  [CASE_FIXTURES.triageCroppedD.contentDigest]: {
    src: '/samples/receipt-d.webp',
    kind: 'photo',
    alt: 'Phone photo of receipt D, cut off below the amount, so the payment reference is not in the picture.',
  },
  [CASE_FIXTURES.triageWrongPeriodE.contentDigest]: {
    src: '/samples/receipt-e.webp',
    kind: 'pdf',
    alt: 'Online banking PDF of receipt E, a Harborview Bank transfer on 8 Nov 2026: payment reference 791044.',
  },
};

export function sampleImageOf(doc: { contentDigest: string } | null | undefined): SampleImage | null {
  return doc ? (SAMPLE_IMAGES[doc.contentDigest] ?? null) : null;
}
