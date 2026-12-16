# Action card contract v1 (issue #15)

Status: **frozen** 2026-12-15 as `plainpaper.action-card/v1`. Breaking changes
need a new version string and a decision note.

Source of truth: `src/web/src/lib/contract.ts` (envelope, eligibility,
validator) and `src/web/src/lib/types.ts` (`ActionCard`, `VerificationReport`).

## Envelope

```ts
interface ActionCardEnvelopeV1 {
  contract_version: 'plainpaper.action-card/v1';
  status: 'card' | 'refusal';
  source_label: string | null;
  card: ActionCard | null;            // present when status = 'card'
  refusal: {                          // present when status = 'refusal'
    failure_state: 'needs_better_scan' | 'needs_human_review' | 'conflicting_information' | 'none';
    message: string;
    recovery: string[];
  } | null;
  verification: VerificationReport | null; // deterministic checks; null for refusals
  workflow: {
    eligible: boolean;                // computed by code, never by a model
    task: 'insurance_appeal' | null;
    reason: string;                   // plain language, shown to the user
    facts: { claim_number; deadline; sender; amount }; // verified-only, else null
  };
}
```

`ActionCard` covers deadline, amounts, sender, required actions, things not
to do, consequence, warning signs, questions for a human, uncertainties, and
`failure_state`. Every value can be `null` or `unknown`; evidence fields are
verbatim excerpts or `null`.

## Rules

- A `refusal` is never workflow-eligible (`validateEnvelope` rejects it).
- A card with injection detected or `verification.accepted = false` is not
  eligible.
- Workflow prefill uses only `workflow.facts`, which hold values whose
  evidence was found verbatim in the source.
- Only one task exists in v1: `insurance_appeal`.

## Samples

- Valid card: `toEnvelope(resolveExtraction({ kind: 'fixture', fixtureId: 'en-insurance-denial-clean' }))`
  → `status: 'card'`, `workflow.eligible: true`, `facts.claim_number: 'MB-2026-118734'`.
- Refusal: fixture `en-cropped-deadline` → `status: 'refusal'`,
  `workflow.eligible: false`.
- Invalid: a refusal with `workflow.eligible: true` → rejected with
  `a refusal can never be workflow-eligible`.

Validation output: `node --test tests/workflow.test.ts` (contract tests run
over every fixture).

## Consumers

- Frontend: `src/web/src/components/ResultView.tsx`, `WorkflowPanel.tsx`.
- Workflow: `src/web/src/lib/workflow.ts` (`planFromEnvelope`, `runWorkflow`).
- Evidence: `scripts/workflow-run.ts` → `evaluation/workflow/`.

## Action workflow (issues #16, #17)

Local mock portal only (`MOCK_APPEAL_PORTAL`). A deterministic `policyGate`
blocks credentials, payments, CAPTCHA, unapproved values, and any agent
submit. Safe stops: `page_changed`, `missing_information`,
`submit_without_approval`, `not_eligible`, and `ready_for_human_submission`
(the draft is complete; the person sends it themselves). `submitted` is
always `false`.

Demo path: choose "Insurance denial, clean scan" → "Start a guided appeal
draft" → write the reason → tick each approval → "Check my draft" → read the
stop message and receipt. "Cancel and keep the card" returns to the card.

## V2 trust fields (Milestone 1)

`POST /api/extract` and `POST /api/photo` add three optional fields to the
`ExtractionResult` (card *and* failure variants). They are not part of the
frozen v1 envelope (`toEnvelope` does not export them). Types live in
`src/web/src/lib/types.ts` (`TrustFields`).

```ts
verificationTelemetry: {
  ocr_ms: number | null;      // null on the pasted-text path
  extract_ms: number | null;  // Extractor pass, wall-clock
  skeptic_ms: number | null;  // Red-Team Skeptic pass; null when switched off
  verify_ms: number | null;   // deterministic Ink-Lock + trap scan
  total_ms: number;           // request start → result
  extract_model: string | null; skeptic_model: string | null;  // as routed
  cost_usd: number | null;    // sum of provider-reported costs; null if any answered call did not report one
  skeptic: { status: 'completed'|'timeout'|'error'|'invalid'|'skipped'; findings: SkepticFinding[]; detail? };
  checks: { id; label; status: 'pass'|'warn'|'fail'; detail }[];  // Verification Strip
}
traps: { kind; severity: 'high'|'medium'; title; detail; span; related?; sourceMeta? }[]
injectionSpans: { excerpt; start; end; pattern; bounds? }[]
```

- `kind`: `contact_mismatch | iban_invalid | iban_country_mismatch | amount_conflict | deadline_conflict | prompt_injection`.
  (`deadline_conflict` extends the plan's list for conflicting dates.)
- Every span is exact UTF-16 offsets into `source.text`. On the photo path
  `bounds` is the union of the OCR line rectangles covering the span
  (`mapSpanToPhotoLines`), or `null` when the geometry does not fully cover
  it. Model output never supplies coordinates.
- Traps are computed by plain code from the source text only
  (`src/web/src/lib/traps.ts`); the model's card cannot suppress them.
- Skeptic findings are kept only when their quoted evidence is found in the
  source. A skeptic that times out, errors or is switched off is a `warn`
  check, never a `pass`.
- The client (`withSanitizedTrust`) drops any span whose offsets do not match
  the source text exactly, and drops malformed telemetry whole.
- Optional request header `x-plainpaper-issuer: <directory key>` picks the
  issuer outside the letter; otherwise a directory name printed in the letterhead (first two non-empty lines) of
  `src/web/src/lib/reference/public-directory.ts` is used. A match never
  authenticates a letter.
- Env: `FIREWORKS_SKEPTIC_MODEL` (default: extractor model),
  `FIREWORKS_SKEPTIC_TIMEOUT_MS` (default 20000), `PLAINPAPER_SKEPTIC=0` to
  switch the skeptic off (reported as `skipped`).
