# Live runtime architecture (issues #2, #22)

```text
browser (Vite app)
  │  POST /api/extract {text}          ← no key in browser code
  ▼
Vite dev proxy  /api → 127.0.0.1:8787
  ▼
scripts/live-server.ts  (holds ANTHROPIC_API_KEY, localhost only)
  │  intake quality gate (empty/garbled text refused before any call)
  │  scripts/lib/live.ts → Claude Haiku 5.5 (Anthropic SDK)
  │     ├─ attempt 1
  │     └─ attempt 2 only if empty / truncated / not JSON / schema-invalid
  │  validateCard() — same deterministic checks as fixtures
  ▼
ExtractionResult + origin {mode:'live', routed_model, latency_ms, cost_usd, trace_id, retries}
```

## Labeling

| Path | `origin.mode` | UI badge |
| --- | --- | --- |
| Pasted text, proxy running with key | `live` | Live AI reading · model · seconds · cost |
| Sample letter | `fixture` | Sample playback · no AI call |
| Pasted text, no proxy/key | `none` | Not read · no AI call (refusal screen) |

## Failure handling

- HTTP error or timeout (45 s, `OWLY_TIMEOUT_MS`): no retry, safe failure.
- Empty, truncated, non-JSON, or schema-invalid output: one repair retry,
  then safe failure. A card is never shown from unvalidated output.
- Valid JSON whose evidence is not in the letter: shown with the
  "needs a person to check" warning, never as verified.

## Evidence matching

Models often join multi-line quotes with spaces ("Sincerely, R. Alvarez
Claims Adjuster…"). `findEvidence` first tries an exact match, then a match on
whitespace- and typographic-punctuation-normalized text, and maps the hit
back to exact source offsets. Different words still fail. Spans shorter than
8 normalized characters are not fuzzy-matched.

The first live response (`tests/fixtures/live-response.json`) was
rejected for this reason and is now accepted: `node scripts/extract.ts --replay`.

## Verification

- `node --test tests/live.test.ts` — stub upstream: no-retry success, one
  repair retry, double failure, HTTP error, proxy card/failure/garbled/no-key.
- Browser run against a local stub upstream (not the real model): pasted letter
  shows "Live AI reading · stub-upstream", sample shows "Sample playback".

## Hosted limits

On the hosted site, `scripts/vercel-api.ts` stops a visitor after $0.05 of
model use in a UTC day and everyone after $1.00 (`OWLY_VISITOR_USD_PER_DAY`,
`OWLY_TOTAL_USD_PER_DAY`), with 429 before any model call. The count is kept in
memory per function instance, so it slows abuse but is not exact. The monthly
spend limit in the Anthropic Console is the hard cap.
