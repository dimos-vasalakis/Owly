import { CASE_FIXTURES } from '../../../tests/case-fixtures.ts';
import type { CaseDocument, CaseFact } from './case/types';
import { mapSpanToPhotoLines, type PhotoLine, type PhotoRect } from './photo-geometry';
import GEOMETRY from './sample-geometry.json';

/**
 * Pictures of the offline sample documents, so the sample run shows the paper
 * people actually hold. The notice and receipts B, C and D are phone photos of
 * the printed fixtures (cleaned: straightened, cropped, white-balanced; D is
 * the B photo cut off above the payment reference, which is what D's text is).
 * E is a rendered online-banking PDF of E's exact fixture text.
 *
 * Keyed by content digest, so only these exact fixture documents get a picture
 * and every line on a picture is a line of the document's text. Line positions
 * come from Apple Vision reading each picture (scripts/sample-geometry.ts).
 */
export type SampleImage = { src: string; kind: 'photo' | 'pdf'; alt: Record<'en' | 'es' | 'el', string> };

export const SAMPLE_IMAGES: Readonly<Record<string, SampleImage>> = {
  [CASE_FIXTURES.sheetA.contentDigest]: {
    src: '/samples/notice.jpg',
    kind: 'photo',
    alt: {
      en: 'Phone photo of the North Quay Housing final payment notice: amount EUR 1,240.00, payment reference 842719, due 18 Jan 2027.',
      es: 'Foto con el móvil del aviso final de pago de North Quay Housing: importe EUR 1.240,00, referencia de pago 842719, vence el 18 ene 2027.',
      el: 'Φωτογραφία κινητού της τελικής ειδοποίησης πληρωμής της North Quay Housing: ποσό EUR 1.240,00, κωδικός πληρωμής 842719, λήξη 18 Ιαν 2027.',
    },
  },
  [CASE_FIXTURES.sheetB.contentDigest]: {
    src: '/samples/receipt-b.jpg',
    kind: 'photo',
    alt: {
      en: 'Phone photo of receipt B, a Harborview Bank transfer to North Quay Housing: EUR 1,240.00, payment reference 842719.',
      es: 'Foto con el móvil del recibo B, transferencia de Harborview Bank a North Quay Housing: EUR 1.240,00, referencia de pago 842719.',
      el: 'Φωτογραφία κινητού της απόδειξης B, μεταφορά της Harborview Bank προς North Quay Housing: EUR 1.240,00, κωδικός πληρωμής 842719.',
    },
  },
  [CASE_FIXTURES.triageWrongFieldC.contentDigest]: {
    src: '/samples/receipt-c.jpg',
    kind: 'photo',
    alt: {
      en: 'Phone photo of receipt C, a Harborview Bank transfer: payment reference 842718, bank transaction ID 842719.',
      es: 'Foto con el móvil del recibo C, transferencia de Harborview Bank: referencia de pago 842718, ID de transacción 842719.',
      el: 'Φωτογραφία κινητού της απόδειξης C, μεταφορά της Harborview Bank: κωδικός πληρωμής 842718, αριθμός συναλλαγής 842719.',
    },
  },
  [CASE_FIXTURES.triageCroppedD.contentDigest]: {
    src: '/samples/receipt-d.jpg',
    kind: 'photo',
    alt: {
      en: 'Phone photo of receipt D, cut off below the amount, so the payment reference is not in the picture.',
      es: 'Foto con el móvil del recibo D, cortada debajo del importe: la referencia de pago no aparece.',
      el: 'Φωτογραφία κινητού της απόδειξης D, κομμένη κάτω από το ποσό: ο κωδικός πληρωμής δεν φαίνεται.',
    },
  },
  [CASE_FIXTURES.triageWrongPeriodE.contentDigest]: {
    src: '/samples/receipt-e.jpg',
    kind: 'pdf',
    alt: {
      en: 'Online banking PDF of receipt E, a Harborview Bank transfer on 8 Nov 2026: payment reference 791044.',
      es: 'PDF de banca en línea del recibo E, transferencia de Harborview Bank del 8 nov 2026: referencia de pago 791044.',
      el: 'PDF e-banking της απόδειξης E, μεταφορά της Harborview Bank στις 8 Νοε 2026: κωδικός πληρωμής 791044.',
    },
  },
};

export function sampleImageOf(doc: { contentDigest: string } | null | undefined): SampleImage | null {
  return doc ? (SAMPLE_IMAGES[doc.contentDigest] ?? null) : null;
}

type Geometry = { width: number; height: number; lines: (PhotoRect | null)[] };
const GEO = GEOMETRY as Record<string, Geometry>;

/**
 * The sample document with its picture attached and every line and fact placed
 * where Vision found it on the picture, so the side-by-side view highlights the
 * real printed line. Documents without a sample picture are returned unchanged.
 */
export function withSamplePicture(doc: CaseDocument): CaseDocument {
  const image = SAMPLE_IMAGES[doc.contentDigest];
  const geo = GEO[doc.contentDigest];
  if (!image || !geo || doc.origin.mode === 'live') return doc;
  const text = doc.ocr.text;
  const lines: PhotoLine[] = [];
  let cursor = 0;
  text.split('\n').forEach((line, i) => {
    const rect = geo.lines[i];
    if (rect && line.trim()) lines.push({ start: cursor, end: cursor + line.length, rect });
    cursor += line.length + 1;
  });
  const place = (fact: CaseFact): CaseFact => {
    if (!fact.anchor) return fact;
    const ctx = mapSpanToPhotoLines(fact.anchor.contextSpan, lines, text);
    const val = mapSpanToPhotoLines(fact.anchor.valueSpan, lines, text);
    if (!ctx) return fact;
    return {
      ...fact,
      anchor: {
        ...fact.anchor,
        valueSpan: { ...fact.anchor.valueSpan, bounds: val?.bounds ?? ctx.bounds },
        contextSpan: { ...fact.anchor.contextSpan, bounds: ctx.bounds },
        bounds: ctx.bounds,
        lines: ctx.lines,
      },
    };
  };
  return {
    ...doc,
    ocr: { ...doc.ocr, lines },
    image: { imageUrl: image.src, mimeType: 'image/jpeg', width: geo.width, height: geo.height, alt: image.alt.en },
    facts: doc.facts.map(place),
  };
}
