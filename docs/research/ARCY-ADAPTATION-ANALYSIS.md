# Arcy adaptation analysis

Date: 2026-12-15. Question: should we abandon PlainPaper Access and build an Arcy-inspired agent instead?

Short answer: **not recommended as the headline entry**. The underlying insight is strong, but the direct Arcy shape does not fit this event, this owner directive, or a safe six-day public build. A safer accessibility adaptation is worth documenting as a future direction or stretch concept.

## What Arcy proved at Arctic Express

Arcy won because it turned hidden web/mobile application endpoints into agent/MCP interfaces and demonstrated consequential real-world actions. Publicly reported scale:

- about 1,300 cloud VMs;
- about 2,000 endpoints indexed;
- live demonstrations involving messages, orders, and payments;
- self-healing integrations when endpoints changed.

That was an excellent fit for Arctic Express because the sponsor bundle rewarded aggressive agent infrastructure, VM fan-out, payment rails, and visible operational scale.

## Why direct Arcy is weaker here

### 1. Sponsor fit changes

Arctic rewarded Boat VM scale. Fireworks rewards Nexus model routing, open-weight model usage, cost/latency evidence, and working software built quickly.

A VM fleet does not prove Nexus value. Nexus would be incidental rather than causal.

### 2. User fit changes

Direct Arcy mainly serves developers, power users, and agent builders. The Indie rubric gives **40%** to user value. Our owner directive is stricter: social impact first, especially ordinary people, accessibility, blind/low-vision users, people with disabilities, and people locked out of the digital world.

### 3. Risk surface is much worse

A direct Arcy clone involves hidden endpoint reverse engineering, anti-bot-sensitive automation, account actions, messages, orders, or payments. Those are high-risk areas:

- platform terms-of-service exposure;
- account suspension risk;
- payment/financial-action risk;
- credential/session security risk;
- consent and abuse risk;
- public-repo disclosure risk;
- demo failure risk from changing endpoints, bot controls, login walls, or CAPTCHAs.

A hackathon win in one sponsor context does not make the same risk profile appropriate here.

### 4. Demo performance risk

Our chosen demo is human-recorded, one-take performable, with no AI-generated video/voice; the official rules do not require or ban this (recheck 2026-12-15). A live account automation demo has too many uncontrollable dependencies: login state, anti-bot systems, network reliability, changing page structure, payment confirmation, and platform throttling.

PlainPaper’s demo can be controlled with synthetic documents while still showing real inference and real failure handling.

### 5. Evidence problem

The original winning Arcy repository is currently private/unavailable. Public descriptions prove the outcome but not enough implementation detail to treat it as a reusable blueprint.

## What is worth stealing

Do not copy the hidden-endpoint/anti-bot shape. Steal the underlying insight:

> Much of the digital world is inaccessible because services expose no safe machine interface, and people are forced to operate hostile interfaces manually.

That insight can serve accessibility directly.

## Candidate adaptation: AccessBridge

**One line:** a consent-first accessibility agent that helps a person understand and complete a digital task on a public-service, benefits, healthcare, utility, or banking website, while stopping before any irreversible action.

### Target users

- blind and low-vision users;
- people with motor impairments;
- people with cognitive disabilities or attention fatigue;
- seniors and second-language readers;
- people who panic when faced with bureaucratic web flows.

### Example task

A person must renew a benefit, update a utility account, or respond to an official request. The site is confusing. AccessBridge:

1. reads the page structure;
2. explains where the person is in plain language;
3. identifies required fields and documents;
4. drafts values only from user-approved information;
5. explains consequences;
6. asks before every consequential click;
7. stops before final submission/payment unless the person explicitly approves;
8. produces an evidence receipt of what was done and what remains.

### Hard boundaries

- no hidden-endpoint reverse engineering;
- no anti-bot bypassing;
- no CAPTCHA bypassing;
- no password or card-number entry by the agent;
- no silent submission;
- no real payment in demo;
- no real account automation in v1;
- use local mock services, demo sites, or permission-cleared accounts only.

### Architecture sketch

```text
visible browser/page state
        ↓
accessibility tree + DOM extraction
        ↓
Nexus Auto model proposes next safe step
        ↓
deterministic policy gate
  - allowed action?
  - irreversible?
  - credentials involved?
  - submission/payment?
  - page changed unexpectedly?
        ↓
human confirmation when required
        ↓
browser action or safe stop
        ↓
evidence receipt + control-room log
```

This is the same winner architecture as PlainPaper: model proposes, deterministic code verifies, human approves.

### Failure states that must be designed first

- login wall;
- CAPTCHA or bot check;
- page structure changed;
- ambiguous form field;
- missing user information;
- destructive/irreversible button detected;
- payment screen detected;
- timeout;
- model proposes forbidden action;
- accessibility tree incomplete;
- site terms or robots policy disallows automation.

A safe stop is success in many of these states.

### Demo shape if chosen

Best ethical demo: local mock public-service form or permissioned demo site.

1. Show confusing multi-step form.
2. Agent explains current step in plain language.
3. Agent fills non-sensitive draft fields.
4. Agent reaches final submit page.
5. Agent refuses to submit silently and asks the person.
6. Person explicitly confirms or cancels.
7. Receipt shows model, cost, latency, validations, and all actions.

This is theatrical, but fragile. It requires browser automation, policy gating, page-state extraction, accessible narration, reliable mock infrastructure, and careful safety copy.

## Scoring against this event

Risk-adjusted for six days, Indie weights, social-impact directive, and one-take demo constraints.

| Candidate | User /40 | Tech /30 | Demo /25 | Docs /5 | Total | Read |
|---|---:|---:|---:|---:|---:|---|
| PlainPaper Access + control room + hostile-document defense | 36 | 27 | 23 | 5 | **91** | Best overall fit. Controlled demo, direct accessibility, strong failure-handling story. |
| AccessBridge, consent-first accessibility web agent | 34 | 20 | 22 | 4 | **80** | Potentially bigger wow, but implementation and safety complexity are high. |
| Direct Arcy clone | 20 | 25 | 22 | 4 | **71** | Technically dramatic but weak social/user fit and unacceptable operational risk. |
| Public API/MCP mapper for civic services | 27 | 21 | 18 | 4 | **70** | Safer, but less emotionally compelling and depends on available official APIs. |
| Physical-world booking/accessibility concierge | 32 | 17 | 21 | 4 | **74** | Big accessibility need, but voice/telephony/consent risks and demo-rule ambiguity. |

## Decision recommendation

Keep **PlainPaper Access** as the headline entry.

Treat **AccessBridge** as either:

1. a documented future direction in the submission narrative;
2. a stretch experiment only after PlainPaper core is stable;
3. a separate later project where browser-agent safety can be designed properly.

Do not pursue a direct Arcy clone for this event.

## Questions for teammates

1. Does AccessBridge feel meaningfully more compelling than PlainPaper Access despite higher risk?
2. Can anyone commit to owning browser automation and policy gating full-time before Dec 18?
3. Can we create a reliable mock public-service flow quickly enough?
4. Are we comfortable that a browser-agent demo remains one-take performable?
5. Should AccessBridge be documented as the product roadmap rather than the v1 scope?

## Bottom line

Arcy is evidence that judges reward consequential agent systems. It is not evidence that this entry should become a hidden-endpoint automation product.

The winning transfer is architectural, not literal:

```text
real-world task
+ visible evidence
+ strict action boundaries
+ deterministic policy gate
+ human approval
+ measurable cost/latency
```

PlainPaper already gives us a safer controlled surface for that architecture. AccessBridge is the credible next step, not the safest v1.
