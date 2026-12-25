# Document reader benchmark (live)

Measured 2026-12-25 with `node scripts/stack-benchmark.mjs` against a local
copy of the hosted build: real Claude Haiku 5.5 calls, headless Chromium on an
M-series Mac (10 cores). Each run is a fresh browser, as a first visit, so
photo and scanned-page runs include loading the OCR files (about 10 MB, from
the same machine here). Raw results: [`stack-benchmark.json`](stack-benchmark.json).

## What is scored

For every run, what lands on the screen:

- **Payment notice found:** the document holding the notice's page is a
  payment request and offers **Check your receipt** (for the pasted email:
  it opens on its own page with **I already paid**).
- **Wrong receipt offers:** a receipt check offered on any other document,
  including the scam and the bank receipt. Must be 0. Only measurable on the
  20 multi-document runs; the pasted email is one document.
- **Scam flagged:** the parcel scam on page 16 of the bundle is marked as a
  likely scam. **False scams:** any other document marked as one.

## Results (5 runs per input)

| Input | Notice found | Wrong receipt offers | Scam flagged | Median wall time (range) | Median cost |
|---|---|---|---|---|---|
| 30-page PDF, payment notice on page 17 (text layer) | 5/5 | 0 | — | 11.6 s (11.0–11.8 s) | $0.0086 |
| Same PDF with page 17 a scanned image (browser OCR) | 5/5 | 0 | — | 17.2 s (14.1–19.0 s) | $0.0084 |
| 24-page household bundle: notice p9, parcel scam p16, receipt p19 | 5/5 | 0 | 5/5 | 13.3 s (13.3–13.8 s) | $0.0105 |
| 5 phone photos: payment notice, appeal notice, 3 fillers | 5/5 | 0 | — | 16.9 s (14.4–17.0 s) | $0.0036 |
| Pasted invoice email (one document) | 5/5 | n/a | — | 8.1 s (5.1–8.6 s) | $0.0011 (4 runs) |
| **All** | **25/25** | **0 in 20** | **5/5** | | |

No false scams in any run. The bundle was split into 9 documents in 3 runs and
8 in 2 (the insurance letter and its summary were sometimes one document). The
script read no cost on 1 of the 5 invoice pages, so that median is of 4.

## Reading the timings

- The machine was busy throughout: the 1-minute load average recorded with
  each run was 4.7–18.2 on 10 cores (in the JSON), with other benchmarks
  running at the same time.
- **Text inputs** (text-layer PDFs, the bundle, pasted text) do little work on
  the device; most of their time is model calls.
- **OCR inputs** (scanned pages, photos) are bound by the device. They ran one
  after the other, next to the invoice runs. A phone will be slower.
- The site was local, so page and file loading is faster than over a network.

## What the benchmark found and fixed

An earlier run, on another model (before PR #37), found the pasted invoice in
**4 of 5** runs ([before-fix JSON](stack-benchmark-before-fix.json)). In the miss, Owly's own amount check rejected a correct
card: the model wrote the late fee as "$17.00 (5%)" (read as 17,005) or "5%"
(percentages were never collected from the letter), and a rejected card never
offers the receipt check. Sending the invoice straight to the live extractor
showed the rejection again and again before the fix and not after (a debugging
probe; its output was not saved). The failing forms are now unit tests in
`tests/validators.test.ts`. Every money amount and percentage in a claimed
value must be printed in the letter, with no other digits left over.

## Limits

- Five fixed, synthetic inputs, 5 runs each: this shows the reader is
  consistent on these, not how it does on paperwork in general.
- Pass and fail are read from the screen, not judged by a person; summaries
  and risk reasons are not scored.
- One machine, one network, one day.

## Reproduce

```sh
node scripts/stack-benchmark.mjs --only text30,bundle,invoice --json /tmp/sb-a.json
node scripts/stack-benchmark.mjs --only scanned30 --json /tmp/sb-b.json
node scripts/stack-benchmark.mjs --only photos --json /tmp/sb-c.json
```

About 25 live runs at $0.001–0.011 each. Without `--base` it measures
meetowly.com, where the daily visitor limit stops it after about five bundles.
