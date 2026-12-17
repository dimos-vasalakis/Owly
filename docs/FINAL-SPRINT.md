# PlainPaper handoff · Thursday, December 17, 2026

**First awake?** Comment on [pinned tracker #15](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/15) with your lane and ETA. Do **#8**, then take **#9**. No printer? Start **#12** and arrange capture. Leave the UI to the product owner unless you agree otherwise. You don't need an API key to start.

## See the product in five minutes

From a clean checkout with Node 22.18+ and npm:

```sh
git switch main
git pull --ff-only
npm --prefix src/web ci
npm --prefix src/web run dev -- --port 5188 --strictPort
```

Open `http://localhost:5188/?mode=case` → **Load sample pair** → A + B. Inspect the reference, approve the request, replace B with C, then restore B. The old draft and approval must disappear immediately on replacement. Restoring B requires fresh review. This is a **sample**, not live inference.

**The story:** Someone gets a final notice for €1,240 after making a transfer. Two receipts show the same amount. Which one should they send? In the *special printed challenge*, even the right digits appear on the wrong receipt: transaction ID `842719`, payment reference `842718`. Show the labels, not just the digits. The ordinary sample demonstrates the digit change; generate the collision separately with `node scripts/print-v3-demo-kit.ts --id-collision` (Playwright Chromium). Print from `/tmp/plainpaper-v3-demo-kit`. Keep rehearsal pages out of the benchmark.

For demo PDFs and browser tests, if Chromium is missing run `(cd src/web && npx playwright install chromium)` after `npm ci` in the web project. Not needed for the manual sample.

**For #9 only:** from the repo root, list the exact fictional print text for each photo slot. Print one document per page in the intended layout, **excluding the filename**. Use the filename to save the capture, not as printed evidence. Follow the [capture conditions](../evaluation/cases/README.md).

```sh
node --input-type=module <<'JS'
import { CASE_BENCHMARK_PAIRS } from './evaluation/cases/manifest.ts';
for (const pair of CASE_BENCHMARK_PAIRS.filter(pair => pair.sourceKind === 'physical_photo')) {
  for (const document of [pair.bill, pair.receipt]) {
    console.log('\n---', document.imagePath, '---\n', document.rawLines.join('\n'));
  }
}
JS
```

## What shipped vs. what hasn't

[PR #7](https://github.com/dimos-vasalakis/PlainPaper-hackathon/pull/7) merged at `b7a5762`. Two entry points still exist. The default reader explains a letter, cites lines and flags risks. The comparison checks **one English, single-page bill or notice and one single-page receipt**. Don't assume reader checks carry over. Paper Lab makes challenges, not a third user task.

The live comparison uses local Mac Vision OCR, parallel Fireworks extraction and checking, then local rules over labelled evidence. Check recipient, amount and currency, payment reference, completed status and timing. Missing evidence should lead to a retake, not a guess. Only a supported pair unlocks a cited template asking the issuer to check credit. The user reviews before copying or printing. No sending, payment, authentication or proof of settlement. Already exported copies can't be recalled. See [design decision](decisions/0004-v3-case-comparison-and-reply.md).

| Baseline from PR #7 | What it establishes |
|---|---|
| `npm test` → 265 passed; `npm run build:web` → passed | Regression suite and build, not live accuracy |
| `node scripts/case-acceptance.mjs` → desktop/mobile passed | Browser flow with stubbed OCR and models |
| `node scripts/case-kit-ocr.mjs` → 30/30 fields | Mac Vision on five rendered sheets with known candidates |
| `node scripts/case-benchmark.ts --offline --no-write` → 24/24 expected verdicts, zero false supports or stale exports | Fixture behavior only; **no live V3 score yet** |

**Not shipped:** the unified journey, measured live photo results, final judge verification, video and submission confirmation. Static builds are sample-only for comparison. [Live setup](../README.md#try-the-two-document-check) needs macOS, Swift, server-side credentials and explicit spend approval. OCR text leaves the machine. Use fictional pages, never personal documents.

## Who does what (Athens time, proposed owners)

| When | Owner and issue | Exit condition |
|---|---|---|
| Thu morning | Both · [#8 Nexus](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/8) | Confirm Indie / Open + Closed against registration, record each builder's real coding contribution privately. Runtime API traffic is not coding-agent proof. |
| Thu morning | First awake · [#9 photos](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/9) | Follow [exact slots](../evaluation/cases/README.md): ten pairs, 20 photos, independent capture where possible. Keep photos out of Git. |
| Thu–Fri | Product owner · [#10 journey](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/10) | A first-time user can find the discrepancy and explain what to do without coaching. |
| Fri | Evaluation owner · [#11 live proof](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/11) | Approval first. Report actual counts, failures and latency, photographed vs rendered. No tuning on held-out data. |
| Thu and Sat | Non-author · [#12 reproduction](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/12) | Clean clone, no-key path, live path, failure recovery and signed-out links tested on final commit. |
| Fri–Sat | Narrator · [#13 video](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/13) | Three clean rehearsals, then record [the pitch](PITCH.md) on frozen UI. Check actual playback. |
| Sun Dec 20 by 18:00 | One designated submitter · [#14 submission](https://github.com/dimos-vasalakis/PlainPaper-hackathon/issues/14) | Review [copy](SUBMISSION-DRAFT.md), submit once, verify status, save timestamped entry and SHA privately. |

Work on separate feature branches. Post **done / evidence / blocked / next** on the issue. Use small reviewed PRs; never post account evidence in this public repo. Older issue numbers in historical plans are not this queue.

## Product brief for #10 · proposed, not current behavior

**One story: “Does this receipt belong to this bill?”** Start with a bill, offer “I've already paid” to add a receipt without re-uploading, then show the verdict, both source lines and one action. Don't invent a debt or deadline. Keep “Just read a letter” secondary. Hide samples, Paper Lab and diagnostics behind demo controls, with a discoverable no-key route. Preserve keyboard focus, readable mobile text and non-color cues.

- **Conflict:** show the two labelled values and differing digit; offer replacement, not a reply.
- **Insufficient or blocked:** name the missing or unsafe evidence and the next safe step. Never override a block.
- **Supported:** offer review, not “paid”. Changing either input invalidates approval even if the next read fails.

If bridging the reader and comparison risks duplicate inference or stale state, ship a comparison-first landing using the existing workspace. Cut the bridge before cutting safety. No multi-receipt, chat, dashboard or new service. Freeze by Saturday morning; after that fix only safety, access or demo blockers. Unsafe exports stop release. If live proof is incomplete, narrow claims and disclose limits; never present playback or samples as live.

## Eligibility is a separate gate

[Official rules](https://ultra-fast-buildathon.fireworks.ai/rules) and [video checklist](https://ultra-fast-buildathon.fireworks.ai/what-to-submit), checked Dec 17: cutoff **Monday Dec 21, 07:59 UTC / 09:59 Athens**. Recheck before recording and submitting. Final scoring weights were pending. Human speaker required, native language allowed, no AI voiceover. Show a real run, design, coding agent, model option and concrete Nexus example; finish with the required phrase in [PITCH](PITCH.md). Confirm acceptable real input with organizers. Keep each builder's redacted dashboard, savings and contribution note in the designated private channel. A saved draft is not submission.
