# Decision 0006: Claude Haiku 5.5, English results, open access with limits

Date: 2026-12-25
Status: accepted

## Decision

1. **One model.** Every live read uses Claude Haiku 5.5 (`claude-haiku-5-5`, low
   effort) through the Anthropic SDK. All calls go through
   `scripts/lib/model.ts`. This replaces the hosted open-weight models of
   Decision 0001.
2. **English results only.** Translating the finished card and switching the
   receipt verdict's language are removed. Owly still reads letters printed in
   Spanish and Greek and checks their dates and amounts.
3. **Open to everyone, with limits.** No accounts. A visitor can use $0.05 of
   model time per UTC day and all visitors together $1.00. The counts are kept
   in memory per function instance, so the monthly spend limit in the Anthropic
   Console is the hard cap.

## Why

- Pay per use costs less than a monthly plan at this traffic, and the price per
  document is known.
- Translation added a second model pass that could reject or half-translate a
  card. The checked facts matter more.

## Evidence

`evaluation/benchmark/latest.md`, `evaluation/cases/latest.md` and
`evaluation/stack-benchmark.md` were rerun on this setup.
