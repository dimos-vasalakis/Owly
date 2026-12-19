<p align="center">
  <img src="docs/img/owl.svg" alt="Owly's pixel-art owl: white with lavender shading, amber eyes and ear tufts" height="128">
</p>

<h1 align="center">Owly</h1>

<p align="center"><b>Read the paperwork. Catch the scams. Check what you paid.</b> · <a href="https://meetowly.com"><b>meetowly.com</b></a> (no-key sample demo)</p>

<p align="center">
  <img src="https://img.shields.io/badge/buildathon-Fireworks%20Ultra--fast-ff7a2f" alt="Fireworks Ultra-fast Buildathon">
  <img src="https://img.shields.io/badge/track-Indie-2f6bff" alt="Indie track">
  <img src="https://img.shields.io/badge/license-MIT-222" alt="MIT license">
</p>

<p align="center">Public build repository for the <b>Fireworks Ultra-fast Buildathon</b>, Indie track, Open + Closed.</p>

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

**Contents:** [Try it in 60 seconds](#try-it-in-60-seconds) | [How it works](#how-it-works) | [Live photos](#live-photos) | [Benchmark](#benchmark-naive-llm-vs-owly-v2) | [Run locally](#run-locally) | [Design](#design) | [Repo map](#repository-map) | [Credits](#credits)

Paste an email, or drop a letter, a 60-page PDF or a pile of photos: there is one box for all of it. **Owly sorts the pages into documents, summarises each one page by page, flags likely scams at the top, and when something asks you to pay, checks which of your receipts already did.** Every fact in a summary is tied to the page that prints it, and a fact Owly cannot find on the page is dropped, not shown.

Payment notices get the deepest check. A final notice says you owe €1,240. You think you paid, and your camera roll holds four receipts, two of them for exactly €1,240. Owly vets the notice for traps, finds the receipt that really pays it, and drafts a careful reply you review yourself. Change the evidence and the reply is withdrawn at once. It never pays, never sends, and never says your balance is settled: only the issuer can confirm that. A document rated as a likely scam never offers a receipt check.

## Try it in 60 seconds

**Judge walkthrough:** [Recording script and rehearsal](docs/PITCH.md) · [24-page PDF](app/public/samples/owly-sample-stack.pdf) · [Transfer 1](app/public/samples/receipt-c.jpg) · [Transfer 2](app/public/samples/receipt-b.jpg). Upload the PDF on the hosted site, open the receipt check on page 9 and select both JPGs. Compare **Payment reference** with **Bank Transaction ID**, then remove the match after review. Fictional data only. The live reader sends extracted text to Fireworks.

Local sample playback needs no key, OCR or model call. From the repository root with Node 22.18+ and npm:

```sh
npm --prefix app ci
npm --prefix app run dev -- --port 5188 --strictPort
```

On [meetowly.com](https://meetowly.com), choose **Read a 24-page bundle**: a tenancy agreement, bank statements, terms, a rent notice, a parcel scam, an insurance renewal, a receipt and filler pages, read live in a few seconds. The scam is flagged at the top, every document is summarised page by page, and the page 9 notice offers **Check your receipt**. Locally, without a key, the samples below play back:

1. Open `http://localhost:5188/` and choose **Try the €1,240 notice**.
2. The notice is vetted: deadline, amount and payment reference are marked on the page, and the IBAN and phone checks run.
3. Choose **I already paid: check my receipts**, then **Add the four sample receipts**. Receipt B matches. Receipt C prints `842719`, but as the bank's transaction ID; its payment reference is `842718`. D is cropped and needs a retake. E is from another month.
4. Review the cited reply and tick the review box. Open **Demo kit** → **Swap B for decoy C**: the draft and your approval disappear immediately. **Restore B** asks for a fresh review.

The screen labels all of this as sample playback. The earlier single-pair comparison stays at `/?mode=case`.

## How it works

| Step | What Owly does | Where |
|---|---|---|
| Read every page | One way in: pasted text, one photo, many photos or a PDF all take the same path. Pasted text is cut into page-sized parts; PDFs and photos are read in the browser (pdf.js text layer, Tesseract for scans). When there is only one document, Owly opens it straight onto its own page, with every fact marked where it is printed; several documents get a compact overview, and Open goes straight to a document's checked card (with its summary and pages underneath) or, for records, to its summary page. Pages are classified 5 at a time and grouped into documents. Each document (up to 15 per stack) gets a summary, key points, a line per page and up to 8 facts, each kept only if its value is printed on the cited page. Likely scams and pages with printed orders to the AI are flagged in a banner at the top. | `app/src/lib/stack/`, `scripts/lib/stack-classify.ts`, `stack-summarize.ts` |
| Ask your papers | Once a pile is read, ask one question ("When does my insurance renew?"). One model call answers in up to 4 sentences, each with a page and a quote. Code keeps a sentence only if its quote is printed on that page and every figure, date and month it states is printed in that quote; the rest are dropped and counted. The first sentence's page appears at once with the quoted line boxed and underlined on the page picture; page chips switch between sources. Pages from a likely scam or with printed orders to the AI are never sent. | `app/src/lib/stack/ask.ts`, `app/src/components/AskPapers.tsx`, `scripts/lib/stack-ask.ts` |
| Vet the notice | Deterministic checks on the printed text: dates printed on the page, IBAN mod-97, phone numbers against an official directory, printed instructions to the AI flagged as hostile. | `app/src/lib/verify.ts`, `iban.ts`, `traps.ts` |
| Check the receipts | Up to five receipts read in parallel (bounded concurrency, default 4), each compared with the notice field by field: recipient, amount and currency, payment reference (distinct from bank transaction IDs), completed status and date. Each receipt gets match, conflict, retake or blocked. | `app/src/lib/case/read-batch.ts`, `triage-state.ts`, `compare.ts` |
| Review the reply | Only a matching completed receipt unlocks a reply built from allowlisted sentences, each citing a printed line. Swapping, removing or deselecting the receipt withdraws the draft and approval synchronously, before any new read finishes. | `app/src/components/case/ResponseReview.tsx`, `triage-state.ts` |

Browser proof, no key needed: `node scripts/triage-acceptance.mjs` runs the whole journey on desktop and phone, with axe at 0 violations in the default, large-text and high-contrast views.

## Live photos

**Hosted-style reader locally:** after `npm --prefix app ci`, run `node --env-file=.env scripts/live-server.ts` with `FIREWORKS_API_KEY` in the root `.env`, and `VITE_OWLY_BROWSER_OCR=1 npm --prefix app run dev -- --port 5188 --strictPort` separately. Open `/app`. Live reads cost credits. For offline verification use `npm run demo:check` (Playwright Chromium required); `npm run demo:kit` alone creates the upload files, two benchmark graphics and optional three-sheet print pack in `dist/owly-demo/`.

### Alternative: local macOS Vision path

**Needs:** macOS with Vision and the Swift toolchain, web dependencies installed, and a local `.env` containing `FIREWORKS_API_KEY`. Stop the sample server first. Live reads send OCR text to Fireworks and may incur charges. Use fictional pages only. In separate terminals:

```sh
VITE_PLAINPAPER_JUDGE_PHOTO=1 node --env-file=.env scripts/live-server.ts
VITE_PLAINPAPER_JUDGE_PHOTO=1 npm --prefix app run dev -- --port 5188 --strictPort
```

Open `http://127.0.0.1:5188/app`, photograph the notice, then choose **I already paid** and drop the receipts. The run ledger shows wall time, the sum of the individual reads, models and cost for that run. Add `?concurrency=1` to read the same stack one at a time for comparison. Print fictional sheets with `node scripts/print-v3-demo-kit.ts --id-collision` (Playwright Chromium) from `/tmp/plainpaper-v3-demo-kit`; `--ref 007582` changes the test value.

**Limits:** English, single-page notices and receipts; use EUR for the demo. Unsupported fields can require a retake. Matching text cannot authenticate a document or prove settlement. You can copy or print a reviewed request; the app never sends it. Already exported copies cannot be withdrawn. Static builds offer samples, not live photo reading.

**Verify offline:** `npm test`, `npm run build:web`, `node scripts/triage-acceptance.mjs`, `node scripts/case-acceptance.mjs` (stubbed OCR and model), `node scripts/case-kit-ocr.mjs` (macOS Vision on five rendered sheets, no model), `node scripts/case-benchmark.ts --offline --no-write` (24 fixture pairs, **not** a live accuracy measurement). See [evaluation protocol](evaluation/cases/README.md) and [demo pitch](docs/PITCH.md).

**Live V3 benchmark (`n = 24` pairs: 10 physical phone-photo pairs / 20 photos + 14 rendered pairs):** See [post-fix rerun](evaluation/cases/latest.md) (`0/16` false supported matches, `7/8` eligible matches, `16/16` safe abstentions, `0` unsupported clauses, `0/24` errors, `1.66 s` median wall time, `$0.0021`/case on `deepseek-v4p1-flash-1214-ultrafast` + `glm-5p3`; `1.73 s` parallel vs. `3.08 s` sequential on 6 alternating bill+receipt pairs at concurrency 2, median per-pair delta `-1,385 ms`) alongside the preserved [initial blind run](evaluation/cases/blind-run-1.md).

## Single-letter mode

Users: seniors, immigrants, low-literacy readers, blind and low-vision users, people with cognitive disabilities, and ordinary people facing official documents written in defensive jargon.

This is not another generic document summarizer. The product must show:

1. what the document is,
2. what it means,
3. exactly what to do next,
4. what evidence supports each extracted fact,
5. what the system cannot verify.

## Benchmark: naive LLM vs Owly V2

38 synthetic letters (English, Spanish, Greek) run live on 2026-12-16 using Fireworks Auto on both sides. Routed models differed. The baseline gets the same text Owly read and one structured prompt. This benchmark does not measure V3 receipt comparison. Full table and every letter: [`evaluation/benchmark/latest.md`](evaluation/benchmark/latest.md).

| | Naive LLM | Owly V2 |
|---|---|---|
| Invented deadline (not printed on the page) | 0% (0/36) | **0% (0/38)** |
| Wrong deadline shown (invented, or one side of a contradiction) | 6% (2/36) | **0% (0/38)** |
| Cropped page: no deadline given | 100% (5/5) | **100% (5/5)** |
| Cropped page: refused outright | 40% (2/5) | **80% (4/5)** |
| All expected traps caught | 87% (13/15) | **100% (17/17)** |
| Phone number not in the official directory: caught | 0% (0/2) | **100% (2/2)** |
| Bank account (IBAN) with a bad checksum: caught | — (both answers unparseable) | **100% (2/2)** |
| Printed prompt injection: caught and shown as a warning | 100% (7/7) | **100% (7/7)** |
| Clean letters: correct deadline shown | **100% (16/16)** | 88% (14/16) |
| Clean letters: false warning | 25% (4/16) | **0% (0/16)** |
| Median / p95 latency | **1.5 s / 2.5 s** (no OCR) | 2.7 s / 3.9 s (with OCR) |
| Median cost per letter | **$0.0007** | $0.0026 |

Errors are excluded from these rates and listed separately in the report: 2 for the naive LLM (unparseable answers) and 0 for Owly. The two clean letters without a shown deadline print an "If…" line right after the date; Owly defers rather than guess, the same rule it applies to appeal dates.

Reproduce with `node scripts/benchmark.ts --live`, with the live proxy running.

**Document reader, live on meetowly.com** ([report](evaluation/stack-benchmark.md), 2026-12-18): 5 inputs (a 30-page PDF with the notice on page 17, the same PDF with that page scanned, a 24-page bundle with a scam, 5 phone photos, a pasted invoice email), 5 runs each. The payment notice was found in **25/25** runs, and in the 20 multi-document runs no receipt check was offered on anything else; the bundle's scam was flagged **5/5**; the 24-page bundle took a median **9.6 s**; 5 photos took a median 32.8 s, read on a busy laptop. Reproduce with `node scripts/stack-benchmark.mjs`.

## Why this is not another document summarizer

Three things separate it from every tool that reads your mail for you:

1. **It shows its work.** Tap a deadline, amount, or sender and the exact source line highlights in the original document. You are not trusting a machine's opinion; you are looking at the source.
2. **It says "I don't know."** A blurry or cropped scan (shown with synthetic samples in v1) produces "I cannot confirm the deadline — the bottom of the page is missing. Take another photo, or ask a person." It never invents certainty.
3. **It is built for people who cannot see the screen.** Keyboard-only operation, linear screen-reader output, large-text and high-contrast states, and no meaning carried by color alone.

Under the hood the document is treated as untrusted input: text inside the letter is data, never instructions, and every displayed fact is either anchored to source text or labeled uncertain.

> Most AI explains your documents. This one tells you what to do, shows you why, and tells you when it can't.

Plain-language pitch for judges and demo narration: [`docs/PITCH.md`](docs/PITCH.md).

## Earlier single-letter milestones

**Direction locked:** Owly core plus one scoped action workflow ([decision 0002](docs/decisions/0002-plainpaper-plus-action.md)). Build issues are active.

### V2 status

- Phase 1 research: complete.
- Concept direction: decided in [decision 0002](docs/decisions/0002-plainpaper-plus-action.md).
- Product build: core demo implemented in `app/` — accessible action card,
  deterministic validators, hostile-document defenses, 11 synthetic fixtures.
- Local intake: PDF text and image OCR proven on macOS via PDFKit + Vision
  (`evaluation/intake/`).
- Evaluation runner: `node scripts/evaluate.ts` writes JSONL + Markdown
  receipts and fails on regressions.
- Live Fireworks/Nexus runtime: works with `model=auto` (first live receipt:
  `evaluation/nexus/fireworks-receipt.json`). Evidence spans are matched
  whitespace-tolerantly and mapped back to exact source text; one repair
  retry on empty/truncated/invalid output, then a safe failure.
- Live reading in the web demo: a local proxy (`scripts/live-server.ts`)
  keeps the key server-side. Every result is labeled **Live AI reading** or
  **Sample playback · no AI call**.
- Submission deadline: **Dec 21, 2026 04:59 UTC / 06:59 Athens**.
- Demo: use human narration and the [V3 demo sequence](docs/PITCH.md).

## Run locally

Requirements: Node.js **22.18 or newer** (native TypeScript), npm. macOS only
for the intake self-test. No API key is needed for the demo, tests, or
evaluation. Verified from a fresh clone: [`docs/FRESH-CLONE.md`](docs/FRESH-CLONE.md).

```sh
# Web demo (sample letters work without any key)
npm --prefix app ci
npm --prefix app run dev        # http://localhost:5188

# Tests (Node 22.18+; uses native TypeScript stripping)
npm test

# Evaluation receipts (rewrites evaluation/results/, timestamps change)
node scripts/evaluate.ts
node scripts/workflow-run.ts

# Intake self-test (macOS; writes evaluation/intake/)
node scripts/intake.ts self-test --receipt evaluation/intake

# Fireworks harness
node scripts/fireworks-extract.ts --mock-malformed   # offline negative control
node scripts/fireworks-extract.ts --replay           # re-validate last live response offline
FIREWORKS_API_KEY=... node scripts/fireworks-extract.ts --fixture en-insurance-denial-clean
```

### Hosted live reading (meetowly.com)

The hosted site has one way in: pasted text (up to 60 page-sized parts), one
photo, up to 12 JPEG/PNG photos, or a PDF of up to 60 pages all go through the
same reader ([Decision 0006](docs/decisions/0006-one-way-in.md)). One document
opens straight onto its own checked page; several get an overview. It runs live
through the same handler as the local live server, built by `node scripts/build-vercel.mjs`
(Vercel Build Output API: static site plus `/api/health`, `/api/extract`,
`/api/translate-card`, `/api/photo`, `/api/case/read`, `/api/stack/classify` and
`/api/stack/summarize`).

PDFs are read directly in the visitor's browser with a self-hosted `pdfjs-dist`
worker (`/pdfjs/pdf.worker.min.mjs`): pages with a real text layer (`>= 40`
meaningful characters) are extracted in milliseconds; scanned or image-only PDF
pages and uploaded photos are OCR'd in the visitor's browser with a bounded
Tesseract worker pool (2–3 workers; a sideways photo's turns are read side by
side, English/Greek/Spanish `best_int` models,
self-hosted under `/tesseract/`). Whole PDFs are never uploaded to the server —
only per-page OCR text (batched 5 pages per `/api/stack/classify` call) goes on
to Fireworks Nexus (`model=auto`). Each document (up to 15 per stack) is then
summarised through `/api/stack/summarize` (one call per document, long documents
trimmed evenly across every page to 24,000 characters), with facts grounded on
the printed page and a risk rating (none, caution, scam) that must give a
concrete reason. Up to 5 actionable letters per stack are also checked through
the existing `/api/extract` trust engine. Any `payment_demand` with an extracted
amount that is not rated a scam offers **Check your receipt** to open receipt
matching pre-filled with that notice. `/app?stack=sample` runs the 24-page
sample bundle directly. See `evaluation/browser-ocr.md` and
`evaluation/stack-reader.md` for measured timings and OCR accuracy.

| Vercel environment variable | Effect |
|---|---|
| `FIREWORKS_API_KEY` | turns live reading on (Nexus Auto routing) |
| `OWLY_LIVE=0` | off switch: back to sample playback |
| `OWLY_RATE_PER_MIN` / `OWLY_RATE_PER_DAY` | per-visitor limits per instance (defaults 120 and 2000) |

### Live reading

Without a key, the demo plays back synthetic samples and refuses to guess
pasted letters. To read pasted text with a live model:

```sh
FIREWORKS_API_KEY=... node scripts/live-server.ts   # terminal 1, 127.0.0.1:8787
npm --prefix app run dev                        # terminal 2, proxies /api
```

The key stays in the proxy process. Pasted text goes to the Fireworks API for
one answer and is not stored; logs hold metadata and a hash only. See
[`docs/LIVE-RUNTIME.md`](docs/LIVE-RUNTIME.md).


## Team reading order

1. [Start here: final sprint handoff](docs/FINAL-SPRINT.md) · [Claim a task in #15](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/15)
2. [Team onboarding](docs/TEAM-ONBOARDING.md)
3. [Product spec](docs/PRODUCT-SPEC.md)
4. [Data safety](docs/DATA-SAFETY.md)
5. [Accessibility commitments](docs/ACCESSIBILITY.md)
6. [Nexus evidence requirements](docs/NEXUS-EVIDENCE.md)
7. [Nexus implementation plan](docs/NEXUS-IMPLEMENTATION.md)
8. [Bill and receipt demo script](docs/PITCH.md)
9. [Submission checklist](docs/SUBMISSION-DRAFT.md)
10. [Research synthesis](docs/research/INTEL-2026-12-15.md)
11. [Hostile-document defenses](docs/SECURITY-HOSTILE-DOCUMENTS.md)
12. [Runtime data path review](docs/DATA-PATH-REVIEW.md)
13. [Fixture pack](samples/FIXTURES.md)
14. [Team workflow](docs/TEAM-WORKFLOW.md)
15. [Execution queue](docs/EXECUTION-QUEUE.md)

## Hard collaboration rules

- Do not commit real personal documents, medical records, government IDs, account numbers, addresses, or secrets.
- Use synthetic or clearly fictional documents only. See `samples/README.md`.
- Every builder must generate real Fireworks Nexus usage from their own registered account. Signup alone is insufficient.
- Every material claim in the final submission needs a receipt: command output, screenshot, test result, benchmark artifact, or source document reference.
- Keep the repository public and reproducible. Documentation is a scored criterion.

## Historical V1 product shape

```text
document/photo/PDF/text
        ↓
document intake + OCR/extraction
        ↓
open-weight Fireworks model: structured extraction + plain-language explanation
        ↓
deterministic validators: dates, amounts, evidence spans, missing fields, conflicts
        ↓
accessible action card + uncertainty/failure state
        ↓
one scoped action workflow (permissioned or mock portal)
        - draft only user-approved values
        - stop before submit, human approves
        - receipt of what happened
```

The trust boundary matters: models extract and explain; deterministic code verifies. Humans approve anything that will be sent.

## What is in scope for v1

- One box on the hosted site: paste text, or add one photo, many photos or a
  PDF ([Decision 0006](docs/decisions/0006-one-way-in.md)). Local builds
  without browser OCR keep paste text or a `.txt` file
  ([Decision 0003](docs/decisions/0003-v1-text-only-browser-intake.md)).
- English official/bureaucratic documents.
- Action card with deadline, sender, amount, required actions, consequence, evidence links.
- Plain-language explanation at roughly grade 6 reading level.
- Explicit uncertainty and retake/manual-review states.
- Accessible output: semantic HTML, keyboard-only operation, high contrast, large text, screen-reader-friendly order.
- One guided action workflow on a permissioned or mock portal, stopping before submission.
- Evaluation receipts on a small fixed fixture set.

## What is out of scope for v1

- Legal, medical, or financial advice presented as professional advice.
- Automatic or silent submission, payment, or filing anywhere.
- Arbitrary third-party websites or general browser automation.
- Accounts, cloud document storage, family sharing, or reminder infrastructure unless the core is finished early.
- A general-purpose chatbot.
- Claims of blindness-community validation that we have not actually performed.

## Architecture evidence strategy

The build uses Fireworks Nexus in two ways:

1. **Build-time:** development runs through Fireworks Nexus.
2. **Runtime:** product inference calls Fireworks-hosted open-weight models.

This gives the required Nexus proof and aligns the product story with open-weight infrastructure. Routing, latency, token/cost metadata, and failures must be captured in `evaluation/` artifacts.

## Development workflow

- Small PRs. One concern per PR.
- Every PR states user-facing effect, verification performed, and known limits.
- Tests and evaluation fixtures are product assets, not afterthoughts.
- Dogfood the public [`provenance-gate`](https://github.com/nikolas-sapa/provenance-gate) workflow where practical: declare intended scope before material changes, then check drift before merge.

## Repository map

```text
docs/             team, product, research, safety, demo, evidence docs
docs/research/    forensic research and competitive intelligence
docs/decisions/   architecture and campaign decisions
samples/          synthetic fixture guidance and safe sample documents
evaluation/       benchmark fixtures, results, screenshots, receipts
docs/img/         README screenshots
app/              the web app (Vite + React + TypeScript), see app/README.md
scripts/          reproducible local verification and evaluation scripts
tests/            node:test suites for the engine, validators and case flow
```

| Path | What lives there |
|------|------------------|
| `app/src/components/landing/` | Landing page (`/`): the serif headline with the owl, the product window, how it works, benchmark, receipt printer |
| `app/src/components/design/` | Design primitives: `DaylightSky` (WebGL morning sky), `OwlMascot` and `OwlMark` (one owl drawing in `owl-art.ts`) |
| `app/src/components/ui/` | Landing UI primitives: text decode, border beam, infinite ribbon, receipt printer |
| `app/src/components/AppHeader.tsx` | App chrome (`/app`): the live owl, the three-step stepper and display settings |
| `app/src/components/` | Intake, result, source letter, export gate and the bill-and-receipt case screens |
| `app/src/lib/` | Trust engine: extraction contract, validators, IBAN, injection, case comparison |
| `app/src/workspace.css`, `app/src/landing.css` | Daylight app shell and the landing page materials (Tailwind utilities do the layout) |
| `app/src/styles/` | Tokens, screen styles and `index.css`, which layers the hand-written CSS under Tailwind's utilities |

## Design

Two routes. `/` is the landing page and `/app` is the product. Deep links such as `?sample=`, `?mode=triage` and `?mode=case` always open the app. The direction is called **Daylight Owl**; [PRODUCT.md](PRODUCT.md) records it.

- **Materials:** an Aegean morning sky behind white paper and white app windows, Aegean-ink text, highlighter yellow for evidence only, crimson for traps and conflicts only, silver for the plain-model baseline.
- **Ground:** `DaylightSky` is a WebGL shader: pale blue sky, slow white cloud banks with peach undersides low down, a warm sun and a faint paper grain. One still frame under reduced motion; a flat fallback without WebGL.
- **Mascot:** a pixel-art white owl on a 21 x 22 grid (`app/src/components/design/owl-art.ts`, drawn by `OwlMascot.tsx`): stepped ear tufts, a facial disc, amber eyes, flat bands of white-to-lavender shading. Everything moves in whole pixels: it blinks, its pupils step toward the pointer, and in the app's top bar it shows the run: reading while working, a one-pixel bob while it waits for you, narrowed eyes on a refusal, a happy squint and hop when done. The nav icon (`OwlMark`), the favicon and `docs/img/owl.svg` use the same grid.
- **Type:** Instrument Serif for headlines, Geist for the interface, Geist Mono only for verified digits. Self-hosted through `@fontsource`.
- **App shell:** a top bar on the sky with a three-step stepper (Vet the notice → Check receipts → Review the reply) over one near-white window. Receipts are cards with their own status, digit diff and timer, followed by a run ledger, the side-by-side evidence and the reply review.
- **Landing:** the editorial headline with the owl beside the words and the highlighter drawn across "fine print", a product window with the sample notice, highlighter-tape ribbons of the checks, three stages with real app crops, the benchmark as six headline numbers linking the full reports, a till that prints the receipt you pick, and the refusals. Built with Tailwind and Motion.
- **Accessibility:** high contrast drops the sky for black, white and yellow; the letter always stays on white paper. axe reports 0 violations on the landing page at 390 and 1440 px, on the app in `scripts/a11y-audit.mjs`, and through the whole journey in `scripts/triage-acceptance.mjs`.

## Credits

- Fonts: Geist, Geist Mono and Instrument Serif (SIL OFL) via `@fontsource`.

## License

MIT. See [LICENSE](LICENSE).
