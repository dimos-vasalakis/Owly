# Cross-hackathon winner synthesis

Date: 2026-12-15. Purpose: test whether Arctic Express and Fly.io Hacksgiving winners suggest a better concept than PlainPaper Access, and extract implementation patterns worth stealing.

## Arctic Express winners

Source: local vault research, `02-Projects/arctic-express-research`.

### 1st: Arcy

Hidden web/mobile app endpoints exposed as MCP interfaces. Used about 1,300 cloud VMs, indexed 2,000+ endpoints, and demonstrated real actions such as messages/orders/payments.

Winning pattern:

- enormous legible scale;
- externally verifiable state changes;
- hostile integration environment handled as engineering;
- sponsor infrastructure causal to the result.

### 2nd: CircuitFork

Parallel PCB layout exploration. 100 layout ideas produced six checked editable KiCad designs in under seven minutes at about $0.04 direct cost.

Winning pattern:

- population search plus human selection;
- cost quoted before compute fan-out;
- professional artifacts, not just text;
- visible worker failures increased credibility.

### 3rd: Manta

Dataset acquisition/control plane with jobs, workers, source provenance, review loops, licensing and cost accounting.

Winning pattern:

- job control plane rather than one-shot generator;
- provenance and correction loops;
- cost/source visibility;
- durable infrastructure pain.

### Other useful Arctic signals

- **Shortcast:** medicine-shortage forecasting for pharmacies. Concrete health value, real public data, backtests, deterministic rules, pharmacist remains final authority.
- **Tervas:** sourced business-risk memos. Every judgment linked to evidence; human decides.
- **Find Your Pet:** lost-pet monitoring and image matching. Emotional consumer value, but hard vision accuracy risk.
- **FindLand:** agents act in the physical economy through phone/email/form interfaces. Big vision, but voice/automation risk.
- **AsItWas:** proves what a web page used to say. Strong evidence product, less accessibility aligned.
- **Clawback/Truesale:** consumer price evidence and savings. Ordinary-person value, but commerce-data noise and weaker accessibility alignment.

## Fly.io Hacksgiving winners

Fly.io Hacksgiving ran Nov 23–29, close in time but not the same dates as this buildathon. Over 300 submissions.

### Grand Prize: Airlock

A document-filing agent for bills, paystubs and contracts. Untrusted documents opened in an isolated VM with no credentials/network egress. A second component calls connectors. AI proposes, deterministic code decides, human approves sensitive actions. Red-team drill proves hostile code trips alarms and the environment restores.

Relevance: strong validation for PlainPaper’s trust architecture. Not a collision on mission: Airlock files documents safely; PlainPaper Access turns documents into accessible, verified action.

### Second: Commander Commander Commander

A Magic: The Gathering opponent/coach that plays a real paper deck, speaks across the table, tracks rules, cites rule numbers, and remembers player habits.

Winning pattern: deep domain rules + memory + personality + live interaction. Less relevant socially, but proves judges reward products that feel alive and operationally complete.

### Weird Uncle: ONE, 1.0 FM

A one-listener radio station. Models write scripts, but typed judge probabilities plus fixed code decide what airs. Every decision is public in a control room, including corrections of its own past judgment.

Relevance: very strong pattern for us. Build a simple user-facing action card, but also a judge-facing “control room” showing extraction decisions, uncertainty, cost, model routing, and why evidence passed or failed.

## Cross-winner pattern

Across Arctic and Fly winners, the repeated winning architecture is:

```text
model proposes
typed/deterministic system verifies
human approves consequential action
receipts make the decision inspectable
```

Not:

```text
chatbot says something plausible
```

## Better-idea check

New or sharpened candidates inspired by these events:

| Candidate | Score vs PlainPaper | Verdict |
|---|---:|---|
| PlainPaper Access + control room + hostile-document defense | **91** | Best. Same concept, materially stronger architecture. |
| Medicine Shortage Early Warning, Greece/EU | 82 | Strong health impact and measurable backtests, but data acquisition dominates, model role is thinner, demo less direct, accessibility weaker. |
| Lost Pet Vision Match | 76 | Emotional and visual, but not disability-centered and re-identification accuracy is hard to prove in days. |
| Consumer Price Truth / fake-sale detector | 78 | Ordinary-person savings and evidence, but crowded/noisy commerce data and weaker accessibility story. |
| Physical-world accessibility concierge | 74 | Big disability relevance, but phone/voice automation creates demo-rule and safety risk. |
| AccessMOD personalized interface generator | 72 | Ambitious accessibility angle, but unreliable across arbitrary sites in 6 days. |

## Decision

Do not switch concepts.

Upgrade PlainPaper Access with three winner-derived moves:

1. **Airlock move:** treat documents as hostile untrusted input; include injection fixtures, least-privilege architecture, deterministic decisions and human approval.
2. **ONE 1.0 FM move:** expose a control room/receipt view showing model, cost, latency, evidence validation and uncertainty decisions.
3. **CircuitFork move:** show failures openly. One failed extraction/worker state makes the system more credible, not less.

Revised positioning:

> PlainPaper Access turns hostile, confusing paperwork into a plain-language action card, while showing exactly what the system verified, what it could not verify, which model served the request, and what the request cost.

This is stronger than generic “document simplification” and better aligned with both user value and technical execution.
