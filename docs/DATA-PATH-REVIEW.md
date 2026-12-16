# Runtime data path and privacy posture (issue #10)

Reviewed: 2026-12-15. Scope: the original **sample-only** browser build.

For the current opt-in live browser path, see [Live runtime](LIVE-RUNTIME.md).
When live reading is enabled, submitted text passes through a local proxy to
Fireworks AI. This review does not establish Fireworks data retention. Use
only fictional documents in the demo.

## Summary

The demo build processes documents **in memory, in the browser**. There is no
account, no database, no analytics, and no server. Nothing is written to
`localStorage`, cookies, or IndexedDB. The only outbound copy is what the user
explicitly asks for: the "Copy text" button writes a review summary to the
system clipboard.

## Step-by-step data path

1. **Input.** The user pastes text or chooses a synthetic sample letter.
   - Pasted text lives in React state only. Reloading the page discards it.
   - Uploaded `.txt`/`.md` files are read with `FileReader`-equivalent
     `file.text()` and kept in the same in-memory state. PDF/photo upload is
     not implemented in the browser in this build.
2. **Local intake (separate CLI, optional).** `scripts/intake.ts` runs on the
   builder's machine. It passes text to a Swift helper that uses macOS PDFKit
   and Vision. It does not make network calls and writes only the synthetic
   fixtures it generates under `samples/generated/`.
3. **Extraction.** In the demo build, extraction is a deterministic mock over
   committed synthetic fixtures. No model is called, so no document text
   leaves the machine during a demo.
4. **Live model path (not enabled by default).** `scripts/fireworks-extract.ts`
   would send the document text to the Fireworks inference API over HTTPS,
   authenticated with a builder-owned key from `FIREWORKS_API_KEY`. The
   receipt stores a SHA-256 of the document and response metadata, not the
   document. This path is not wired into the browser UI.
5. **Validation.** All checks run locally in plain TypeScript: schema shape,
   verbatim evidence spans, date/amount parsing and conflicts, missing fields,
   and prompt-injection patterns.
6. **Display.** The card and the original text render in the browser. Evidence
   highlighting is local text matching.
7. **Export.** Export requires an explicit checkbox approval. The resulting
   text stays in the page until the user copies it. The app never sends,
   files, pays, or calls a portal.

## Storage behavior

| Location | What is stored | Retention |
| --- | --- | --- |
| Browser memory | Pasted text, extraction result, UI state | Until reload |
| Browser storage APIs | Nothing | — |
| Server | No server exists in this build | — |
| CLI intake | Only generated synthetic fixtures | Until deleted |
| Evaluation receipts | Metadata, hashes, synthetic fixture ids | In git |

## Logging and redaction

- The web app has no logging, telemetry, or error reporting.
- CLI scripts print JSON to stdout for the operator. Receipts contain fixture
  ids, timestamps, latency, and a document hash — not document text.
- Fireworks receipts store the model response text for debugging. They must
  only ever be produced from synthetic fixtures in this repository.

## Sensitive-data risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Real letter pasted during a demo | Demo uses committed synthetic fixtures; README and footer warn against real documents |
| Document text in model provider logs | Live path is opt-in, documented, and not part of the default demo; only synthetic fixtures are used |
| Accidental persistence | No storage APIs are used; no server exists |
| Clipboard leakage | Copy is user-initiated after reading a preview |
| Secrets in git | `.env*` ignored; harness reads `FIREWORKS_API_KEY` from the environment only |
| Receipts containing personal data | Receipts hash document text and reference synthetic fixture ids only |

## Honest limitations

- A live Fireworks call would send document text to a third party. That is
  inherent to model inference and is stated in the UI copy when the live
  adapter is enabled.
- Clipboard contents are controlled by the operating system after copying.
- Browser extensions and the OS can observe anything displayed on screen.
- No independent security audit has been performed.

## Follow-up issues created

- Live Fireworks adapter is not wired into the browser (issue #2 covers the
  harness; wiring is future work).
- Browser PDF/photo intake is not implemented; local intake proves the
  extraction path only (issue #1).
- A production build would need explicit retention policy, user deletion, and
  provider data-processing terms review.
