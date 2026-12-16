# Team onboarding

Read this before touching code.

## Mission

Build **PlainPaper Access** for the Fireworks Ultra-fast Buildathon Indie track: a verified action layer for confusing official documents.

The submission must be understandable to a non-technical judge in under two minutes. If a feature does not help the document-to-action transformation, it is probably scope creep.

## Event requirements (sourced)

- Deadline: **Dec 21, 2026 07:59 UTC / 09:59 Athens**.
- Public GitHub repo required.
- Demo video on HackerSquad: explain the problem, run the project on screen with
  a real input, and show a specific way Nexus was used.
- Video length, presenter rules, languages, and captions are **pending**.
  Recheck before recording.
- Every builder must show real Nexus usage from their own registered account.
- Judges can reproduce or inspect the repo. Documentation is scored.

## Team choices (not event rules)

- We record the demo ourselves with a human narrator and no AI-generated
  video/voice. The official rules do not require or ban this; it is our choice
  for control and honesty. See
  `docs/research/VIDEO-REQUIREMENTS-2026-12-15.md`.
- We use synthetic documents on screen. Confirm with the organizers whether
  this satisfies “real input.”
- We treat failure handling as part of our technical-execution story, not as a
  separate event rule.

## Model lane

Working decision: **Indie open-weight-only**.

Reason: same prize pool as open+closed, likely smaller field, Ultra-fast eligible models are open-weight, and the open specialized-system story matches the sponsor.

## First 30 minutes

1. Confirm you registered for the buildathon individually with the team code shared privately by Nikolas.
2. Confirm your Nexus account works.
3. Connect your coding agent to Nexus.
4. Run one real, non-trivial project task through that setup. Save evidence privately; commit only redacted screenshots or usage summaries.
5. Read `docs/PRODUCT-SPEC.md` and pick an open issue.
6. Before implementation, write the intended scope in the issue or PR description.

## Roles

Roles can change, but ownership must be explicit.

| Lane | Ownership | Outputs |
|---|---|---|
| Product/backend | extraction pipeline, validators, Fireworks runtime harness | working API/CLI, structured output, tests |
| Frontend/accessibility | accessible UI and demo flow | keyboard/screen-reader-friendly interface, failure states |
| Evaluation/research | fixtures, benchmarks, competitor checks, receipts | repeatable evaluation artifacts |
| Demo/docs | storyboard, README, submission package | one-take script, setup docs, final evidence bundle |

## Daily cadence

- Short async update in the team channel: done, doing, blocked.
- Commit early. Do not hold a local mega-branch.
- Update issues when scope changes.
- Save Nexus dashboard evidence daily.
- Save build/test/evaluation receipts in `evaluation/` whenever a claim is created.

## Team channel and private material

Team code, private contact details, unredacted dashboard screenshots, and any real documents stay out of git. Share them only through the private team channel.

## Pull request expectations

Every PR answers:

1. What user problem does this change?
2. What was verified?
3. What failure case exists or remains?
4. What Nexus activity, if any, contributed?

Small PRs are strongly preferred.
