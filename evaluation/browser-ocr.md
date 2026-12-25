# Browser OCR vs Apple Vision

Measured 2026-12-18 with `node scripts/browser-ocr-bench.ts`, using the site's
own orientation rule. (The first run, 2026-12-17, picked the orientation by mean
confidence and scored 67 / 73.)

The hosted site (meetowly.com) can't run the macOS Vision helper, so it reads photos
in the visitor's browser with Tesseract (`tesseract.js` 6, English + Greek + Spanish
`best_int` models, self-hosted). The photo itself is never uploaded to a third party.
Only the text and line boxes go to the server, then to the model. Local live runs
keep using Apple Vision.

**Score:** key facts read exactly. These are the tokens with 3+ digits in the frozen
ground-truth lines: payment references, amounts, dates and IDs.

| Photos | Apple Vision | Browser OCR (Tesseract) |
|---|---|---|
| 20 V3 benchmark phone photos (10 bill + receipt pairs) | 72 / 73 | 71 / 73 |
| 5 app sample pictures | 19 / 19 | 19 / 19 |

- 13 of the 20 benchmark photos were saved sideways with no rotation tag. Tesseract
  only reads them because of a retry: when the first reading's confidence is under
  75 and it found some text, it turns the photo and reads it again, and keeps the reading with the most
  real words (`ocrReadingScore`, `pickOrientation`). Mean confidence alone picked
  wrong readings: an upside-down sideways slip on the site, and all 4 facts of
  `sup-04-bill` in the first benchmark run.
- **Misses:** one ID on `sup-03-bill` (`CLN-09284`). Both readers
  missed one ID on `cnf-03-bill`, `INV-O482`, which is printed with a letter O as a
  deliberate trap.
- **A miss shows up as a refusal or "needs a person", not a wrong answer.** Facts
  are only shown when they're anchored to text read from the page, and the
  reference match is digit by digit.
- **Speed (Node on an M-series Mac, one worker per photo):** under 1.5 s for a
  clean upright photo, about 5–6.5 s for one that needs the rotation retry; 35 s for
  all 25 photos on 3 workers. In the browser a single photo reads its turns side
  by side on a device with 6 or more cores (and at least 4 GB memory where the
  browser reports it); other devices read them one at a time, as above: 16 s to read a sideways slip and
  6 s for an upright notice (Chromium, same Mac). On meetowly.com, with the model
  and the first download included, the sideways slip went from 43 s to 19 s. The first photo in a browser also
  downloads about 10 MB once: the engine (4 MB) and the language data (6.4 MB).
