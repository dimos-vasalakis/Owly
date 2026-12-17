# Stack Reader Evaluation

Measured 2026-12-18 with `node scripts/stack-acceptance.mjs` against the locally
served Vercel Build Output API build (`.vercel/output/static` + bundled
`.vercel/output/functions/api/stack/classify.func/index.mjs`) in headless
Chromium.

## Pipeline architecture

1. **Client-side PDF & photo intake:** `pdfjs-dist` (worker self-hosted at
   `/pdfjs/pdf.worker.min.mjs`) reads PDF text layers in milliseconds when a
   page has `>= 40` meaningful alphanumeric characters; scanned PDF pages and
   multi-photo stacks render to canvas (~2000 px long side) and run through a
   bounded Tesseract worker pool (2–3 workers, self-hosted `/tesseract/`).
2. **Pipelined page triage:** As pages finish reading, batches of 5 pages are
   dispatched concurrently (bounded to 6 parallel model calls) to
   `POST /api/stack/classify` (Fireworks `model=auto`, strict JSON validation,
   deterministic `detectInjection` escalation).
3. **Letter grouping & card verification:** Pure `groupClassifiedPages` merges
   consecutive non-irrelevant pages (`continues_previous` + shared
   reference/sender heuristics), orders actionable letters by urgency
   (`payment_demand` first), and runs up to 5 actionable letters through the
   existing `/api/extract` 3-pass trust engine.
4. **Receipt hand-off:** Any `payment_demand` letter with an extracted amount
   (and no hostile flag) unlocks **Check your receipt**, pre-filling
   `TriageWorkspace` with the vetted notice.

## Measured timings (real Chromium + real pdf.js + real Tesseract WASM OCR)

The run below exercises the full browser PDF/OCR pipeline and bundled Vercel
API handler with a local stubbed Fireworks upstream (eliminating external
network variance to isolate browser reading, OCR, batching, and Ink-Lock
overhead). Pass `--live` with `FIREWORKS_API_KEY` exported to include live
Fireworks network latency.

| Fixture | Input | Browser reading path | End-to-end wall time | Result |
|---|---|---|---|---|
| **(a)** `samples/stack/bank-and-terms-30p-text.pdf` | 30-page text PDF, payment notice buried on page 17 | 30 text-layer pages (`pdfjs-dist`), 0 OCR | **223 ms (0.2 s)** | Page 17 surfaced as `payment_demand` (`EUR 1,240.00`, due `18 January 2027`); 29 ignored; receipt hand-off pre-filled ref `842719`; axe 0 (desktop 1280 & mobile 390) |
| **(b)** `samples/stack/bank-and-terms-30p-scanned-p17.pdf` | Same 30-page PDF, page 17 embedded as a scanned image | 29 text-layer pages + 1 scanned page (`pdf.js` canvas → Tesseract WASM) | **1,322 ms (1.3 s)** | Page 17 surfaced via OCR as `payment_demand` (`EUR 1,240.00`, due `18 January 2027`); receipt hand-off pre-filled ref `842719` |
| **(c)** `samples/stack/photos/*` | 5 photos (3 irrelevant + 2 synthetic notices) | 5 images across 2 parallel Tesseract WASM workers | **1,827 ms (1.8 s)** | 2 notices surfaced (North Quay payment + Maple Harbor appeal), 3 ignored; receipt hand-off offered on the payment notice |

## Screenshots

- Desktop (1280×800): [`evaluation/screenshots/stack-overview-desktop.png`](screenshots/stack-overview-desktop.png)
- Mobile (390×844): [`evaluation/screenshots/stack-overview-mobile.png`](screenshots/stack-overview-mobile.png)

## Reproducing

```sh
node scripts/generate-stack-fixtures.mjs
node scripts/build-vercel.mjs
node scripts/stack-acceptance.mjs --out /tmp/plainpaper-stack-acceptance
# With live Fireworks API (requires FIREWORKS_API_KEY exported in your shell):
node scripts/stack-acceptance.mjs --live --out /tmp/plainpaper-stack-acceptance
```

## Known limits

- Caps: 60 pages per PDF, 12 photos per multi-image stack, and up to 5
  actionable letters checked per stack (in urgency order; any additional
  actionable letters are shown as unchecked rather than silently dropped).
- Text-layer extraction requires selectable text (`>= 40` meaningful
  characters); scanned pages incur browser Tesseract OCR time (~1 s per clean
  upright page, longer if sideways rotation retries trigger).
- Per-visitor rate limits (`OWLY_RATE_PER_MIN=120`, `OWLY_RATE_PER_DAY=2000`)
  are per Vercel function instance; batching 5 pages per classify call keeps a
  60-page stack to 12 classify requests + up to 5 extract requests (17 total).
