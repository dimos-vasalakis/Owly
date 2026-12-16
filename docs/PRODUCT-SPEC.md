# PlainPaper Access product spec

## Problem

Official documents often use defensive, compressed, or legalistic language. People who are tired, blind or low-vision, reading in a second language, cognitively overloaded, or simply unfamiliar with bureaucracy can miss deadlines, pay incorrect amounts, ignore real obligations, or panic over routine letters.

Existing tools usually do one of two things:

- read or summarize the document, but do not turn it into safe action;
- extract actions, but hide uncertainty and make verification difficult.

## Product thesis

A useful system must make the next action obvious while making the evidence boundary visible.

The product should never imply certainty it cannot support.

## Target users

Primary:

- seniors and caregivers handling official mail;
- immigrants and second-language readers;
- low-literacy readers;
- blind and low-vision users;
- people with cognitive disabilities or attention fatigue.

Secondary:

- ordinary people facing insurance, tax, hospital, utility, rental, school, or government documents.

## Core user story

A person receives a threatening-looking letter. They paste its text (v1 prototype; photo and PDF are roadmap). Within seconds they see:

- what it is;
- whether it needs action;
- the exact next steps;
- the deadline and consequence;
- the amount and sender if present;
- which lines in the original support those facts;
- anything the system could not verify.

### Optional next step

For one supported task type, the card can lead into a guided action workflow on a permissioned or mock portal: explain each field, draft only values the user approves, stop before submission, and show a receipt. This is stretch scope with explicit kill criteria; see [`decisions/0002-plainpaper-plus-action.md`](decisions/0002-plainpaper-plus-action.md).

## V1 input types

- pasted text or a `.txt` file (browser demo).

Not in the v1 browser demo, by decision
[0003](decisions/0003-v1-text-only-browser-intake.md):

- PDF and phone photo/scanned image. Local extraction is proven by the macOS
  intake CLI (`evaluation/intake/`). A separate, owner-approved local judge cut
  allows one synthetic JPEG/PNG at a time on the loopback macOS host when
  photo intake is explicitly enabled in the dev UI and proxy. The production
  browser build stays text-only. The local cut has no
  photo-mode sharing or appeal prefill, and no approved phone origin. Desktop
  upload is the fallback. This exception is not a public v1 capability claim.

English and Greek fixtures first.

## V1 output contract

The action card should contain these fields, even if some are `null` or `unknown`:

```json
{
  "document_type": "string|null",
  "summary_plain_language": "string",
  "urgency": "act_now|act_soon|review|file_only|unknown",
  "deadline": {
    "date": "ISO-date|null",
    "evidence": "string|null",
    "confidence": "high|medium|low|unknown"
  },
  "amounts": [],
  "sender": {"name": "string|null", "evidence": "string|null"},
  "required_actions": [],
  "things_not_to_do": [],
  "warning_signs": [],
  "questions_for_a_human": [],
  "evidence_links": [],
  "uncertainties": [],
  "failure_state": "none|needs_better_scan|needs_human_review|conflicting_information"
}
```

Exact schema can evolve, but `unknown` must be representable. Do not force the model to invent values.

## Trust architecture

Documents are untrusted input. They can contain misleading instructions, malformed text, OCR artifacts, or adversarial content. The system must not let document text override product instructions.

1. Model performs extraction and plain-language drafting.
2. Deterministic validators check:
   - date parsing and deadline arithmetic;
   - amount consistency;
   - required schema fields;
   - evidence span presence in source text;
   - conflicting dates or amounts;
   - OCR confidence and missing/cropped content signals.
3. UI separates:
   - verified extraction;
   - model interpretation;
   - uncertainty;
   - user confirmation.
4. Human approves any letter or reply before export.

## Failure states to design first

- blurry image;
- cropped page;
- multi-page document with missing pages;
- handwritten or low-quality scan;
- two conflicting deadlines;
- no deadline found;
- unsupported language or document type;
- model timeout;
- model returns malformed JSON;
- extraction evidence not present in source;
- OCR text empty or garbled.

Each state needs copy a non-technical user can act on.

## Accessibility requirements

- Semantic HTML first.
- All core actions keyboard reachable.
- Visible focus state.
- High-contrast mode.
- Large-text mode.
- Screen-reader-friendly heading/order/labels.
- No color-only meaning.
- Avoid flashing or motion dependence.
- Output must remain understandable when read linearly by a screen reader.

## V1 acceptance checks

A build is not demo-ready unless:

- one clean English fixture produces a complete action card;
- one clean Greek fixture produces a complete action card;
- one blurry/cropped fixture produces a safe failure state rather than invented certainty;
- malformed model output is caught and shown as a recoverable failure;
- every displayed extracted fact has either source evidence or an uncertainty label;
- keyboard-only flow reaches upload, result, and restart;
- one action workflow reaches a review state and refuses to submit without explicit approval;
- a changed-page fixture produces a safe stop with a plain-language explanation;
- setup steps in README allow a fresh evaluator to run locally.

## Action workflow boundaries

- permissioned or mock portals only;
- no credentials, card numbers, or session cookies entered by the agent;
- no CAPTCHA or anti-bot bypassing;
- no silent or automatic submission, payment, or filing;
- a deterministic policy gate decides whether an action is allowed;
- a human approves every consequential step.

## Non-goals for v1

- professional legal/medical/financial advice;
- automatic filing or sending;
- arbitrary third-party websites or general browser automation;
- more than one action workflow;
- broad document-chat capability;
- account system;
- persistent storage of sensitive documents;
- unsupported claims of accessibility-community endorsement.
