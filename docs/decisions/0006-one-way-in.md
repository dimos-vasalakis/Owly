# Decision 0006: the hosted site reads any paperwork, one way in

Date: 2026-12-18
Status: accepted
Supersedes: [Decision 0003](0003-v1-text-only-browser-intake.md) for the hosted build

## Context

Decision 0003 kept the browser text-only because photo and PDF reading only
worked on macOS. Since then the hosted site (meetowly.com) reads PDFs with
pdf.js and photos with Tesseract in the visitor's browser
([browser OCR evaluation](../../evaluation/browser-ocr.md)), so the reason no
longer holds there. Two problems remained:

- each kind of input had its own screen: pasted text gave a single-letter
  card, one photo a narrow photo card, PDFs and several photos the stack reader;
- whether the receipt check was offered depended on how the letter arrived,
  not on what it was. A pasted invoice never offered it.

## Decision

On the hosted build (browser OCR on, live reading available) there is one box
and one path:

- Pasted text, one photo, many photos (up to 12) and a PDF (up to 60 pages) all
  go through the stack reader. Pasted text is cut into page-sized parts, up to
  60.
- If the input holds one document, Owly opens it straight onto its own checked
  page, with every fact marked where it is printed. Several documents get a
  compact overview, one row per document, and each document has one page. Open
  on a document with a checked card goes straight to the card, with its
  summary, key points and a line per page underneath; records open a summary
  page. Likely scams with a photo and ready extraction open the evidence view in
  safe mode: zoomable photo with highlighted traps; warning reasons, each
  linked to the words on the page that show it when those words are printed
  there; and what the letter asks for (claimed sender, amounts, deadline) as
  claims under a danger heading, each highlighted on the page, never as
  checked facts. A claim shows only when its value is printed inside the line
  it is linked to (a date worked out from "within 24 hours" never shows), and
  only from a page the model read cleanly and that does not contradict itself. No reply draft and no receipt check. A page with instructions
  aimed at AI tools shows none of its extracted values; scams without
  a photo or extraction keep the summary page. Checked cards are made only for
  the first 5 documents
  that need the reader: a card for every record would add a model call each
  and mostly empty fields. Scam warnings and the receipt check stay on the
  overview rows.
- A single document opens directly only after its summary has finished and is
  not rated a scam, and when its card is ready and not hostile. Otherwise it
  stays on the overview with the warning. Viewing a record does not authorize
  checking receipts or exporting a reply.
- The receipt check follows the document, however it arrived: a payment
  request offers it when its checked card is accepted with an unambiguous
  amount, its completed assessment is not rated a scam, and it has no printed instructions to the AI, hostile content or
  high-severity trap (`canOfferReceiptCheck` in `app/src/lib/stack/handoff.ts`).
  Receipts and other records never do.

Known sample letters still play back offline. Builds without browser OCR or
without live reading (local and judge builds) keep the single-letter flows of
Decision 0003.

## Consequences

- Speed: a pasted letter is read in about 8 s live; one photo in about 9 s
  upright and 19 s sideways on a laptop with cores to spare, most of it OCR in
  the browser. Devices with fewer than 6 cores (or under 4 GB reported memory)
  read a photo's turns one at a time, so a sideways photo takes longer there
  ([stack reader evaluation](../../evaluation/stack-reader.md)).
- Embedded-file attacks are now in reach of the UI. Owly only uses the text of
  a PDF or photo; see [hostile documents](../SECURITY-HOSTILE-DOCUMENTS.md).
- Proof: `node scripts/stack-acceptance.mjs` fixture (e), unit tests in
  `tests/stack-reader.test.ts`.
