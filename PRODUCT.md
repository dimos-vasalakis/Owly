# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary for this design phase: hackathon judges and viewers of a ~2-minute recorded demo video. They must grasp the letter-to-action-card moment and the evidence link at a glance on screen (confirmed 2026-12-15).

Underlying product audience (from docs/PRODUCT-SPEC.md): seniors and caregivers handling official mail, second-language readers, low-literacy readers, blind and low-vision users, and people with cognitive fatigue facing insurance, tax, hospital, utility, rental, school, or government letters. The UI must stay genuinely usable for them.

## Product Purpose

PlainPaper turns an official letter into a verified action card: what it is, whether it needs action, exact next steps, deadline and consequence, amount and sender, the source line behind every fact, and anything it could not verify. Success: a person knows what to do and by when, and can see why the card says so.

Optional second half: one guided, policy-gated action workflow (drafting an appeal on a practice form) that explains each field, fills only approved values, stops before submission, and produces a receipt.

## Positioning

Not a summarizer. Every fact on the card is checked by deterministic code against the original text and linked to its line; anything unverifiable is labelled, never guessed. Damaged, contradictory, or hostile letters produce a safe refusal instead of a confident card.

## Operating Context

Pasted text or .txt files in this build; PDF and photo intake are proven separately in `evaluation/intake/`. Synthetic sample letters (English and Greek) drive the demo, grouped as complete cards, safe refusals, and hostile documents. Runtime model: Fireworks-hosted open-weight models.

## Capabilities and Constraints

- Output contract in `docs/CONTRACT.md`; `unknown` must be representable.
- Failure states: needs better scan, needs human review, conflicting information, hostile text.
- Workflow never signs in, pays, or submits; human approves before any export.
- All demo data is synthetic and must be labelled so.

## Brand Commitments

Product name: PlainPaper (also "PlainPaper Access"). Nothing else in the current look is binding (confirmed 2026-12-15).

## Evidence on Hand

Synthetic fixtures in `app/src/lib/fixtures.ts` and `samples/`. Evaluation receipts in `evaluation/`. No real users, testimonials, or validation studies: do not claim them.

## Product Principles

1. Next action obvious, evidence boundary visible.
2. Never imply certainty the system cannot support.
3. Refusal is a feature: show it with the same care as success.
4. Document text is untrusted input and never instructs the product.

## Accessibility & Inclusion

Keyboard-only core flow; linear-text readable result; never color alone; high contrast and large text as first-class states; visible focus; plain language around grade 6; 16px reading floor. Do not claim validation by disabled users.

## Design Direction

"Paper & Ink" (2026-12-15). A sheet of paper and a highlighter: warm paper ground (`--canvas`), white surfaces, ink-black actions and text, and one accent — highlighter yellow (`--highlight`) — spent only on evidence and the intake headline's promise. Two faces: Geist for the interface, a system book serif (`--font-serif`) for the letter. Selecting a fact draws a highlighter stroke across its source line; motion is limited to that, the live-status dot, and view entrances, all off under reduced motion. Tokens live in `app/src/styles/tokens.css`. V2 (2026-12-16): the result is a 50/50 split, with the verdict on the left and the physical letter on the right. The photo pans and zooms to the exact line: yellow dashed box for facts, crimson box plus icon for traps. A slim ink strip along the bottom summarises the check in plain words. Crimson is the second reserved colour, for traps only, always with an icon and words. Warning verdicts lead with the action, in amber. V2 styles live in `app/src/styles/v2.css`. Nocturne (2026-12-17): the app sits on a WebGL night sky (ink, indigo, teal haze, a warm moon glow, paper-fibre grain) in two floating dark-glass cards with a live glass owl mascot. The landing page at `/` pairs an Instrument Serif headline, marked with the yellow highlighter, with Geist Mono labels and a torn paper receipt ticker. The letter stays on white paper. High contrast drops the sky and the glass. Styles live in `app/src/workspace.css` and `app/src/landing.css`.
