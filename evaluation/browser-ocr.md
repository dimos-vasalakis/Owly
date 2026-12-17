# Browser OCR vs Apple Vision

Measured 2026-12-17 with `node scripts/browser-ocr-bench.ts`.

The hosted site (meetowly.com) can't run the macOS Vision helper, so it reads photos
in the visitor's browser with Tesseract (`tesseract.js` 6, English + Greek + Spanish
`best_int` models, self-hosted). The photo itself is never uploaded to a third party.
Only the text and line boxes go to the server, then to Fireworks. Local live runs
keep using Apple Vision.

**Score:** key facts read exactly. These are the tokens with 3+ digits in the frozen
ground-truth lines: payment references, amounts, dates and IDs.

| Photos | Apple Vision | Browser OCR (Tesseract) |
|---|---|---|
| 20 V3 benchmark phone photos (10 bill + receipt pairs) | 72 / 73 | 67 / 73 |
| 5 app sample pictures | 19 / 19 | 19 / 19 |

- 13 of the 20 benchmark photos were saved sideways with no rotation tag. Tesseract
  only reads them because of a retry: when the first reading's confidence is under
  75, it tries the other three orientations and keeps the most confident reading.
- **Misses:** `sup-04-bill` (all 4 facts) and one ID on `sup-03-bill`. Both readers
  missed one ID on `cnf-03-bill`, `INV-O482`, which is printed with a letter O as a
  deliberate trap.
- **A miss shows up as a refusal or "needs a person", not a wrong answer.** Facts
  are only shown when they're anchored to text read from the page, and the
  reference match is digit by digit.
- **Speed (Node on an M-series Mac):** under 1 s for a clean upright photo, about
  5–9 s for one that needs the rotation retry. The first photo in a browser also
  downloads about 10 MB once: the engine (4 MB) and the language data (6.4 MB).
