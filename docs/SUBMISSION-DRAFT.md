# HackerSquad submission draft (issue #31)

Status: **draft for owner review. Do not paste into HackerSquad until Nikolas approves.**
Every claim below links to evidence. Anything not yet evidenced is marked.

> **Demo cut:** card-only until the owner records a KEEP decision in #28.
> See [`DEMO-REHEARSAL.md`](DEMO-REHEARSAL.md) for recording checks and known limits.

## Required form fields (from the HackerSquad builder guide)

- [ ] Project name
- [ ] Description
- [ ] Repository link
- [ ] Technologies used
- [ ] Team roster complete
- [ ] Video demo recorded and saved in the project form
- [ ] **Submitted for judging** (a saved draft is not a submission) and shown as submitted
- Track/category: Indie track, open-weight-only (decision 0001). Confirm where the form records this.

## Video rules (sourced)

- **Event requirement:** explain the problem, run the project on screen with a
  real input, show a specific way Nexus was used, and end with “My favorite
  feature about Fireworks Nexus is…” plus a concrete example from the build.
- **Pending:** video length, presenter rules, languages, and captions. Recheck
  before recording.
- **Team choice:** human-recorded, no AI-generated video/voice. The event does
  not require this; see `docs/research/VIDEO-REQUIREMENTS-2026-12-15.md`.
- **Open question:** whether synthetic documents count as “real input.”

## Project name

PlainPaper Access

## Tagline (≤ 1 line)

Official letters turned into a checked action card: what it is, what to do, by when — and what it can't confirm.

## Description

**Problem.** Insurance denials, tax notices, and benefit letters decide whether
someone loses money or a right to appeal. They are written in defensive
jargon. The people who can least afford a misreading — older people,
second-language readers, low-vision and low-literacy readers — get the least
help. Generic AI summaries make it worse: they sound certain even when the
deadline was cut off the page.

**What we built.** Paste the letter’s text or upload a `.txt` file. PlainPaper
returns one action card: what the letter is, how urgent it is, the deadline,
the amount, the sender, and what to do next. The card links verified facts to
source text and marks uncertainty. The demo’s cropped-letter sample shows
what happens when a deadline cannot be confirmed.

**How it works.** An open-weight model on Fireworks (Nexus `model=auto`)
extracts and explains. Deterministic code — not the model — verifies: every
evidence quote must appear in the letter, dates and amounts are parsed and
cross-checked, conflicting deadlines are flagged, and prompt-injection lines
are detected and shown, never obeyed. Only verified facts are labeled
verified.

**Accessibility.** Keyboard-only flow, visible focus, semantic headings,
live announcements, high-contrast and large-text modes, no color-only
meaning. Designed for accessibility; not yet validated with disabled users.

**Nexus.** Built with coding agents connected to Nexus; the runtime calls
Fireworks through Nexus Auto routing. Receipts record routed model, latency,
tokens, and cost.

## Technologies

TypeScript, React 19, Vite, Node.js (native TS), Fireworks AI / Nexus (open-weight models via `model=auto`), macOS PDFKit + Vision (local intake CLI), node:test.

## Links

- Repository: https://github.com/nikolas-sapa/plainpaper
- Demo video: _pending recording_ (see `docs/DEMO-SCRIPT.md`)

## Evidence index

| Claim | Evidence | Type |
| --- | --- | --- |
| Live extraction via Nexus | `evaluation/nexus/matrix-live.md` and `matrix-live.jsonl` (five synthetic CLI cases) | live CLI |
| Labeled live reading in the browser | `docs/LIVE-RUNTIME.md`; synthetic browser cue run in `docs/DEMO-REHEARSAL.md` | unit + stub + live rehearsal |
| Evidence must match the letter | `src/web/src/lib/verify.ts`, `tests/validators.test.ts` | unit |
| Safe refusals (cropped, blurry, conflicting, empty, malformed) | `evaluation/results/latest.md` | mock |
| Prompt-injection defense | `docs/SECURITY-HOSTILE-DOCUMENTS.md`, evaluation results | unit + mock |
| Malformed model output rejected | `npm run evaluate` (`Malformed output` check) and `tests/live.test.ts` | mock + unit |
| Accessibility | `docs/ACCESSIBILITY-TEST-NOTES.md` and `evaluation/a11y/`; real screen-reader pass _pending #27_ | automated + manual keyboard |
| Privacy / data path | `docs/LIVE-RUNTIME.md` (current live browser path); `docs/DATA-PATH-REVIEW.md` (historical sample-only review) | review |
| Fixtures are synthetic | `samples/FIXTURES.md` | review |
| Cost, routing, and latency to response headers | `evaluation/nexus/matrix-live.md`; small synthetic CLI sample only | live CLI |
| Per-builder Nexus usage | _pending #25_ | owner-private |

## Do not claim

- Photo or PDF reading in the demo (decision 0003).
- "Validated by blind users" or any disabled-user testing.
- Cost or latency numbers beyond the committed receipts.
- That it works on any document, or gives legal/financial advice.
- Automatic submission, payment, or filing.

## Material AI assistance disclosure

The rules ask teams to disclose material AI assistance. Suggested text:

> This project was built with AI coding agents connected to Fireworks Nexus.
> All product claims are backed by committed tests and receipts, and every
> builder can explain the implementation.
