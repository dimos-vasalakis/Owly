# Stack Reader Evaluation

Measured 2026-12-18 with `node scripts/stack-acceptance.mjs` against the locally
served Vercel Build Output API build (`.vercel/output/static` + bundled
`.vercel/output/functions/api/stack/*.func/index.mjs`) in headless
Chromium. Owly reads any paperwork: every document in a stack is summarised page
by page, likely scams are flagged first, and payment notices keep the full
checked card and receipt hand-off.

## Pipeline architecture

1. **One way in, read in the browser:** pasted text, one photo, many photos
   and PDFs take the same path ([Decision 0006](../docs/decisions/0006-one-way-in.md)).
   Pasted text is cut into page-sized parts (3,000 characters, at paragraph
   and line breaks, up to 60). `pdfjs-dist` (worker self-hosted at
   `/pdfjs/pdf.worker.min.mjs`) reads PDF text layers in milliseconds when a
   page has `>= 40` meaningful alphanumeric characters; scanned PDF pages and
   photos render to canvas (~2000 px long side) and run through a bounded
   Tesseract worker pool (2–3 workers, self-hosted `/tesseract/`). A photo
   read weakly is turned and read again, and the reading with the most real
   words wins; a single photo on a device with cores to spare reads its turns
   side by side.
2. **Pipelined page triage:** As pages finish reading, batches of 5 pages are
   dispatched concurrently (bounded to 6 parallel model calls) to
   `POST /api/stack/classify` (Fireworks `model=auto`, strict JSON validation,
   deterministic `detectInjection` escalation).
   Kinds: `payment_demand`, `deadline_or_action` (scams included),
   `informational` (contracts, statements, terms, receipts, reports) and
   `irrelevant` (covers, blanks, ads only).
3. **Document grouping:** Pure `groupClassifiedPages` merges consecutive
   non-irrelevant pages (`continues_previous` + shared reference/sender
   heuristics) and orders actionable documents by urgency (`payment_demand`
   first).
4. **Summaries for every document:** Up to 15 documents per stack go to
   `POST /api/stack/summarize`, one call each, run alongside the checked cards
   under the same concurrency bound. Each returns a title, a summary, key
   points, one line per page, up to 8 facts and a risk rating. A fact is kept
   only if its value is printed in the document, and is moved to the page that
   prints it. Missing risk levels fail validation. A missing explanation does
   not downgrade a warning. Printed instructions to the AI replace the prose with a fixed
   warning and rate the document a scam.
5. **Checked cards:** Up to 5 actionable documents also run through the
   existing `/api/extract` 3-pass trust engine.
6. **Receipt hand-off:** A `payment_demand` with an accepted card, one clear
   requested amount, no hostile or high severity flag and a completed non-scam
   assessment unlocks **Check your receipt**, pre-filling
   `TriageWorkspace` with the vetted notice. Scams are listed in a banner at the
   top of the results.

## Measured timings (real Chromium + real pdf.js + real Tesseract WASM OCR)

The run below exercises the full browser PDF/OCR pipeline and bundled Vercel
API handler with a local stubbed Fireworks upstream (eliminating external
network variance to isolate browser reading, OCR, batching, and Ink-Lock
overhead). Pass `--live` with `FIREWORKS_API_KEY` exported to include live
Fireworks network latency.

| Fixture | Input | Browser reading path | End-to-end wall time | Result |
|---|---|---|---|---|
| **(a)** `samples/stack/bank-and-terms-30p-text.pdf` | 30-page text PDF, payment notice buried on page 17 | 30 text-layer pages (`pdfjs-dist`), 0 OCR | **228 ms (0.2 s)** | 4 documents: page 17 `payment_demand` (`EUR 1,240.00`, due `18 January 2027`) plus the statement (pages 1–6) and two runs of terms, each summarised; receipt hand-off pre-filled ref `842719`; axe 0 (desktop 1280 & mobile 390) |
| **(b)** `samples/stack/bank-and-terms-30p-scanned-p17.pdf` | Same 30-page PDF, page 17 embedded as a scanned image | 29 text-layer pages + 1 scanned page (`pdf.js` canvas → Tesseract WASM) | **1,300 ms (1.3 s)** | Page 17 surfaced via OCR as `payment_demand` (`EUR 1,240.00`, due `18 January 2027`); receipt hand-off pre-filled ref `842719` |
| **(c)** `samples/stack/photos/*` | 5 photos (3 filler + 2 synthetic notices) | 5 images across 2 parallel Tesseract WASM workers | **1,822 ms (1.8 s)** | 2 notices need you (North Quay payment + Maple Harbor appeal), 3 filler pages; receipt hand-off offered on the payment notice |
| **(d)** `samples/stack/household-paperwork-24p.pdf` (also `/samples/owly-sample-stack.pdf`) | 24-page household bundle: tenancy (2–4), statement (5–8), rent notice (9), terms (10–15), parcel scam (16), insurance renewal (17–18), receipt (19), energy statement (21–22), 4 filler pages | 24 text-layer pages | **219 ms (0.2 s)** | 8 documents, 3 need you; scam banner names page 16 and its card offers no receipt check; page 9 offers **Check your receipt**; renewal rated caution; tenancy summarised page by page with facts tied to pages 2–4; axe 0 (desktop & mobile) |

**(e) One way in** (stubbed model, as above): the pasted invoice email (Cascade Cloud Services, $340.00 due January 15, 2027) opens straight onto its own page as a payment request with **Already paid this?**; a single photo of the North Quay notice opens onto its page with the photo; a single photo of a bank transfer receipt opens onto its page as a record, with no receipt check, and **Summary and pages** returns to the overview.

## Live on meetowly.com (real Fireworks, 2026-12-18)

Single runs, from before the [live benchmark](stack-benchmark.md) (5 runs per
input, medians) and its amount-check fix.

Headless Chromium on an M-series Mac (a "roomy" device: one photo gets 3 OCR
workers) against the deployed site, one run each,
timed from the click (or file choice) to the finished screen. The model's share
is the "Checked in" time on the card.

| Input | Screen | Wall time | Model | Result |
|---|---|---|---|---|
| Pasted invoice email (Cascade Cloud Services) | its own page | **7.7 s** | 3.7 s | Payment notice, $340.00 due 15 January 2027, 6/6 facts found on the page, receipt check offered and pre-filled |
| One upright phone photo (North Quay notice) | its own page | **9.2 s** | 2.6 s | Final payment notice, EUR 1,240.00 due 18 January 2027, receipt check offered |
| One sideways phone photo (Crestline wire slip) | its own page | **19.4 s** (43 s before side-by-side turns) | 3.0 s | Read upright: EUR 685.50, CR-774102; a record, no receipt check |
| 24-page sample bundle (`/app?stack=sample`) | overview | **15.9 s** | | 12 documents, 3 need you, 1 payment. The real model splits the bundle more finely than the stub in fixture (d), which groups it into 8 |

Wall time includes the first download of the OCR engine and language data for
the photos (about 10 MB, cached after). Single runs, not medians.

## Screenshots

- Desktop (1280×800): [`evaluation/screenshots/stack-overview-desktop.png`](screenshots/stack-overview-desktop.png)
- Mobile (390×844): [`evaluation/screenshots/stack-overview-mobile.png`](screenshots/stack-overview-mobile.png)
- 24-page bundle, desktop: [`evaluation/screenshots/stack-bundle-desktop.png`](screenshots/stack-bundle-desktop.png)

## Reproducing

```sh
node scripts/generate-stack-fixtures.mjs
node scripts/build-vercel.mjs
node scripts/stack-acceptance.mjs --out /tmp/plainpaper-stack-acceptance
# With live Fireworks API (requires FIREWORKS_API_KEY exported in your shell):
node scripts/stack-acceptance.mjs --live --out /tmp/plainpaper-stack-acceptance
```

## Known limits

- Caps: 60 pages per PDF, 12 photos per multi-image stack, up to 15 documents
  summarised per stack (the rest are listed as not summarised), and up to 5
  actionable letters checked per stack (in urgency order; any additional
  actionable letters are shown as unchecked rather than silently dropped).
- Text-layer extraction requires selectable text (`>= 40` meaningful
  characters); scanned pages and photos incur browser Tesseract OCR time (a few
  seconds per clean upright page in Chromium, more when a sideways page has to
  be turned and read again).
- Pasted text is capped at 60 page-sized parts (about 180,000 characters);
  longer pastes are refused before any model call.
- Per-visitor rate limits (`OWLY_RATE_PER_MIN=120`, `OWLY_RATE_PER_DAY=2000`)
  are per Vercel function instance; batching 5 pages per classify call keeps a
  60-page stack to 12 classify requests + up to 15 summary requests + up to 5
  extract requests (32 at most).
- Summaries are written by the model. Facts are checked against the printed
  page; the prose and the risk rating are not, so they are shown as a summary,
  not as a verified card.
