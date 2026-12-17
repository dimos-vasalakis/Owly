# PlainPaper — Same amount. Wrong receipt.

**PlainPaper checks a receipt against a bill, shows you the printed evidence, and helps you ask whether the payment was credited.**

## The 30-second pitch

Your dad gets a final notice for €1,240. You find a receipt for exactly that amount. Even the six digits from the bill appear on the receipt. But look closer: that's the bank's transaction ID. The actual payment reference is one digit off.

PlainPaper puts the two printed lines side by side. Try another receipt. If the details match and the transfer predates the notice, you can review a request asking the issuer to check the account. Swap the receipt and the old reply disappears. Nothing gets sent automatically.

## The live take

Use the [local setup](../README.md) and `node scripts/print-v3-demo-kit.ts --id-collision`. Photograph the fictional sheets. Keep both labels readable on screen. Rehearse with a new `--ref` value. Don't show secrets or real personal data.

1. Hold up the notice and two receipts. “They both say €1,240. Which one belongs in the reply?”
2. Upload A and B. Inspect both references and show the draft. “It asks whether the payment was credited. A receipt alone can't tell us that.” Approve without sending.
3. Replace B with C in one continuous shot. The old approval disappears **when the document changes**, before the new verdict. Show the highlighted `9` versus `8`. Point at the bank transaction ID on C: “Right digits, wrong field.”
4. Restore B and review again. Show print preview. “The evidence changed, so I had to approve the reply again.”
5. Show one actual Nexus coding-agent contribution with a sanitized artifact and the registered model option. End with “My favorite feature about Fireworks Nexus is…” and an example the speaker can substantiate.

Use human narration. Label any offline playback. Don't call a fixture run a live accuracy test. Live comparison is local on macOS, one English bill and one receipt at a time. The separate single-letter reader is a fallback, not a second story for the video.
