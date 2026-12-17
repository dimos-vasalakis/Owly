<p align="center">
  <img src="app/public/plainpaper-icon.svg" alt="PlainPaper owl logo" height="96">
</p>

<h1 align="center">PlainPaper Access</h1>

<p align="center"><b>The owl reads the fine print before you pay.</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/buildathon-Fireworks%20Ultra--fast-ff7a2f" alt="Fireworks Ultra-fast Buildathon">
  <img src="https://img.shields.io/badge/track-Indie-2f6bff" alt="Indie track">
  <img src="https://img.shields.io/badge/languages-EN%20%C2%B7%20ES%20%C2%B7%20%CE%95%CE%9B-555" alt="EN, ES, EL">
  <img src="https://img.shields.io/badge/license-MIT-222" alt="MIT license">
</p>

<p align="center">Public build repository for the <b>Fireworks Ultra-fast Buildathon</b>, Indie track, Open + Closed.</p>

<table>
  <tr>
    <td width="50%"><img src="docs/img/landing.png" alt="PlainPaper landing page: serif headline and glass owls under a moonlit night sky"></td>
    <td width="50%"><img src="docs/img/app.png" alt="PlainPaper app: verdict on the left, the original letter on the right"></td>
  </tr>
  <tr>
    <td align="center">Landing page (<code>/</code>)</td>
    <td align="center">App (<code>/app</code>)</td>
  </tr>
</table>

**Contents:** [Try it](#try-the-two-document-check) | [Single letter](#single-letter-mode) | [Benchmark](#benchmark-naive-llm-vs-plainpaper-v2) | [Run locally](#run-locally) | [Design](#design) | [Repo map](#repository-map) | [Credits](#credits)

**Vet the notice. Check the receipt.** PlainPaper vets confusing official notices for traps (verified deadlines, IBAN checksums, sourced phone checks, prompt-injection blocking, and `EN · ES · ΕΛ` ink-locked reading), compares printed bill and receipt details side by side, and helps you ask the issuer whether a payment was credited. Change the evidence and the old reply is withdrawn immediately.

> **Current build:** V2 notice vetting → **I already paid — check my receipts** (no re-upload) → a stack of up to 5 candidate receipts, read 3 at a time and each compared with the notice on its own → fixed `EN · ES · ΕΛ` verdicts and reasons ([Decision 0005](docs/decisions/0005-v3-parallel-triage-and-unified-flow.md)). Live parallel-vs-sequential timing is not measured yet ([FINAL-SPRINT.md](docs/FINAL-SPRINT.md)).

## Try the two-document check

From the repository root with Node 22.18+ and npm:

```sh
npm --prefix app ci
npm --prefix app run dev -- --port 5188 --strictPort
```

Open `http://localhost:5188/app?sample=en-final-notice-paid` (or pick **Final notice, already paid?** on the home screen). Check the notice, then choose **I already paid — check my receipts**. The same notice carries over. Open **Load sample pair** and choose **Notice A + 4 receipts**: one matches, one is a digit off, one has the right digits in the wrong field, one hides instructions. Flip `EN · ES · ΕΛ` on the stack; the printed digits and the English reply do not change.

Or open `http://localhost:5188/?mode=case`, choose A + B, inspect the payment reference and approve the reply. Swap to C. The last digit changes from 9 to 8; the draft and approval disappear. Restore B and review again. Samples require no key, OCR or model call.

**Live photo demo:** macOS with Vision and the Swift toolchain, web dependencies installed, and a local `.env` containing `FIREWORKS_API_KEY`. Stop the sample server first. Live reads send OCR text to Fireworks and may incur charges. Use fictional pages only. In separate terminals:

```sh
VITE_PLAINPAPER_JUDGE_PHOTO=1 node --env-file=.env scripts/live-server.ts
VITE_PLAINPAPER_JUDGE_PHOTO=1 npm --prefix app run dev -- --port 5188 --strictPort
```

Open `http://127.0.0.1:5188/?mode=case`. Use Paper Lab to generate images or run `node scripts/print-v3-demo-kit.ts --id-collision` with Playwright Chromium installed. Print the sheets from `/tmp/plainpaper-v3-demo-kit`, photograph them and upload A and B, then replace B with C. On this special C, the bill reference really appears, but as the **bank transaction ID**. The payment reference differs. Try `--ref 007582` to change the test value.

**Limits:** One English bill and up to 5 receipts, one page each; use EUR for the demo. Each receipt is compared on its own; receipts are never added together, and two matching receipts block the reply until one is removed. Unsupported fields can require a retake. Matching text cannot authenticate a document or prove settlement. You can copy or print a reviewed request; the app never sends it. Already exported copies cannot be withdrawn. Static builds offer sample comparison, not live photo reading.

**Verify offline:** `npm test`, `npm run build:web`, `node scripts/case-acceptance.mjs` (Chromium; stubbed OCR and model), `node scripts/case-kit-ocr.mjs` (macOS Vision on five rendered sheets with known candidates, no model), `node scripts/case-benchmark.ts --offline --no-write` (24 fixture pairs, **not** a live accuracy measurement). See [evaluation protocol](evaluation/cases/README.md) and [demo pitch](docs/PITCH.md).

## Single-letter mode

Users: seniors, immigrants, low-literacy readers, blind and low-vision users, people with cognitive disabilities, and ordinary people facing official documents written in defensive jargon.

This is not another generic document summarizer. The product must show:

1. what the document is,
2. what it means,
3. exactly what to do next,
4. what evidence supports each extracted fact,
5. what the system cannot verify.

## Benchmark: naive LLM vs PlainPaper V2

38 synthetic letters (English, Spanish, Greek) run live on 2026-12-16 using Fireworks Auto on both sides. Routed models differed. The baseline gets the same text PlainPaper read and one structured prompt. This benchmark does not measure V3 receipt comparison. Full table and every letter: [`evaluation/benchmark/latest.md`](evaluation/benchmark/latest.md).

| | Naive LLM | PlainPaper V2 |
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

Errors are excluded from these rates and listed separately in the report: 2 for the naive LLM (unparseable answers) and 0 for PlainPaper. The two clean letters without a shown deadline print an "If…" line right after the date; PlainPaper defers rather than guess, the same rule it applies to appeal dates.

Reproduce with `node scripts/benchmark.ts --live`, with the live proxy running.

## Why this is not another document summarizer

Three things separate it from every tool that reads your mail for you:

1. **It shows its work.** Tap a deadline, amount, or sender and the exact source line highlights in the original document. You are not trusting a machine's opinion; you are looking at the source.
2. **It says "I don't know."** A blurry or cropped scan (shown with synthetic samples in v1) produces "I cannot confirm the deadline — the bottom of the page is missing. Take another photo, or ask a person." It never invents certainty.
3. **It is built for people who cannot see the screen.** Keyboard-only operation, linear screen-reader output, large-text and high-contrast states, and no meaning carried by color alone.

Under the hood the document is treated as untrusted input: text inside the letter is data, never instructions, and every displayed fact is either anchored to source text or labeled uncertain.

> Most AI explains your documents. This one tells you what to do, shows you why, and tells you when it can't.

Plain-language pitch for judges and demo narration: [`docs/PITCH.md`](docs/PITCH.md).

## Earlier single-letter milestones

**Direction locked:** PlainPaper core plus one scoped action workflow ([decision 0002](docs/decisions/0002-plainpaper-plus-action.md)). `docs/IDEAS.md` remains the comparison record; build issues are active.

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
- Submission deadline: **Dec 21, 2026 07:59 UTC / 09:59 Athens**.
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
11. [Arcy adaptation analysis](docs/research/ARCY-ADAPTATION-ANALYSIS.md)
12. [Hostile-document defenses](docs/SECURITY-HOSTILE-DOCUMENTS.md)
13. [Runtime data path review](docs/DATA-PATH-REVIEW.md)
14. [Fixture pack](samples/FIXTURES.md)
15. [Team workflow](docs/TEAM-WORKFLOW.md)
16. [Execution queue](docs/EXECUTION-QUEUE.md)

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

- Paste text or upload a `.txt` file in the browser. PDF and photo reading is
  **not** in the v1 browser demo; it is proven only by the local macOS intake
  CLI (`evaluation/intake/`) and is roadmap for the product
  ([decision 0003](docs/decisions/0003-v1-text-only-browser-intake.md)).
- English and Greek official/bureaucratic documents.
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
| `app/src/components/landing/` | Landing page (`/`): display lines, glass mascots, benchmark table |
| `app/src/components/design/` | Design primitives: `NocturneGradient` (WebGL night ground), `GlassMascot`, `OwlMark` |
| `app/src/components/WorkspaceNavigation.tsx` | App chrome (`/app`): the floating glass sidebar card with the live owl |
| `app/src/components/` | Intake, result, source letter, export gate and the bill-and-receipt case screens |
| `app/src/avatar-gen/` | Mascot shapes (`gallery/owl.json`, `gallery/receipt.json`) on the vendored `oba` engine |
| `app/src/lib/` | Trust engine: extraction contract, validators, IBAN, injection, case comparison |
| `app/src/workspace.css`, `app/src/landing.css` | Dark-glass theme for the app and the landing page styles |
| `app/src/styles/` | Base tokens and screen styles, including high-contrast and large-text modes |

## Design

Two routes. `/` is the landing page and `/app` is the product. Deep links such as `?sample=` and `?mode=case` always open the app.

- **Ground:** `NocturneGradient` is a WebGL shader: a night sky for a night bird. Ink and indigo drift into a teal haze over domain-warped noise, with plum wisps and a warm moon glow upper right. A faint paper-fibre texture and film grain sit on top. It shows one still frame under reduced motion and pauses when hidden. If WebGL is missing, a CSS gradient stands in.
- **Mascot:** the owl is one silhouette path plus an eye pair (`app/src/avatar-gen/gallery/owl.json`), drawn as live glass by the `oba` avatar engine. Its eyes follow the pointer. In the app sidebar it shows the run: it works while reading, waits when a card needs your eyes, and is blocked on a refusal.
- **Type:** Instrument Serif (upright and italic) for the landing headline and the intake title, Geist Mono for small labels, Geist for everything else. All self-hosted through `@fontsource`. The key phrase wears PlainPaper's yellow highlighter, the same mark the app uses for evidence.
- **Layout:** the landing page has a floating glass nav pill, a flush-left editorial headline with glass mascots between the words, an owl perched in the moonlight, and a torn paper receipt that scrolls through the checks. The app is two floating glass cards: the sidebar (owl, status, checks, a way home) and the main card.
- **Accessibility:** high-contrast mode drops the gradient and glass for pure black and white. The letter always stays on white paper. Text colours on glass are solid, not alpha. axe reports 0 violations on the landing page (desktop, phone, high contrast) and on every screen in `scripts/a11y-audit.mjs`.

## Credits

- Inspired by [Arcy](https://github.com/trusebass/Arcy-ArcticHack26) (ArcticHack26): an animated gradient ground, glass mascots, big display type and a glass app shell. PlainPaper's take is its own: a night palette with a moon, an owl, an editorial serif, the highlighter and the receipt. The landing page, gradient shader and app shell are new code.
- Glass mascots: open-bot-avatar (`oba`) by Dominik Scholz, MIT, vendored in `app/src/avatar-gen/oba/` with its LICENSE.
- Fonts: Geist, Geist Mono and Instrument Serif via `@fontsource`.

## License

MIT. See [LICENSE](LICENSE).
