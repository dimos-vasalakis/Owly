<p align="center">
  <img src="docs/img/owl.svg" alt="Owly's pixel-art owl: white with lavender shading, amber eyes and ear tufts" height="128">
</p>

<h1 align="center">Owly</h1>

<p align="center"><b>Know what needs your attention. See the evidence before you act.</b> · <a href="https://meetowly.com"><b>meetowly.com</b></a> · <a href="https://meetowly.com/app">Open the live app</a></p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-222" alt="MIT license">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/img/landing.png" alt="Owly landing page on a pale morning sky: the headline The owl reads the fine print for you, with the pixel owl beside the words and fine print highlighted, above a product window showing the sample notice"></td>
    <td width="50%"><img src="docs/img/app.png" alt="Owly receipts screen: four receipts checked against the notice, one match, one with the right digits in the wrong field, one from another month, one cropped"></td>
  </tr>
  <tr>
    <td align="center">Landing page (<code>/</code>)</td>
    <td align="center">Receipts, checked against the notice (<code>/app</code>)</td>
  </tr>
</table>

## What needs my attention?

A final notice asks for €1,240. You think you already paid. Two bank receipts show the same amount, the same recipient and even the number the notice asks for. On one receipt, though, that number is the **bank transaction ID**, not the **payment reference**.

Owly helps people sort everyday paperwork and check the details before they act. Paste an email, drop a PDF or upload a pile of phone photos. Owly separates documents that need attention from records, flags likely scams and lets you ask questions across the pile. Select a cited answer or a checked field to see the source line.

For eligible payment notices, compare up to five receipts. A matching completed transfer unlocks a draft asking the issuer to check the payment. **Remove the supporting receipt and Owly withdraws the draft and your approval.** Owly never pays or sends anything. Only the issuer can confirm that the account was credited.

[Try it](#try-it) · [The model](#the-model) · [Results](#measured-results) · [How it works](#how-it-works) · [Privacy and limits](#privacy-and-limits) · [Local setup](#run-locally) · [Verification](#verify-the-build)

## Try it

**Live uploads:** Open [meetowly.com/app](https://meetowly.com/app). No account or personal API key is needed on the hosted site. Use fictional documents only. Live reading sends the text to Claude, Anthropic's AI. Each visitor has a small daily allowance; when it runs out, the prerecorded samples still work.

1. Upload your own fictional paperwork together, as in the eight-photo demo. For a repeatable alternative, [read the 24-page sample PDF live](https://meetowly.com/app?stack=sample) or download the [PDF](app/public/samples/owly-sample-stack.pdf) and drop it into the app.
2. Look under **Needs you**. Open the parcel warning and select a reason to see the suspicious instructions on the page.
3. Return to the overview and ask **“When does my home insurance renew, and what will it cost?”** Follow the citation to the original page.
4. On the payment notice (page 9 in the PDF), choose **Check your receipt**. Download [receipt C](app/public/samples/receipt-c.jpg) and [receipt B](app/public/samples/receipt-b.jpg) and upload both together.
5. Inspect the payment reference. C prints 842719 as the bank transaction ID, but its payment reference is 842718. B has 842719 in the correct field.
6. Select the match, review the draft and tick the review box. Remove the matching receipt to see the draft and approval withdrawn.

**Sample playback:** Individual sample letters can use labeled, prerecorded results without a model call. This is separate from the live PDF bundle and fresh uploads. A failed live read does not silently substitute a sample answer.

## The model

Owly reads with **Claude Haiku 5.5** through the Anthropic API. The model classifies pages, summarizes documents, proposes structured facts and answers questions. A separate skeptic pass checks actionable letters and receipts for contradictory information or instructions aimed at the AI. The application then checks the source evidence and compares payment fields **in code**; a model never approves a match.

Every call goes through one file, [`scripts/lib/model.ts`](scripts/lib/model.ts). The interface shows the model, time and cost of each read.

## Measured results

| Test | Result | Evidence |
|---|---:|---|
| Valid receipt matches found | **7/8** | [Receipt comparison](evaluation/cases/latest.md) |
| Ineligible pairs incorrectly approved | **0/16** | [Receipt comparison](evaluation/cases/latest.md) |
| Payment notice found across five inputs, five runs each | **25/25** | [Document reader](evaluation/stack-benchmark.md) |
| Parcel scam flagged in the 24-page bundle | **5/5** | [Document reader](evaluation/stack-benchmark.md) |
| Median time to read and summarize that bundle | **13.3 s** | [Document reader](evaluation/stack-benchmark.md) |
| Expected traps caught in single letters | **17/17** | [38-letter comparison](evaluation/benchmark/latest.md) |

These runs are from 25 December 2026 with Claude Haiku 5.5. They are results on specific evaluation sets, not accuracy guarantees. The receipt pairs are **not blind**: earlier fixes were made after seeing the same 24 pairs. The [first blind run](evaluation/cases/blind-run-1.md), on an earlier model, found 0/8 valid matches and approved 0/16 ineligible pairs. Receipt photo evaluation used Apple Vision on macOS; the hosted app uses [browser OCR](evaluation/browser-ocr.md). The reader tests repeated five inputs on a local copy of the hosted build, not 25 different documents.

## How it works

| Stage | What happens | Implementation |
|---|---|---|
| Read | PDF.js extracts embedded text. Tesseract reads scans and photographs in the browser. | [Page reader](app/src/lib/stack/pdf-reader.ts), [OCR](app/src/lib/browser-ocr.ts) |
| Organize | Owly groups classified pages, summarizes documents and highlights potential scams. | [Pipeline](app/src/lib/stack/pipeline.ts), [summaries](scripts/lib/stack-summarize.ts) |
| Ask | Answers cite page quotes. Code checks the quotes and numerical details against the text. Pages flagged as likely scams or containing instructions to the AI are excluded from Ask. | [Ask](scripts/lib/stack-ask.ts), [grounding](app/src/lib/stack/ask.ts) |
| Check | Owly verifies evidence for structured fields. A receipt check requires an accepted payment notice with an identifiable requested amount and no blocking risk. | [Verification](app/src/lib/verify.ts), [handoff](app/src/lib/stack/handoff.ts) |
| Compare | Check recipient, amount and currency, payment reference, completion status and dates. A bank transaction ID cannot substitute for a payment reference. | [Anchors](scripts/lib/case-anchor.ts), [comparison](app/src/lib/case/compare.ts) |
| Review | A draft uses controlled sentences tied to evidence. Changing the supporting receipt invalidates approval. | [Reply](app/src/lib/case/response.ts), [state](app/src/lib/case/triage-state.ts) |

## Privacy and limits

- **Use fictional paperwork.** The stack reader processes PDFs and photos in the browser and sends extracted text to the application server. Receipt checks also send a resized image and OCR geometry to the server. Anthropic receives the text to read it, including your question when you use Ask. It never receives the images.
- The hosted reader accepts up to 12 JPEG/PNG photos or one PDF of up to 60 pages (50 MiB). It summarizes up to 15 documents and runs deeper checks on up to five actionable letters per stack. Long inputs may be truncated.
- Results are always in English. Owly also reads letters printed in Spanish and Greek.
- The hosted site stops a visitor after $0.05 of model use a day and everyone after $1.00 a day. These counts are approximate.
- Receipt comparison is designed for single-page English notices and receipts. Use EUR examples for the demo. Missing, ambiguous or poorly photographed details can require a retake or human review.
- OCR, grouping, generated summaries and risk assessments can be wrong. Source checks do not authenticate a document or prove settlement. Always inspect the original. Withdrawing a draft cannot recall copies already exported.
- See [handling hostile documents](docs/SECURITY-HOSTILE-DOCUMENTS.md) for the security model. Owly does not provide professional legal, financial or medical advice.

## Run locally

Use Node.js 22.18+ and npm. From the repository root:

```sh
npm ci
npm --prefix app ci
npm --prefix app run dev -- --port 5188 --strictPort
```

Open [localhost:5188](http://localhost:5188/) and choose the €1,240 sample notice for **offline playback**. No API key is required. Stop that server before switching to live mode.

### Live browser OCR

Put `ANTHROPIC_API_KEY` in an untracked root `.env` file. Keep the key server-side. Live runs cost money. Run these commands in separate terminals:

```sh
node --env-file=.env scripts/live-server.ts
```

```sh
VITE_OWLY_BROWSER_OCR=1 npm --prefix app run dev -- --port 5188 --strictPort
```

Open [localhost:5188/app](http://localhost:5188/app). Check the live reading indicator before uploading. For the optional macOS Vision path, use `VITE_PLAINPAPER_JUDGE_PHOTO=1` instead of the browser OCR flag and set it on **both** commands. That path requires macOS and Swift.

### Vercel deployment

`node scripts/build-vercel.mjs` builds the static site and one function behind seven routes: `/api/health`, `/api/extract`, `/api/photo`, `/api/case/read`, `/api/stack/classify`, `/api/stack/summarize` and `/api/stack/ask`.

| Variable | Default | What it does |
|---|---:|---|
| `ANTHROPIC_API_KEY` | none | Turns live reading on. Without it the site plays the prerecorded samples. |
| `OWLY_LIVE` | on | `0` turns live reading off. |
| `OWLY_VISITOR_USD_PER_DAY` | 0.05 | Model spend allowed per visitor per UTC day. |
| `OWLY_TOTAL_USD_PER_DAY` | 1 | Model spend allowed for everyone per UTC day. |
| `OWLY_RATE_PER_MIN`, `OWLY_RATE_PER_DAY` | 120, 2000 | Requests per visitor. |

The limits are counted in memory per function instance, so they slow abuse but are not exact. Set a monthly spend limit in the Anthropic Console as the hard cap.

## Verify the build

```sh
npm test                        # Unit and integration tests
npm run build:web               # TypeScript and production web build
npm run evaluate                # Rewrites local evaluation receipts
node scripts/workflow-run.ts    # Offline workflow checks
npm run demo:check              # Browser acceptance and demo kit; requires Playwright Chromium
```

The browser acceptance checks use controlled model responses, not paid inference. To generate only the upload kit in `dist/owly-demo/`, run `npm run demo:kit`.

For a **live** reader benchmark, run `node scripts/stack-benchmark.mjs` against the hosted site. This costs a few cents. The linked reports describe commands, environments and datasets. Original phone photos for the receipt benchmark are not bundled in Git.

## Repository map

| Directory | Contents |
|---|---|
| [app/](app/) | React and TypeScript interface, document reader, evidence views and comparison rules |
| [scripts/](scripts/) | Live API, model calls, build scripts and evaluation runners |
| [tests/](tests/) | Regression tests and synthetic fixtures |
| [evaluation/](evaluation/) | Benchmark reports, run metadata and reproducible results |
| [samples/](samples/) | Synthetic documents for testing |
| [docs/](docs/) | Product decisions, security notes and development history |

## Design and credits

The [Daylight Owl design](PRODUCT.md) pairs a paper-like workspace with source highlights and text labels for risk and receipt status. Display settings include large text and high contrast. Motion responds to the system preference. The interface uses Geist, Geist Mono and Instrument Serif (SIL OFL), self-hosted through `@fontsource`.

## License

MIT. See [LICENSE](LICENSE).
