# Document reader benchmark (live)

Measured 2026-12-18 on meetowly.com with `node scripts/stack-benchmark.mjs`:
real Fireworks calls (`model=auto`), the deployed site, headless Chromium on an
M-series Mac (10 cores). Each run is a fresh browser, as a first visit, so
photo and scanned-page runs include the one-time OCR download (about 10 MB).
Raw results: [`stack-benchmark.json`](stack-benchmark.json); the earlier,
pre-fix runs: [`stack-benchmark-before-fix.json`](stack-benchmark-before-fix.json).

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
| 30-page PDF, payment notice on page 17 (text layer) | 5/5 | 0 | — | 8.5 s (7.8–18.4 s) | $0.0210 |
| Same PDF with page 17 a scanned image (browser OCR) | 5/5 | 0 | — | 14.2 s (12.1–17.8 s) | $0.0178 |
| 24-page household bundle: notice p9, parcel scam p16, receipt p19 | 5/5 | 0 | 5/5 | 9.6 s (8.8–11.1 s) | $0.0286 |
| 5 phone photos: payment notice, appeal notice, 3 fillers | 5/5 | 0 | — | 32.8 s (27.0–35.3 s) | $0.0098 |
| Pasted invoice email (one document) | 5/5 | n/a | — | 5.3 s (4.3–6.3 s) | $0.0055 (3 runs) |
| **All** | **25/25** | **0 in 20** | **5/5** | | |

No false scams in any run. The bundle was split into 12 documents in 4 runs
and 9 in one. The script read no cost on 2 of the 5 invoice pages, so that
median is of 3.

## Reading the timings

- The machine was busy throughout: the 1-minute load average recorded with
  each run was 5.6–13.4 on 10 cores (in the JSON). The three text inputs ran
  as parallel processes; the two OCR inputs ran alone, one after the other.
- **Text inputs** (text-layer PDFs, the bundle, pasted text) do little work on
  the device; most of their time is model calls. Still, the 30-page PDF ranged
  7.8–18.4 s.
- **OCR inputs** (scanned pages, photos) are bound by the device. In the
  pre-fix runs, measured alone, the photo stack took 10.0–11.5 s (3 runs) and
  the scanned PDF 8.5–9.5 s (5 runs); see the before-fix JSON. A phone will be
  slower.
- Running two OCR inputs at once on one machine roughly doubled their times
  and once stalled a run past 90 s, so OCR inputs were measured one at a time.

## What the benchmark found and fixed

The first run (before PR #37) found the pasted invoice in **4 of 5** runs
(before-fix JSON). In the miss, Owly's own amount check rejected a correct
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
- `model=auto`: the routed models were not recorded per run (the site showed
  `deepseek-v4p1-flash-1214-ultrafast` and `glm-5p3` on the bundle).
- One machine, one network, one day.

## Reproduce

```sh
node scripts/stack-benchmark.mjs --only text30,bundle,invoice --json /tmp/sb-a.json
node scripts/stack-benchmark.mjs --only scanned30 --json /tmp/sb-b.json
node scripts/stack-benchmark.mjs --only photos --json /tmp/sb-c.json
```

About 25 live runs at $0.005–0.03 each.
