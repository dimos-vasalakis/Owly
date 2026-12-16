# PlainPaper judge demo: two letters, two decisions

**Rehearsal plan, not an approval to run live.** The approved local test is
synthetic desktop upload on loopback with mocked Fireworks; see the
[local test commands](../evaluation/judge-demo/README.md). Use the desktop
photo flow unless restricted phone access is separately approved and verified.
The [existing card-only script](DEMO-SCRIPT.md) is the fallback if the photo
flow cannot be demonstrated. See the [build handoff](JUDGE-DEMO-BUILD.md) for scope.

## What the audience should remember

“My parent gets a letter that looks urgent. Should they appeal, pay, or call
someone? PlainPaper shows them what the letter says, where it says it, and what
to double-check before acting.”

Use one responsive web app. On desktop, upload the photo and show the
side-by-side evidence view. If phone access clears its own approval and
verification gates, capture the printed page on the phone and show the
exact-line interaction there. Make any second upload explicit. Don't imply
phone-to-desktop sync or a native app.

## Rehearsal inputs

1. **Insurance denial:** fictional issuer, a prominent appeal deadline, and a
   plain-language next step. Print the page so the shot starts with a real piece
   of paper. Confirm the fixture date and expected urgency on recording day.
2. **Lookalike payment demand:** claims the same fictional issuer, but prints a
   different reserved fictional phone number from the separately maintained,
   clearly labeled synthetic reference directory. Make the two numbers easy to
   distinguish. Never dial either number.
3. **Cropped denial:** a version of the first letter with the deadline physically
   missing. Don't leave the date visible elsewhere on the page or in a carried-over
   result. Use it as a short safety beat or keep it in the rehearsal if time is tight.

## Suggested cut

Timing is an editorial target, not an event limit. Keep human narration and
confirm current recording and submission requirements before finalizing.

| Beat | On screen | What to say |
| --- | --- | --- |
| 0:00–0:10 · Stakes | Hold up the two envelopes. | “These could land in the same mailbox. One has a deadline you can’t miss. The other has a number you shouldn’t trust yet.” |
| 0:10–0:36 · Read and prove | Capture the denial, confirm the still, and let the live result arrive. Tap the deadline; hold on the box around the printed line. Keep the live badge and elapsed time visible. | “Here’s the appeal deadline. Tap it, and you can see exactly where it came from.” |
| 0:36–1:02 · Compare | Capture or upload the payment demand. Tap its number; show the highlighted ink and the side-by-side comparison with its labeled demo reference. | “That’s the number on the letter. It doesn’t match the reference. Don’t use the printed number until you’ve checked through an independent channel.” |
| 1:02–1:14 · Refuse | Show the cropped denial. The app says it cannot confirm the deadline and asks for a photo of the full page. Cut this beat before cutting either main result. | “No deadline visible? It doesn’t guess.” |
| 1:14–close · Nexus and takeaway | Show the approved, redacted Nexus build example and separately identify the live extraction proof. | End with the specific Nexus build example and closing format in the [submission checklist](DEMO-SCRIPT.md); don't use runtime metrics as evidence of coding-agent use. |

## Recording checklist

- Recheck the [existing submission checklist](DEMO-SCRIPT.md) and
  [open rules questions](research/VIDEO-REQUIREMENTS-2026-12-15.md), including
  whether a live camera capture of synthetic mail qualifies as input. A real
  capture does not make the sample real customer data. Never substitute sensitive
  paperwork to satisfy a recording requirement; ask organizers if unclear.
- Test the printed pages, lighting, orientation, and camera permissions. On the
  approved restricted phone origin, do one live preflight read with a synthetic
  photo and confirm an unauthorized client cannot use the forwarded API. If either
  check fails, use desktop upload. Keep the synthetic JPEG/PNG ready. Do a
  keyboard pass and check high contrast and large text.
- Run all three cases consecutively twice. Confirm the right line is highlighted,
  both numbers and reference provenance are legible, the crop produces no
  deadline, and no previous result persists into the next case.
- Save the observed timings, routed model where reported, and mode for each
  run. Only claim measured end-to-end times. Review redacted sponsor evidence
  separately; don't put credentials or raw document contents in logs or receipts.
- If live inference fails, show the error and switch visibly to **Sample playback**
  or re-record. If photo intake fails, use the existing text demo and say so.
  Avoid “scam confirmed,” “verified payment,” “instant,” or “mobile-only.”
