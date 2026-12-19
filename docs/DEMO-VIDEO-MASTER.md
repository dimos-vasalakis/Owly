# Owly | What am I supposed to do with all this?

**Film this first · Indie judging take · 4:00 target · recorder stops at 5:00 · your screen, face and real voice**

**The hook:** Hold up a messy pile. By the end, take away just one piece of paper and the app changes its mind. The new **Ask your papers** moment gives the audience a reason to trust the evidence before you test what happens when it disappears.

### Before pressing Record

Checked December 19, 2026: [submission guide](https://ultra-fast-buildathon.fireworks.ai/what-to-submit) · [Indie rubric](https://ultra-fast-buildathon.fireworks.ai/rubrics) · [rules](https://ultra-fast-buildathon.fireworks.ai/rules). Select one take. AI-generated video and voices are prohibited. Use a continuous human walkthrough with live speech; no dubbed audio, animated intro, generated footage or simulated UI. The separate promo below is **not** the submission. The rubric weights user value 40%, technical execution 30%, presentation 25% and documentation 5%.

1. **Set:** Sit facing soft window light, lens at eye level. Loose sheets 1–8 in hand with notice 4 on top. Put 10 on your left, 9 on your right, out of view. No envelopes or printing. Put a sticky note beside the camera: **Pile → Ask → scam → notice → receipts → remove → Nexus**.
2. **Frame:** Test the submission recorder with screen and mic, camera if available. Use a clean desktop, notifications off, readable text, no private tabs or file paths. Keep your face clear of the evidence and controls. Play back ten seconds; if paper rustle buries speech, lower the pile before speaking. If screen-only, open on the app and say the same lines. Use your own voice throughout.
3. **Stage:** Open [Owly](https://meetowly.com/app) in English. From `dist/owly-demo/` have `01-household.pdf` and `02-receipts/transfer-1.jpg` plus `transfer-2.jpg` ready in a clean folder. These are fictional digital inputs, not scans of the ten props. Run `npm run demo:kit` if missing. Rehearse on the hosted app with team permission for live costs. Local `demo:check` uses stubbed inference; never submit it as live evidence.
4. **Resolve the closing lines first:** Check your registered coding agent and model option against your own Nexus session. Pick one actual prompt/task, a change you inspected, a test/result and the Nexus feature that helped. Prepare a sanitized code/test tab if useful. Replace every bracket below before recording. Runtime API calls are not evidence that your coding agent used Nexus. Do not show private dashboards, keys or prompts.

### Judging take — actions and spoken lines

Times are checkpoints, not edits. Pause for results. Speak only to what appears. Let the cursor settle before each discovery.

| Clock | What to film live | What to say in your own voice |
| --- | --- | --- |
| 0:00–0:18 | Look into lens, fan the pile once, lower it. Select the PDF by second 15. | “Imagine you're helping your parents sort the mail. There's an insurance renewal, a parcel warning and a final notice for twelve hundred and forty euros. What needs attention? And didn't we already pay that?” |
| 0:18–0:40 | Show real processing, then the overview. Point to two different documents. | “We built Owly for the person in the family who gets handed this pile. Here are twenty-four fictional pages in one PDF. The browser reads the text, using OCR for scans. Extracted text goes to a model to sort and summarize the documents. That's a privacy tradeoff.” |
| 0:40–1:10 | Under **Ask your papers**, type `When does my home insurance renew?` and press Enter. Hold on the answer, page chip and highlighted original line together. Read the date **from the page**. | “I don't even know which page to open. So I'll ask. When does my home insurance renew? … Here's the date. And here's the exact line I can check for myself. We check the quoted text against the page and drop sentences that fail those checks.” |
| 1:10–1:25 | Optional negative control: replace the question with `What is the name of my dog?` Show the actual response. | “Now something I know isn't in here. What's my dog's name? … That's the answer I wanted: it couldn't find it.” |
| 1:25–1:45 | Open the p. 16 parcel warning. Point to the gift card or PIN request and absence of receipt check. Return to **All documents**. | “This one wants a gift card and a PIN. Owly flags it as a likely scam. There's no button here to check a payment against this letter.” |
| 1:45–2:05 | Open the p. 9 housing notice. Show €1,240 and reference 842719. Click **Check your receipt** and select both JPGs together. | “This notice is different. It's asking for twelve hundred and forty euros. I recognize that amount. I have two transfers for it. Which one should I send them as evidence?” |
| 2:05–2:35 | While OCR runs, lift the two receipts. Set them down. Show **Right digits, wrong field** and point to both actual field labels. Select the supported match for review. | “Same amount, same recipient. Look at the last digit. On this one, the number ending in nine is the bank's transaction ID. The payment reference ends in eight. On the other receipt the reference itself ends in nine. That's the one that supports my reply.” |
| 2:35–3:02 | Read the draft, tick **I have reviewed this draft**, point to enabled **Copy reply**. Remove the matching receipt. Hands off. Hold the withdrawal for two beats. | “I'm asking the issuer to check whether they credited the transfer. Only they can confirm that. I've reviewed it, so I can copy it. Now watch what happens if I take away the evidence. … The draft and my approval are gone. Owly never sends or pays.” |
| 3:02–3:22 | Stay on the result or show the [reader table](../evaluation/stack-benchmark.md). No speed-up. | “In five earlier live runs on this same bundle, median processing time was nine point six seconds. It found the notice and flagged the scam all five times. That's one repeated example, not an accuracy guarantee. I still check the original.” |
| 3:22–3:45 | Show one real, sanitized change and its test. Explain your own engineering decision, not a list of tools. | “During the buildathon we connected [agent] to Fireworks Nexus using [registered model option]. I asked it to [specific task]. It proposed [change]. We [what the team changed or checked], then ran [test]. The result was [observed outcome].” |
| 3:45–4:00 | Look back into the lens. Finish on a concrete example, then stop. | “My favorite feature about Fireworks Nexus is [feature you actually used]. For example, when [specific obstacle], it helped me [concrete action and result].” |

**If the take drifts:** Skip the dog question first. At 3:30 go straight to Nexus; leave at least 40 seconds for both closing lines. If Ask returns no citation, show the limitation and inspect the original instead. An error is not a refusal. If the notice or matching receipt fails, don't invent a success: diagnose, then record a fresh complete take. Never splice in a different result. The [receipt rerun](../evaluation/cases/latest.md) found 7/8 eligible matches, not perfection; it was post-fix, non-blind. Neither benchmark measures Ask accuracy.

**Watch one take back:** Can a stranger read the cited line, explain why 842719 was wrong on one receipt, and name what Nexus helped you build? Check the selected take has sound and the close isn't clipped. Verify public links signed out. Disclose material AI assistance. Each builder privately enters their Nexus ID and usage note, uploads Usage (build week dates, tokens, model names) and Savings (last seven days, savings and spend) with account ID visible but keys, email and billing details hidden, completes social profiles and confirms readiness. Match track and model category across the team. One builder submits and saves confirmation **before Monday, December 21, 2026 at 06:59 Athens / 04:59 UTC**.

---

## Optional promo only — after the judging take is safe

**Separate 2:05 director's cut · 16:9 · 25 fps · English human performance and narration**

Someone sits down for a quiet coffee. The doorbell rings. Paper follows them from the doorstep to their inbox. An owl appears at the window. By the time the bell rings again, the person knows what to do.

**Start with the pile, not the payment.** The audience should feel the relief of understanding the paperwork before they discover that Owly can investigate a payment too. The most important shot is real: remove the supporting receipt and watch the approved reply disappear.

## Promo shoot

You have everything you need. **No envelopes, extra printing, second actor or live owl.** Use the ten loose sheets, a mug, a phone, a laptop, a desk, a window and a drawer. A book or a stack of books can support a locked camera. Use a second device only if available; otherwise borrow a phone for the over-shoulder photo insert or film the paper and record the camera screen separately.

1. **Before moving anything:** take a continuity photo of the room. Mark chair, tripod, mug and laptop positions. Turn off notifications, clear real paperwork and hide addresses, mirrors and personal photos. Use a closed window; the flight is an effect.
2. **With daylight:** shoot the window, laptop and all clean plates first. Then film both couch scenes back to back with the same framing, wardrobe and coffee level. Capture two takes per setup, three of the eye contact, paper drop and final look.
3. **At the desk:** shoot the panic, then all paper and phone inserts. Keep the receipts hidden until the drawer shot. Photograph the notice and each receipt separately, square to the page, all corners visible, no glare. Keep both the uncropped originals and the actual upload files.
4. **On the computer:** capture the uninterrupted live run before recording narration. Then film any missing inserts. Check what actually happened before reading the lines below.
5. **In a quiet room:** record the thoughts, main voice and Nexus close as separate files. Save one uninterrupted natural read too. No synthetic actor, voice, voice clone or fabricated product footage.

### Which sheet goes where?

The **ten physical props** are a condensed set for the camera. The **24-page digital bundle** is a separate, longer PDF for the actual upload. Don't call the ten sheets a 24-page scan or claim a filmed photo was the input if it wasn't.

| Printed sheet | Stage it here | Digital counterpart |
| --- | --- | --- |
| 1 · tenancy agreement | Top of the loose stack at the door | PDF pp. 2–4 |
| 2–3 · bank statements | Fan across the desk, one rotated slightly | Statement section, pp. 5–8 |
| 4 · housing notice | Hide halfway down the stack; pull out for the close-up | **PDF p. 9** · EUR 1,240.00, due 18 Jan 2027, reference 842719 |
| 5 · bank terms | Under the mug, then lift it to reveal the dense text | PDF pp. 10–15 |
| 6 · parcel scam | Face down, turn over at the warning | **PDF p. 16** · gift card and PIN request |
| 7 · insurance renewal | Desk beside laptop | PDF pp. 17–18 |
| 8 · electricity statement | Bottom of the doorstep pile | PDF pp. 21–22 |
| 9 · matching transfer | Drawer; place on the **right** | `02-receipts/transfer-2.jpg` · payment reference **842719** |
| 10 · misleading transfer | Drawer; place on the **left** | `02-receipts/transfer-1.jpg` · payment reference **842718**, bank transaction ID **842719** |

The energy receipt on PDF p. 19 is **not** either housing transfer. The upload JPGs are existing photographs of fictional receipts, not scans of the new print layouts. Match on the digits and field labels, never the order the app displays.

## Picture and sound setup

- **Camera:** landscape, rear 1× lens, 4K/25 if available. At 50 Hz, start with 1/50 s shutter; shoot 50 fps at 1/100 s only for paper falling or a slow turn. Check flicker on the laptop. Lock focus, exposure and white balance. Avoid cinematic blur, digital zoom, automatic lens switching and baked-in filters. Leave room for a 1080p crop.
- **Light:** soft window light from camera left. Expose for the face and keep detail outside the window. Switch off mixed overhead bulbs if they flicker. Shoot one neutral white sheet in the desk light for colour matching. Create the cooler panic and warmer recovery in post, not by moving lights.
- **Handles:** roll three seconds before and after every action. Slate the shot ID and take aloud, clap once on camera for sync, then pause. Capture 30 seconds of uninterrupted room tone with nobody moving.
- **Owl plates:** for every starred setup, record 12–15 seconds of the exact composition **without the actor**. Do not touch the tripod, focus, laptop lid, curtains, exposure or lighting between plate and performance. Also shoot a still from the camera and a reverse view of the light sources. Measure the laptop width and sill depth. A quick pass with a fist-sized grey object at each landing point gives the artist a shadow and scale reference; remove it before the clean take.
- **Eyeline:** put a temporary mark a palm above the sill and another just above the laptop corner. Look at the sill, blink once, follow the flight, then look at the screen. Repeat without marks if visible. Record a second version reacting only to a hoot so the cut works without character effects.

## Camera checklist

Durations are **raw footage per take**, not final screen time. A star means a clean plate is essential. Name files `A01_T01`, `A01_PLATE`, etc. Keep the original audio.

| ID | Seconds | Framing and performance | Edit cue |
| --- | ---: | --- | --- |
| A01 ★ | 15 | Locked wide, couch, relaxed shoulders, mug in right hand. Leave negative space above the mug. | Save the frame for A21. |
| A02 | 8 | Tight profile of first sip. Stop just before drinking. | Doorbell interrupts the sip. |
| A03 | 8 | Close on eyes shifting toward door, then cup touching table. | Cut on porcelain contact. |
| A04 | 10 | Over shoulder, hand on handle, open door. Keep the address outside frame. | Bell tail carries across cut. |
| A05 | 10 | Your POV down at eight loose sheets on the threshold. Pick them up, tenancy on top. | Fill frame with white paper. |
| A06 | 12 | Locked overhead, drop stack beside laptop. Shoot normal speed and 50 fps. | Paper impact starts the beat. |
| A07 | 12 | Close hand flipping dense pages. Pull sheet 4 halfway out. | Match the paper rectangle to an email. |
| A08 ★ | 15 | Over shoulder facing a clean desktop. React to three increasingly fast alerts. | Leave room beside face for composited mail. |
| A09 | 15 | Front medium. Read, squint, flip back, rub temple. No shouting. | Keep face centre, free space both sides. |
| A10 ★ | 15 | Locked close-up, freeze on the number, look up. Hold four seconds. | Digital push toward eyes; thoughts stop. |
| A11 | 12 | Medium profile, hear one hoot, turn to window slowly. | Wait before turning. |
| A12 ★ | 15 | Locked empty window, include sill and a foreground frame edge. | Owl perches here; shoot light reference. |
| A13 ★ | 15 | Reverse angle, look at mark, blink, trace owl from sill toward laptop. | Give the awkward blink a full beat. |
| A14 ★ | 15 | Desk three-quarter view, laptop open, free corner for landing. Repeat with actor leaning in. | Wing wipe to laptop, then actual screen. |
| A15 | 15 | Over shoulder, photograph sheet 4 with all four corners inside the viewfinder. | Cut on shutter. Capture the real photo too. |
| A16 | 12 | Insert of sheet 6. Finger stops at gift card and PIN; push it away. | Match the app warning, no real links. |
| A17 | 12 | Raise sheet 4 towards lens; hold amount and due date sharp. | Match to the digital notice, not the fee. |
| A18 | 10 | Turn toward drawer and open it. Say “Wait. I already paid this.” naturally. | Record a silent version as well. |
| A19 | 18 | Overhead, place 10 left, 9 right. Hold still for six seconds. Then point to each reference. | Shoot clean close-ups of both labels too. |
| A20 | 10 | Tight reaction. Exhale, shoulders drop, stack the papers neatly. | Paper tap resolves the rhythm. |
| A21 ★ | 15 | Same as A01. Sip, hear the bell again, glance at the owl, smile. | Same bell sample; no panic this time. |
| A22 | 25 | Presenter to lens, clean background, soft light, microphone close. | Deliver the verified Nexus close twice. |

## Edit timeline and human script

Record each quoted line separately. Directions are not spoken. The producer owns the clock: **first product interaction by 00:30**. These are creative targets, not event limits. If the recorded UI differs, change the narration, not the evidence.

| Time | Picture, cut and sound | Human voice |
| --- | --- | --- |
| 00:00–00:05 | A01–03. Birds, warm daylight, cup. Small **PAPERWORK PANIC 04%** graphic. Bell cuts the music mid-sip. | No narration. |
| 00:05–00:10 | A04–06. Handle, threshold, pile, desk impact. Meter **23%**. | No narration. |
| 00:10–00:16 | A07–09. Match cut to mail. Three alerts: **Electricity statement**, **Insurance renewal**, **FINAL PAYMENT NOTICE · €1,240**. Meter **47 → 68 → 84%**. | Breath and paper sounds. |
| 00:16–00:23 | A10. Push toward the eyes. Thoughts move at different depths, heartbeat accelerates. **99%**. Cut all sound for half a second. | Layer T01–T06 below; let the final question stand alone. |
| 00:23–00:29 | A11–14. A soft hoot. Owl blinks, human blinks. Wing crosses lens, warm light returns. Owl lands, looks down. **64%**. Push through the laptop to the actual site. | V01: “Meet Owly. The owl reads the fine print for you.” |
| 00:29–00:44 | S01–03. Drop the PDF immediately. Cut in A15 and the separate paste example, then back to actual progress and overview. **42%**. | V02: “When paperwork piles up, where do you start? Paste an email, take a photo, or drop in a PDF. Here are twenty-four pages of fictional household paperwork, running live.” |
| 00:44–00:55 | S04 and A16. Click the scam banner, show its reasons. Cut to print, underline the two warning signs. Push the page away. **31%**. | V03: “A small parcel fee looks harmless. But they're asking for a gift card and my PIN. Owly flags it and keeps the receipt check off this page.” |
| 00:55–01:07 | S05 and A17–18. Open housing notice. Highlight amount and date, switch to Greek, hold, return to English. Music catches. **48%**. | V04: “Here's the housing notice. Twelve hundred and forty euros, due January eighteenth. I can read the guidance in Greek.” A18, on camera: “Wait. I already paid this.” |
| 01:07–01:26 | A19 → S06. Upload both JPGs at once. First show equal amounts, then hold the labels and differing digits. **RIGHT DIGITS. WRONG FIELD.** **14%**. | V05: “Same recipient. Same amount. Both show eight-four-two-seven-one-nine. But on this one, that's the bank's transaction ID. The payment reference ends in eight. The other receipt has the right reference.” |
| 01:26–01:41 | S07. Show cited request, tick review, show enabled copy, remove the match. Hold the withdrawn state. No cut, speed change or overlay over controls. **04%** after proof. | V06: “Only the issuer can confirm the balance. Owly drafts a request to check it. I've reviewed it. Now remove the receipt.” Pause for the click. “No evidence, no claim.” |
| 01:41–01:52 | S08. Brief pipeline animation, then two legible proof cards. No decorative counters over the numbers. | V07: “Fireworks processes documents in parallel. Our code checks the evidence. Across five inputs repeated five times, we found the notice every time.” |
| 01:52–02:05 | A22 and S09, then A20–21 over the end of the same voice. Bell, knowing glance, logo. End on the speaker's example. | V08: “We used [agent] with [model option] to [task]. My favorite feature about Fireworks Nexus is [feature]. For example, [specific change and how we tested it].” |

### Voice pickups and sound library

Record the six thoughts **in your own voice** as separate takes, once quietly and once urgently. Leave a second of silence between lines. T01 “When is this due?” · T02 “Have I already paid this?” · T03 “What does this even mean?” · T04 “Is this a scam?” · T05 “What if I miss the deadline?” · T06 “What am I supposed to do with all this?” Use T01–05 as overlapping fragments; keep T06 centred and intelligible. No need to fit six full spoken sentences into seven seconds.

- Record V01–08 after the live capture, two takes each: one conversational, one tighter. Aim for 130–145 words per minute. If a line overruns, shorten it. Keep A18 as sync dialogue or replace with your own clean pickup, never both.
- Record WAV, 48 kHz/24-bit if possible, mic 15–20 cm away, slightly off-axis. Peak around -12 to -6 dBFS. Use a soft room, not an empty kitchen. Keep unprocessed originals. Listen for clipping and hum before wrapping.
- Capture isolated sounds: cup down, handle, two doorbell rings, paper drop, page flick, drawer, keyboard, click, quiet exhale. Record three clean versions. Use original or licensed music, hoot and effects. Save licence details privately. Keep the heartbeat subtle, notifications short and music beneath speech.
- **V08 is not ready until the builder fills it in.** Confirm the real coding agent, registered model option and a task backed by a sanitized session or diff. For example, if supported by the actual session, show the failing receipt check and its regression test. Keep this close to 28 words. Record a longer standalone version for safety. Runtime API calls are not proof of coding-agent use. No extra spoken tagline after the example.

## Screen capture: the evidence track

Use a fresh browser profile with large readable text, no bookmarks, extensions, account names, private tabs, calendar or autofill. Record the whole desktop at native resolution, at least 1920×1080. Capture the cursor. Keep a clean, continuous original from file selection through withdrawal. Record separate slow inserts with two-second holds before and after clicks. No cursor circles over numbers.

From the repo root with Node 22.18+ and Playwright Chromium available:

```sh
npm --prefix app ci
npm run demo:check
```

This builds and rehearses locally with a stubbed model and generates `dist/owly-demo/`. `npm run demo:kit` only regenerates assets. The kit's `RUN-OF-SHOW.md` is the [short payment-first alternative](PITCH.md), not this cinematic cut. The printed bookstore pack is already in hand; do not print the kit again. The hosted walkthrough uses real model calls and may incur costs. Use fictional inputs only; extracted text leaves the browser.

| ID | Capture in order | Hold for the editor |
| --- | --- | --- |
| S01 | [Landing page](https://meetowly.com/) → [app](https://meetowly.com/app). Record a clean hero and a second take starting directly at intake. | Brand, one input box, cursor clear. |
| S02 | Separate takes: photograph sheet 4, upload the actual image; paste `extras/invoice.txt` and read it. Reset between takes. | Show these as alternative inputs, not one merged run. Do not use the email to match housing transfers. |
| S03 | Select `dist/owly-demo/01-household.pdf` in intake. Preserve processing, total pages, document rows and timing. Open tenancy → **Page by page** → **All documents** for an optional insert. | Use the real grouped count. It varies. If time is condensed, label the cut and keep measured timing visible. |
| S04 | Click the warning for **page 16**. Show the actual reasons on its document page. Return via **All documents**. | No invented warning or mock approval. If the model misses it, don't claim detection. |
| S04b | On the overview, under **Ask your papers**, type **When does my home insurance renew, and what will it cost?** The uploaded kit filename does not activate the built-in sample suggestions. Hold on the actual answer, highlighted line and elapsed time. Click a second page chip only if present. Then ask an unanswerable question. | Keep dropped-sentence notices in frame. Only show “Nothing was guessed” if returned. |
| S05 | Open the **page 9** row, then **Open checked card** if available. Show printed evidence, not the conditional EUR 45 fee as the amount due. Try ΕΛ, capture what changes, return to EN and the overview. | If only interface copy changes, say “I can switch the controls to Greek.” Do not imply a full translation. |
| S06 | Use **Check your receipt** on the payment notice. Select `02-receipts/transfer-1.jpg` and `transfer-2.jpg` together. Film the real reads and comparison. | Match by field, not order. If selecting the conflict for an insert, reselect the supported match before review. |
| S07 | Read the actual reply. Check **I have reviewed this draft**. Show **Copy reply** enabled. Click **Remove** on the supported receipt. Keep recording until withdrawal and lost export controls are unmistakable. | Capture two extra seconds. Do not send or pay. If controls are far apart, scroll smoothly in the same take. |
| S08 | Show `proof-reader.png` then `proof-receipts.png` full frame. Label **Earlier live evaluations**. | Reader: 25/25 runs, five repeated inputs; not 25 distinct documents. Receipt comparison: 7/8 eligible matches, 0/16 false matches, post-fix rerun, not blind. |
| S09 | Record one genuine, redacted Nexus coding example with the relevant test result. Match it to A22. | Crop credentials, personal paths, account details, private usage data and unrelated chats before sharing. |

If you want **the exact paper-to-screen transition**, try your new photographs of sheets 10 and 9 in a separate rehearsal. If they don't read cleanly, show the real retake or switch to the existing JPGs and say “Here are two receipt photos.” Don't patch a verdict. Keep an earlier complete live take as a labelled backup. [Offline playback](PITCH.md) is rehearsal material, not a substitute for a real run.

## Post-production blueprint

**Build a complete cut without effects first.** Sync the clap, select reactions and construct the uninterrupted product story. Lay down scratch human audio, then replace with the final recorded takes. Lock timing before rendering a flight. If an effect distracts from a field label, remove the effect.

1. **Panic meter.** In Remotion or the editor, draw a thin segmented gauge reading `PAPERWORK PANIC`, never a medical reading. Anchor it to the same upper corner with 6% margins. Animate each rise over 5–8 frames with a tiny overshoot, each fall over 12–18. Use ink blue, amber and a restrained red, plus a number. Move it out of the way entirely for evidence. These are editorial graphics, not Owly UI.
2. **Inbox and thoughts.** Track the laptop plane in A08. Add three original fictional mail cards, no real inbox or logos. Make the last alert larger, not louder. Push A10 from 100% to 145% using the 4K source. Mask the head so two thoughts pass behind it and one in front, never across the eyes. Desaturate slightly, narrow the stereo field, then drop to room silence for 12 frames.
3. **Owl.** Build an original stylized model from the [team mascot](img/owl.svg): white and lavender feathers, amber eyes, short wings and tiny feet. In Blender, match the sill perspective, measured scale and real light. Use the plate for camera matching and shadow catchers on the sill and laptop. Animate perch → blink → head tilt → two wingbeats → near-lens wipe → landing with slight compression → look down. Render transparent image sequences and shadows separately. Occlude behind the real window frame, match blur and grain, and transition into the existing pixel mark on screen. Never fly a physical prop near the actor.
4. **Fallback.** If 3D looks pasted on, animate the existing team owl with a blink, tilt and short hop over the clean plate. If event guidance disallows character effects or time runs out, use the hoot, human reaction and real landing-page owl. Keep the same timing and human footage. Verify permitted effects before final export.
5. **Screen edits.** Use one deliberate push per discovery, easing in and out over 8–12 frames. Match the paper edge to the PDF edge. In the receipt insert show both recipient names, then both amounts, then the actual label and six digits from each photo. Hold the final **8** and **9** for two seconds; connect the misleading transaction ID to the notice with a thin line. Never replace or retype the evidence. Follow immediately with the actual UI verdict.
6. **Architecture.** Keep it to four seconds: browser PDF text/OCR → classify page batches → group documents → summaries and checked cards in parallel → receipt comparison after user action. Label as an illustration. Show the two existing proof cards for at least three seconds each. If space is tight, cut the illustration rather than rushing the numbers. [Reader report](../evaluation/stack-benchmark.md) · [Receipt report](../evaluation/cases/latest.md).
7. **Finish.** Restore warmth gradually, not with a flash. Match A21 to A01 exactly. Return the bell quietly after the final spoken example, blink, smile, hold the wordmark for one second. No new spoken sign-off. Mix for speech first, listen on a phone in mono, avoid sudden peaks. Add human-checked captions with high contrast, at most two lines, moved away from figures and buttons. Export a 1080p H.264 MP4 with AAC audio and a separate caption file; retain the full-resolution master.

## Promo handoff and final gate

Keep raw media **outside this public repo**. Deliver one private folder with `01-camera/`, `02-plates/`, `03-screen/`, `04-voice/`, `05-sound/`, `06-references/` and `07-exports/`. Include a take log: ID, preferred take, duration, frame rate, notes, uploaded file names, build revision, real wait times and any missing pickup. Use original files, not messaging-app recompressions. Back up before clearing the camera.

- [ ] Before leaving the location: play back the blink, plate alignment, repeated couch framing, receipt digits and audio. Make sure both receipt labels are sharp enough to read on a phone.
- [ ] For a shorter promo, cut desk inserts first. Preserve the real input and the uncut removal. Keep this edited promo separate from the judging take.
- [ ] Before export: every spoken result matches the screen, sample and live footage are distinguished, no false speed claims, no bracketed placeholders, no synthetic narration, no personal information or private Nexus proof. Show the actual speaker and end with the concrete favorite-feature example.
- [ ] Watch the exported file once muted and once on a phone speaker. Ask someone new: “Which receipt was wrong, why, and what happened when the right one was removed?” If they cannot answer, shorten the opening and lengthen those holds.
- [ ] Archive this promo separately from the take selected for judging.
