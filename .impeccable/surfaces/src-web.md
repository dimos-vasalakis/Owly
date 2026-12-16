---
version: 1
slug: "src-web"
primary_target: "src/web"
related_targets: []
---

# PlainPaper web app (src/web)

Scope: every screen of the web app: intake, processing, result (action card + source letter), failure/refusal states, guided appeal workflow, export gate, header and display settings.
Mode: operate.
Audience: hackathon judges and demo-video viewers first; underlying users are seniors, caregivers, second-language and low-vision readers.
Job: understand a letter and know what to do by when, seeing the source line behind each fact.
Constraints: PRODUCT.md accessibility floor; high-contrast and large-text modes stay first-class; all data synthetic and labelled. Built on origin/main's components (a11y-audited in #44); visual layer replaced.

## Direction contract

THESIS: The action card is one document, not a stack of boxes. A calm, precise product surface at the craft level of Linear and Stripe, where hierarchy comes from type, spacing and hairlines; colour is spent only on state. Refuses the tinted-callout card soup and the warm-cream AI default.

OWN-WORLD: Cool neutral ground (#f7f8fa) with white surfaces and 1px cool-grey hairlines; one ink-blue accent (#3146d6) for primary actions, links, selection and evidence; status red/amber/green only on icons and short status text, never as filled boxes except true safety alerts. Geist at 600 for headings with tight tracking, 400 body, tabular figures. Rectangular 6px tags instead of pills, 10px panel radius, a single hairline shadow.

STORY: Visitor pastes or picks a sample from a clean grouped list, watches the three checks, lands on one action card: title, urgency and sender, plain summary, key facts in one ruled row, numbered steps, risks side by side, what was confirmed. Each fact's "Show in letter" highlights its line in the letter beside the card.

FIRST VIEWPORT: Result: slim toolbar (back, letter name, origin and verification as plain text); left a single white card starting with a 30px title, urgency line, From line, summary, then the key-facts row; right the sticky original letter on a white sheet. Intake: 42px headline and lead on the left, the composer on the right with a blue primary action; sample lists begin below.

FORM: Standing exit, the category standard played straight. seed: none (pinned) "Replace the look: quiet neutral product UI: white/grey, one accent colour, minimal decoration (Stripe or Linear style)".

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
