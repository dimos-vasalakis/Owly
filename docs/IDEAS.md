# Idea catalog and decision matrix

Date: 2026-12-15. Current phase: **idea selection**, not committed implementation.

Purpose: let the team compare the real options before locking the build. Scores are risk-adjusted for this specific event: six days, Indie weights, open-weight-only lane, human one-take demo, social-impact directive.

Weights: user value /40, technical execution /30, demo /25, docs /5.

## Decision rule

We are not choosing the “coolest” idea. We are choosing the idea with the best product of:

```text
user value × feasible technical depth × demo reliability × sponsor fit × safety
```

A technically dramatic idea loses if it cannot be demoed safely and reliably.

---

## Candidate 1 — PlainPaper Access

**One line:** confusing official paperwork becomes a verified plain-language action card.

**Users:** seniors, immigrants, low-literacy readers, blind/low-vision users, cognitively overloaded users, ordinary people facing bureaucracy.

**Demo:** upload a threatening synthetic insurance/official letter → get deadline, amount, actions, consequences, source evidence → upload cropped version → system refuses to invent the deadline.

**Nexus angle:** runtime multimodal extraction through `model=auto`; visible served-model/cost/latency receipts; structured JSON schema; deterministic validation.

**Strengths:**
- direct social impact;
- broad user value;
- controlled one-take demo;
- failure handling naturally visible;
- accessibility-first;
- strong trust architecture.

**Risks:**
- generic document summarizer market is crowded;
- must prove verified-action differentiation quickly;
- Greek OCR/document fixtures need care.

**Score:** **91/100**

**Current recommendation:** strongest headline.

---

## Candidate 2 — MailMate Access

**One line:** blind-first print-mail companion that reads letters and converts them into action guidance.

**Users:** blind/low-vision users first, then seniors and low-literacy users.

**Demo:** photograph a letter → accessible reading + action card + large-text/screen-reader output.

**Nexus angle:** vision-language extraction through `auto`, routing/cost receipts, validation.

**Strengths:**
- strongest explicit blind/low-vision alignment;
- emotional and understandable demo;
- overlaps PlainPaper pipeline.

**Risks:**
- Seeing AI, Be My Eyes, Lookout already read text;
- differentiation must be action extraction, not OCR;
- camera capture makes live demo less controlled;
- read-aloud may create confusion with the assumed AI-video/voice prohibition (later found unsourced) even if product speech should be allowed.

**Score:** **82/100**

**Verdict:** strong variant of PlainPaper, not separate enough unless team wants blind-first positioning.

---

## Candidate 3 — AccessBridge

**One line:** consent-first accessibility agent that helps people complete bureaucratic web tasks without silently acting for them.

**Users:** blind/low-vision users, motor-impaired users, cognitively overloaded users, seniors.

**Demo:** local mock benefits form → agent explains steps → fills non-sensitive draft fields → stops at final submit → asks human → produces receipt.

**Nexus angle:** model interprets page state and proposes next action; deterministic policy gate validates; routing/cost captured.

**Strengths:**
- direct accessibility mission;
- bigger technical wow than document extraction;
- strong human-approval/trust story.

**Risks:**
- browser automation complexity;
- policy gate complexity;
- many failure modes;
- one-take demo fragile;
- requires reliable mock service;
- scope much larger.

**Score:** **80/100**

**Verdict:** best ambitious future direction or hybrid stretch. Not safest v1 headline.

---

## Candidate 4 — Arcy-style connector factory, safe scoped version

**One line:** automatically turn permitted web/app workflows into agent-callable tools, with evidence, policy gates, and human approval.

This is not a direct hidden-endpoint abuse clone. It is the buildable safe version of the Arcy insight.

**Users:** developers/power users directly; ordinary users indirectly if connectors serve accessibility tasks.

**Demo:** local mock service or permissioned demo account → system maps workflow → generates MCP/tool interface → agent performs safe reversible action → receipt shows exactly what happened.

**Nexus angle:** model inspects workflow/state and generates connector schema; deterministic policy verifier decides whether tool execution is safe.

**Strengths:**
- originality/ambition high;
- strong technical wow;
- agent-infrastructure narrative;
- measurable state changes.

**Risks:**
- user value weaker for ordinary people;
- sponsor fit less direct: VM/browser fleet does not prove Nexus;
- safe scope is much less dramatic than original Arcy;
- hidden endpoint/anti-bot shape is legally and operationally risky;
- public repo raises abuse concerns;
- fragile live demo.

**Score:** **77/100**

**Verdict:** technically tempting, but not best match unless team consciously prioritizes technical spectacle over social-impact user value.

---

## Candidate 5 — Direct Arcy clone

**One line:** reverse-engineer hidden app endpoints and expose them as agent/MCP tools, including real account actions.

**Strengths:**
- most dramatic version;
- proven winner shape in Arctic;
- real-world state changes.

**Critical risks:**
- terms-of-service/account/platform abuse exposure;
- payment/message/action risk;
- credential/session risk;
- CAPTCHA/anti-bot fragility;
- unsafe public demonstration;
- weak social-impact fit;
- Nexus not causal.

**Score:** **71/100**

**Verdict:** not recommended. If team wants Arcy energy, use Candidate 4 or AccessBridge instead.

---

## Candidate 6 — AppealPack

**One line:** upload insurance denial/medical bill → receive deadline, evidence checklist, appeal letter draft.

**Users:** patients, caregivers, ordinary people facing denials or medical bills.

**Demo:** denial letter becomes ready-to-review appeal artifact with deadline and citations.

**Strengths:**
- extremely concrete transformation;
- emotional user value;
- artifact output easy to show.

**Risks:**
- crowded 2026 market;
- medical/legal liability;
- US-centric unless localized;
- must avoid inventing law or medical claims.

**Score:** **78/100**

**Verdict:** strong fallback if PlainPaper prototype feels too broad.

---

## Candidate 7 — Medicine Shortage Early Warning

**One line:** warn patients/pharmacists which medicines are likely to run short and explain alternatives/actions in plain language.

Inspired by Arctic finalist Shortcast.

**Users:** patients, caregivers, pharmacists.

**Demo:** medicine search → forecast risk, evidence, return-date confidence, what to ask pharmacist/doctor.

**Strengths:**
- real health/social value;
- measurable backtests;
- deterministic data + model explanation fits trust architecture.

**Risks:**
- data acquisition dominates;
- Greek/EU data complexity;
- less direct accessibility angle;
- model/Nexus role less central;
- demo less emotionally immediate unless localized well.

**Score:** **82/100**

**Verdict:** strongest non-paperwork alternative, but data risk high.

---

## Candidate 8 — Caregiver Paperwork Radar

**One line:** shared family/caregiver dashboard that turns elder paperwork into deadlines, responsibilities, and action checklists.

**Users:** adult children/caregivers supporting elders.

**Demo:** upload letter → assign action to family member → deadline countdown and evidence.

**Strengths:**
- strong human story;
- real caregiver pain;
- natural collaboration angle.

**Risks:**
- privacy/account-sharing complexity;
- workflow surface bigger than core AI extraction;
- demo can feel like task manager unless care is taken.

**Score:** **79/100**

**Verdict:** viable PlainPaper extension, weaker as standalone v1.

---

## Candidate 9 — FormPilot Access

**One line:** disability-first copilot for government/benefit forms.

**Users:** people with disabilities, seniors, immigrants, low-literacy users.

**Demo:** complex form becomes guided plain-language interview with validation and review.

**Strengths:**
- direct accessibility;
- high impact;
- useful artifact.

**Risks:**
- form variability;
- severe cost of wrong guidance;
- long interaction flow hard to demo in one take;
- legal/bureaucratic edge cases.

**Score:** **76/100**

**Verdict:** meaningful but risky. Could be a PlainPaper v2 feature.

---

## Candidate 10 — AccessEcho

**One line:** reconstruct aphasic or nonstandard speech into intended meaning for AAC users.

**Users:** nonspeaking/minimally speaking users, people with aphasia or speech disabilities.

**Strengths:**
- huge direct disability impact;
- emotionally powerful.

**Risks:**
- requires real speech data and validation;
- high ethical risk if wrong;
- voice output ambiguity with the assumed video rules (later found unsourced);
- impossible to validate responsibly in six days.

**Score:** **70/100**

**Verdict:** important future problem, not responsible for this sprint.

---

## Candidate 11 — AccessWeb

**One line:** rewrite inaccessible public-service webpages into plain, keyboard/screen-reader-first flows.

**Strengths:** clear accessibility mission.

**Risks:** crowded overlay/browser-mode space, cross-site reliability hard, security/DOM complexity.

**Score:** **68/100**

**Verdict:** weak v1 unless narrowed drastically.

---

# Decision matrix

| Rank | Candidate | User | Tech | Demo | Docs | Total |
|---:|---|---:|---:|---:|---:|---:|
| 1 | PlainPaper Access | 36 | 27 | 23 | 5 | **91** |
| 2 | MailMate Access | 34 | 23 | 21 | 4 | **82** |
| 2 | Medicine Shortage Early Warning | 34 | 23 | 21 | 4 | **82** |
| 4 | AccessBridge | 34 | 20 | 22 | 4 | **80** |
| 5 | Caregiver Paperwork Radar | 32 | 22 | 21 | 4 | **79** |
| 6 | AppealPack | 33 | 21 | 22 | 4 | **78** |
| 7 | Arcy-style safe connector factory | 25 | 25 | 22 | 5 | **77** |
| 8 | FormPilot Access | 32 | 19 | 21 | 4 | **76** |
| 9 | Direct Arcy clone | 20 | 25 | 22 | 4 | **71** |
| 10 | AccessEcho | 35 | 14 | 17 | 4 | **70** |
| 11 | AccessWeb | 30 | 15 | 19 | 4 | **68** |

## Current recommendation

**PlainPaper Access** remains the best fit.

But the team should explicitly choose among three honest lanes:

1. **PlainPaper core** — safest winning fit.
2. **PlainPaper + AccessBridge roadmap** — same headline, more ambitious future narrative.
3. **Arcy-style connector factory** — more technical spectacle, weaker social/user fit.

## Team input format

Each teammate should answer:

```text
Vote: PLAINPAPER / ACCESSBRIDGE / ARCY-SAFE / OTHER
Rank top 3:
Strongest reason:
Biggest risk:
What I can own if we choose this:
```

Decision owner: Nikolas. Team input informs, but deadline discipline matters.
