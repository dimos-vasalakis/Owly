# Owly | Did we already pay this?

**24 pages. Two identical amounts. One payment reference that fits.**

## Before recording

Run `npm --prefix app ci` and `npm run demo:check` from the repository root with Playwright Chromium available. The check uses local browser OCR, a stubbed upstream and sample playback, not credits. `npm run demo:kit` alone rebuilds `dist/owly-demo/`. Open that folder beside a clean desktop browser at [meetowly.com/app](https://meetowly.com/app). Confirm you are recording the intended build. Hide notifications, bookmarks, tokens and personal data. Use your own voice; show the speaker at the start and close.

**No printer needed.** Upload `01-household.pdf` and then **both** JPGs inside `02-receipts` via the receipt picker. These are photos of fictional paperwork, processed during the take. Transfer 1 is the decoy; transfer 2 is the match. Identify them by reference, not by screen position. The separate `extras` folder has a cropped receipt, a different month and a standalone email for Q&A. Do not mix the email with the housing receipts.

Optional physical cold open: print just `optional-props.pdf` (three A4 sheets, single-sided, black and white, actual size). Put the notice over the two transfers. Reveal the two €1,240 lines, not the references. These are recreations for the camera, not the original photos. Never print the whole bundle. If filming a new upload, take a fresh, straight-on photo in diffuse light and rehearse with that exact file.

## Human script • target 2:00

Use this as spoken copy, not as a claim about a real family. Keep the real wait visible or label time cuts. The deployed reader incurs model calls; rehearse once before recording. Use only fictional inputs. Check the current submission form for its time limit.

**0:00–0:12 • Face, then show the two photos side by side.**

> Imagine your dad sends you twenty-four pages and one question: “Do I have to pay this again?” He has two receipts for exactly twelve hundred and forty euros. Which would you send back?

**0:12–0:30 • Upload the PDF. Keep the progress and actual timing on screen.**

> This is Owly. I’m uploading fictional household paperwork for a live read. The browser reads the pages. Fireworks helps sort them into documents and identify what needs attention. Owly checks extracted values against the pages before showing them as facts.

**0:30–0:48 • Show the scam banner, page 16, then the page 9 notice.**

> Here’s a parcel fee that looks like a scam. Owly tells us why and doesn’t offer a receipt check. But look at page nine: a housing charge, due January eighteenth. Dad thinks he’s paid. Let’s check.

**0:48–1:12 • Choose Check your receipt, select both JPGs in one operation. Zoom in on the printed labels.**

> We don’t need to upload the notice again. The transfers are checked in parallel. Same recipient. Same amount. And both show eight-four-two-seven-one-nine. But here those digits are the bank’s transaction ID. The actual payment reference ends in eight. On this other receipt, it ends in nine. That’s the one we need.

**1:12–1:30 • Inspect the cited reply, review it, then Remove the matching receipt in one continuous shot.**

> Owly asks whether the payment was credited. It can’t prove the balance is settled. I’ve reviewed this reply. Now watch what happens if I remove the evidence. The draft disappears, and so does my approval. Nothing was sent.

**1:30–1:42 • Cut to `proof-reader.png`, then `proof-receipts.png`. These report earlier live runs, not this take.**

> Five inputs, five runs each. We found the notice every time. In a separate post-fix rerun we caught seven of eight matches, with no false matches in sixteen negative cases.

**1:42–end • Show a sanitized, real coding-agent artifact, then the speaker.**

> We used [actual coding agent] with [registered Nexus model option] to [specific task]. My favorite feature about Fireworks Nexus is [feature you used]. For example, [what you did with it and the test that showed the result].

Replace every bracket before recording. For example, if you used Nexus Auto to debug extraction, show the actual failing input, change and passing regression. Runtime calls alone do not demonstrate coding-agent use. End on the example, not a generic thank-you.

## Take checklist

- Rehearse the **whole** path. Live grouping varies. Do not promise eight documents, a fixed time or a specific order. Check the banner, requested amount, reference and date against the PDF. Do not narrate any result the screen does not support.
- If OCR abstains, show the retake state. If the service fails, use a clearly labelled **previous live recording**. For a separate **offline sample playback** start local Vite without a key, open `/app?sample=en-final-notice-north-quay`, choose **I already paid**, add the four samples, review, then **Demo kit → Swap B for decoy C**. Do not substitute playback for the required real run.
- For a short cut, drop the proof cards and physical intro first. Keep the input, wrong field, withdrawal and concrete Nexus close. Record at 1080p, zoom on the digits, add accurate captions and check playback on a phone.
- Before submission: check [official instructions](https://ultra-fast-buildathon.fireworks.ai/what-to-submit), verify public links signed out, disclose AI assistance, collect each builder's private redacted Usage and Savings screenshots and readiness, save a timestamped copy and verify the entry shows submitted.
