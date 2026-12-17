# HackerSquad submission draft (issue #14)

Status: **draft for owner review. Do not paste into HackerSquad until Nikolas approves.**
Every claim below links to evidence. Anything not yet evidenced is marked.

> **Demo cut:** [bill and receipt](PITCH.md). No automatic payment or filing.

## Required form fields (from the HackerSquad builder guide)

- [ ] Project name
- [ ] Description
- [ ] Repository link
- [ ] Technologies used
- [ ] Team roster complete
- [ ] Video demo recorded and saved in the project form
- [ ] **Submitted for judging** (a saved draft is not a submission) and shown as submitted
- Track/category: Indie, Open + Closed. Confirm against the team's actual registration.

## Video rules (sourced)

- **Event requirement:** explain the problem, run the project on screen with a
  real input, show a specific way Nexus was used, and end with “My favorite
  feature about Fireworks Nexus is…” plus a concrete example from the build.
- **Human narration required:** no AI voiceover. Recheck the submission guide before recording.
- **Open question:** whether synthetic documents count as “real input.”

## Project name

PlainPaper Access

## Tagline (≤ 1 line)

PlainPaper checks a receipt against a bill, shows where the details differ and drafts a reply only while the evidence supports it.

## Description

**Problem.** A final notice arrives after a transfer. The receipt has the right amount and even the right digits. But are they the payment reference, or just the bank's transaction ID?

**What we built.** Compare two photos, inspect the original lines and review a request asking whether the payment was credited. Replacing a page withdraws the draft and approval immediately. Only the issuer can confirm the balance.

**How it works.** Local Vision OCR reads the images. Fireworks runs extraction and a second check in parallel. Local rules validate labelled values, compare dates, amount, currency, parties, transfer status and payment reference, then assemble a cited request from approved sentence templates.

**Accessibility.** Keyboard-only flow, visible focus, semantic headings,
live announcements, high-contrast and large-text modes, no color-only
meaning. Designed for accessibility; not yet validated with disabled users.

**Nexus — complete before submitting.** Name the actual coding agent and registered model option, one concrete task, the resulting change and how it was tested. Separate coding-agent evidence from runtime inference.

## Technologies

TypeScript, React 19, Vite, Node.js (native TS), Fireworks AI / Nexus, macOS Vision, node:test.

## Links

- Repository: https://github.com/dimos-vasalakis/PlainPaper-hackathon
- Demo video: _pending recording_ (see `docs/PITCH.md`)

## Evidence index

Only the comparison row below tests the V3 case flow. Earlier reader and CLI evidence is not a live comparison result. Add the scoped #11 report and #12 reproduction notes before claiming live metrics.

| Claim | Evidence | Type |
| --- | --- | --- |
| Comparison, stale approvals and export checks | `tests/case-integration.test.ts`, `scripts/case-acceptance.mjs` | stubbed OCR and models |
| Live extraction via Nexus | `evaluation/nexus/matrix-live.md` and `matrix-live.jsonl` (five synthetic CLI cases) | live CLI |
| Labeled live reading in the browser | `docs/LIVE-RUNTIME.md`; synthetic browser cue run in `docs/DEMO-REHEARSAL.md` | unit + stub + live rehearsal |
| Evidence must match the letter | `src/web/src/lib/verify.ts`, `tests/validators.test.ts` | unit |
| Safe refusals (cropped, blurry, conflicting, empty, malformed) | `evaluation/results/latest.md` | mock |
| Prompt-injection defense | `docs/SECURITY-HOSTILE-DOCUMENTS.md`, evaluation results | unit + mock |
| Malformed model output rejected | `npm run evaluate` (`Malformed output` check) and `tests/live.test.ts` | mock + unit |
| Accessibility | `docs/ACCESSIBILITY-TEST-NOTES.md` and `evaluation/a11y/`; V3 screen-reader pass _pending #10_ | automated + manual keyboard |
| Privacy / data path | `docs/LIVE-RUNTIME.md` (current live browser path); `docs/DATA-PATH-REVIEW.md` (historical sample-only review) | review |
| Fixtures are synthetic | `samples/FIXTURES.md` | review |
| Cost, routing, and latency to response headers | `evaluation/nexus/matrix-live.md`; small synthetic CLI sample only | live CLI |
| Per-builder Nexus usage | _pending #8_ | owner-private |

## Do not claim

- Live photo reading in the static build, browser PDF intake, or live V3 results from a stubbed run.
- "Validated by blind users" or any disabled-user testing.
- Cost or latency numbers beyond the committed receipts.
- That it works on any document, or gives legal/financial advice.
- Automatic submission, payment, or filing.

## Material AI assistance disclosure

The rules ask teams to disclose material AI assistance. Suggested text:

> This project was built with AI coding agents connected to Fireworks Nexus.
> All product claims are backed by committed tests and receipts, and every
> builder can explain the implementation.
