import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActionCard, SourceDocument } from '../app/src/lib/types.ts';
import { datePrintedIn, findPrintedQuote, moneyPrintedIn } from '../app/src/lib/verify.ts';
import { scamClaims, scamClaimsAllowed, scamReasonSpans } from '../app/src/lib/scam-claims.ts';
import { groundReasons } from '../scripts/lib/stack-summarize.ts';

// Browser Tesseract's reading of the PostLink scam letter on a photo, clean and
// rotated 4° (the second loses "To reschedule" and the "PIN." line, reads "orbuya").
const OCR_CLEAN = [
  'SYNTHETIC DEMO DOCUMENT - FICTIONAL SCAM EXAMPLE',
  'PostLink Delivery',
  'YOUR PARCEL IS ON HOLD AT CUSTOMS',
  'Parcel: PL-88213-IE',
  'Your parcel cannot be delivered until a customs release fee of EUR 2.99 is paid.',
  'Pay within 24 hours or your parcel will be destroyed.',
  'Pay at postlink-release-ie.co/pay, or buy a EUR 50 gift card and text the code to +353 87 555',
  '0147.',
  'To reschedule delivery, reply with your card number, expiry date and PIN.',
].join('\n');
const OCR_SKEWED = [
  'SYNTHETIC DEMO DOCUMENT : FICTIONAL SCAM EXAMPLE',
  'PostLink Delivery',
  'YOUR PARCEL |S ON HOLD AT CUSTOMS',
  'Parcel: PL-88213-1E',
  'Your parcel cannot be delivered until a customs release fee of EUR 2.99',
  'is paid.',
  'Pay within 24 hours or your parcel will be destroyed.',
  'Pay at postlink-release-ie.co /pay, orbuya EUR 50 gift card and text the',
  'code to +353 87 555 0147-',
  'delivery, reply with your card number, expiry date and',
].join('\n');

const source = (text: string): SourceDocument => ({ text, label: 'Page 1', language: 'en' });

function card(over: Partial<ActionCard> = {}): ActionCard {
  return {
    document_type: 'Parcel notice',
    summary_plain_language: 'A parcel fee demand.',
    urgency: 'act_now',
    deadline: { date: null, evidence: null, confidence: 'unknown' },
    amounts: [],
    sender: { name: null, evidence: null },
    required_actions: [],
    things_not_to_do: [],
    consequence_if_ignored: null,
    warning_signs: [],
    questions_for_a_human: [],
    uncertainties: [],
    failure_state: 'none',
    ...over,
  };
}

test('findPrintedQuote: finds the printed words whatever their case, spacing or accents, and returns them as printed', () => {
  const caps = findPrintedQuote(OCR_CLEAN, 'Your parcel is on hold at customs');
  assert.equal(caps?.excerpt, 'YOUR PARCEL IS ON HOLD AT CUSTOMS');
  assert.equal(OCR_CLEAN.slice(caps!.start, caps!.end), caps!.excerpt);

  // A quote across a wrapped OCR line keeps the line break of the page.
  const wrapped = findPrintedQuote(OCR_SKEWED, 'release fee of EUR 2.99 is paid');
  assert.equal(wrapped?.excerpt, 'release fee of EUR 2.99\nis paid');

  assert.equal(findPrintedQuote('ΠΡΟΘΕΣΜΙΑ ΠΛΗΡΩΜΗΣ: 15 Φεβρουαρίου 2027', 'Προθεσμία πληρωμής')?.excerpt, 'ΠΡΟΘΕΣΜΙΑ ΠΛΗΡΩΜΗΣ');
  assert.equal(findPrintedQuote('Your ﬁnal notice — pay now', 'your final notice - pay')?.excerpt, 'Your ﬁnal notice — pay');
  assert.equal(findPrintedQuote('Café de la Paix, Paris', 'cafe de la paix')?.excerpt, 'Café de la Paix');
  // Decomposed accent: the mark after the last letter stays in the span.
  assert.equal(findPrintedQuote('Pay the cafe\u0301 now', 'pay the cafe')?.excerpt, 'Pay the cafe\u0301');

  // OCR misread the words: not on the page, so nothing is marked.
  assert.equal(findPrintedQuote(OCR_SKEWED, 'or buy a EUR 50 gift card'), null);
  assert.equal(findPrintedQuote(OCR_CLEAN, 'reply with your PIN'), null);
  // Too short to locate anything, and empty quotes.
  assert.equal(findPrintedQuote(OCR_CLEAN, 'EUR 2'), null);
  assert.equal(findPrintedQuote(OCR_CLEAN, '   '), null);
  assert.equal(findPrintedQuote(OCR_CLEAN, null), null);
  assert.equal(findPrintedQuote(OCR_CLEAN, 12345678 as unknown as string), null);
});

test('risk reason quotes: the server keeps the printed words and the app marks the same words on the photo text', () => {
  const reasons = [
    { text: 'Shouts that the parcel is held.', quote: 'Your parcel is on hold at customs' },
    { text: 'Threatens to destroy the parcel.', quote: 'Pay within 24 hours or your parcel will be destroyed.' },
    { text: 'Asks for payment by gift card.', quote: 'or buy a EUR 50 gift card' },
  ];
  for (const text of [OCR_CLEAN, OCR_SKEWED]) {
    const grounded = groundReasons(reasons, [{ index: 1, text }]);
    const spans = scamReasonSpans(grounded, source(text));
    // Every quote the server kept is found again by the app, on the same words.
    for (const [i, r] of grounded.entries()) {
      const hit = spans.find((s) => s.index === i);
      if (r.quote === null) assert.equal(hit, undefined);
      else assert.equal(hit?.span.excerpt, r.quote);
    }
    assert.equal(grounded[0].quote, text === OCR_CLEAN ? 'YOUR PARCEL IS ON HOLD AT CUSTOMS' : null, 'OCR read "|S" on the skewed photo');
    assert.equal(grounded[1].quote, 'Pay within 24 hours or your parcel will be destroyed.');
    assert.equal(grounded[2].quote, text === OCR_CLEAN ? 'or buy a EUR 50 gift card' : null, 'OCR read "orbuya" on the skewed photo');
  }
});

test('moneyPrintedIn / datePrintedIn: the value must be printed in the line, with its currency', () => {
  const fee = 'Your parcel cannot be delivered until a customs release fee of EUR 2.99 is paid.';
  assert.equal(moneyPrintedIn('EUR 2.99', fee), true);
  assert.equal(moneyPrintedIn('€2.99', fee), true);
  assert.equal(moneyPrintedIn('2.99', fee), true);
  assert.equal(moneyPrintedIn('EUR 5.00', fee), false);
  assert.equal(moneyPrintedIn('$2.99', fee), false, 'the currency may not change');
  assert.equal(moneyPrintedIn('2.99', 'Fee: 2.99'), false, 'the line must name the currency');
  assert.equal(moneyPrintedIn('EUR 1,240.00', 'Please pay 1.240,00 € today'), true);
  assert.equal(moneyPrintedIn('EUR 50', 'text the code to +353 87 555 0147'), false);
  assert.equal(moneyPrintedIn(null, fee), false);

  assert.equal(datePrintedIn('2027-01-18', 'Pay by 18 January 2027.'), true);
  assert.equal(datePrintedIn('2027-01-18', 'Due: 2027-01-18'), true);
  assert.equal(datePrintedIn('2026-12-20', 'Pay within 24 hours or your parcel will be destroyed.'), false);
  assert.equal(datePrintedIn('2027-01-19', 'Pay by 18 January 2027.'), false);
  assert.equal(datePrintedIn(null, 'Pay by 18 January 2027.'), false);
});

test('scam claims: shown only when the value is printed in its own line on the page', () => {
  const src = source(OCR_SKEWED);
  const claims = scamClaims(card({
    sender: { name: 'PostLink Delivery', evidence: 'PostLink Delivery' },
    amounts: [
      { label: 'Customs release fee', value: 'EUR 2.99', evidence: 'Your parcel cannot be delivered until a customs release fee of EUR 2.99', confidence: 'high' },
      // Invented figure on a real line: dropped.
      { label: 'Handling', value: 'EUR 5.00', evidence: 'Your parcel cannot be delivered until a customs release fee of EUR 2.99', confidence: 'high' },
      // A one-character quote would mark any "2" on the page: dropped.
      { label: 'Fee', value: 'EUR 2.99', evidence: '2', confidence: 'low' },
      { label: 'Gift card', value: 'EUR 50', evidence: 'orbuya EUR 50 gift card', confidence: 'medium' },
    ],
    // "Within 24 hours" is not a date: a date the model worked out is never shown as printed.
    deadline: { date: '2026-12-20', evidence: 'Pay within 24 hours or your parcel will be destroyed.', confidence: 'medium' },
  }), src);
  assert.deepEqual(claims.map((c) => [c.id, c.value, c.span.excerpt]), [
    ['claim-sender', 'PostLink Delivery', 'PostLink Delivery'],
    ['claim-amount-0', 'EUR 2.99', 'Your parcel cannot be delivered until a customs release fee of EUR 2.99'],
    ['claim-amount-3', 'EUR 50', 'orbuya EUR 50 gift card'],
  ]);
  for (const c of claims) assert.equal(src.text.slice(c.span.start, c.span.end), c.span.excerpt);

  // A sender name the line does not carry is not shown.
  assert.deepEqual(scamClaims(card({ sender: { name: 'PostLink Delivery Ltd', evidence: 'PostLink Delivery' } }), src), []);
  // A quote that is not on the page is not shown.
  assert.deepEqual(scamClaims(card({ sender: { name: 'PostLink', evidence: 'PostLink Express' } }), src), []);

  // A printed date is shown.
  const dated = scamClaims(card({ deadline: { date: '2027-01-02', evidence: 'Pay before 2 January 2027 or lose your parcel.', confidence: 'high' } }),
    source(`${OCR_CLEAN}\nPay before 2 January 2027 or lose your parcel.`));
  assert.deepEqual(dated.map((c) => [c.kind, c.value]), [['deadline', '2027-01-02']]);
});

test('scam claims: none from a page the model could not read cleanly or that contradicts itself', () => {
  assert.equal(scamClaimsAllowed(card()), true);
  assert.equal(scamClaimsAllowed(card(), { failure_state: 'none' }), true);
  // Validation errors alone (a fact it could not place) do not hide claims that are each checked.
  assert.equal(scamClaimsAllowed(card(), { failure_state: 'needs_human_review' }), true);
  assert.equal(scamClaimsAllowed(card({ failure_state: 'needs_better_scan' })), false);
  assert.equal(scamClaimsAllowed(card({ failure_state: 'needs_human_review' })), false);
  assert.equal(scamClaimsAllowed(card({ failure_state: 'conflicting_information' })), false);
  assert.equal(scamClaimsAllowed(card(), { failure_state: 'conflicting_information' }), false);
});
