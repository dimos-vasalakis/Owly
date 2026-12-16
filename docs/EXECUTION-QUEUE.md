# Execution queue

Current phase: runtime proof and demo hardening.

Start in coordination issue **#34**, then claim lane issues below.

## Critical path order

1. **#2** — make live Nexus extraction work end-to-end.
2. **#22** — integrate live extraction into the web demo or document the honest boundary.
3. **#23** — implement browser PDF/photo intake or explicitly cut that claim.
4. **#24** — measure live cost, latency, and routed-model variance.
5. **#25** — collect per-builder Nexus usage evidence.
6. **#26** — automated accessibility audit.
7. **#27** — VoiceOver/manual screen-reader pass.
8. **#28** — workflow keep/cut decision.
9. **#29** — rehearse and time the human demo.
10. **#30** — fresh-clone reproducibility pass.
11. **#31** — draft HackerSquad submission copy/evidence index.
12. **#32** — final official video-rule recheck.
13. **#33** — visual polish, only after critical path is stable.

## Suggested lanes

| Lane | Issues | Best-fit person |
|---|---|---|
| Runtime/Nexus | #2, #22, #24 | backend/inference person |
| Intake | #23 | backend/browser person |
| Accessibility/frontend | #26, #27, #33 | UI/accessibility person |
| Workflow | #28 | systems/agent person |
| Demo/docs/submission | #29, #30, #31, #32 | docs/presenter person |
| Evidence coordination | #25 | Nikolas/project lead |

## Claim rule

Do not start lower-priority polish if a critical-path issue is unclaimed and you can take it.

## First team message

Each teammate should comment in the issue they claim:

```text
Claiming.
Scope I will touch:
Scope I will not touch:
Expected PR size:
ETA:
Evidence I will produce:
```
