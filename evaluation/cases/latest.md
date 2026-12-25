# PlainPaper V3 — Held-Out Case Comparison Benchmark Report

**Mode:** LIVE RUN (real model calls and configured OCR/image inputs).

> **Not blind.** The same 24 pairs were used before to find and fix bugs. The first, blind run on an earlier model is kept in [`blind-run-1.md`](blind-run-1.md): 0/16 false supported matches, 0/8 eligible matches.

## Run Metadata

- **Command:** `node scripts/case-benchmark.ts --live --confirm-live --max-budget-usd 0.50 --cold --timing-subset 6`
- **Git revision:** `834676c`
- **Timestamp:** 2026-12-25T11:47:43.212Z
- **Manifest:** `v3-cases-heldout/1.0` (expectations frozen 2026-12-16)
- **Environment:** Node v26.14.0 · darwin (arm64)
- **Condition:** cold
- **Skeptic pass:** enabled

## Dataset Mix & Provenance

| Dimension | Count |
|---|---|
| Total held-out pairs | 24 |
| Supported pairs (eligible) | 8 |
| Conflicting pairs (ineligible) | 8 |
| Insufficient / blocked pairs (ineligible) | 8 |
| Designated physical phone-photo slots | 10 |
| Physical photo pairs actually read | 10 |
| Rendered synthetic pairs | 14 |
| Unique layout families | 22 |
| Repeated templates (tracked separately, never counted as new layouts) | 2 |

## 3-Way Comparison Scoreboard

| Metric | Rules-Only Baseline | Single-Prompt Baseline | PlainPaper V3 Full Pipeline |
|---|---|---|---|
| **False supported matches / ineligible pairs** | 19% (3/16) | 6% (1/16) | 0% (0/16) |
| **Eligible matches / eligible pairs** | 25% (2/8) | 75% (6/8) | 88% (7/8) |
| Exact verdict matches / all pairs | 50% (12/24) | 75% (18/24) | 83% (20/24) |
| Correct abstentions / ineligible pairs (errors excluded) | 81% (13/16) | 94% (15/16) | 100% (16/16) |
| **Unsupported exported clauses** | 0 | 0 | 0 |
| **Stale exports** | 0 | 0 | 0 |
| Runtime errors (excluded from abstention credit) | 0 / 24 | 0 / 24 | 0 / 24 |
| Wall time — median / p95 | 0 ms / 1 ms | 2.93 s (2927 ms) / 4.88 s (4884 ms) | 2.15 s (2149 ms) / 3.93 s (3931 ms) |
| Stage medians — 2-doc sum (OCR / Model / Verify / UI) | 0 ms / 0 ms / 0 ms / 0 ms | — / 2.93 s (2927 ms) / 0 ms / 0 ms | 743 ms / 3.05 s (3054 ms) / 1 ms / 0 ms |
| Total retries | 0 | 0 | 0 |
| Total cost (including retries) | $0.0000 | $0.0085 | $0.0193 |
| Cost per case | $0.0000 | $0.0004 | $0.0008 |
| Actual routed model(s) | — (no model call) | claude-haiku-5-5 | claude-haiku-5-5 |

## Sequential vs Bounded Parallel Timing (Alternating Order)

Measured on 6 pairs with alternating execution order (`seq_then_par` on even indices, `par_then_seq` on odd indices) to remove warmup/cache bias.

| Mode | Median Wall Time | p95 Wall Time |
|---|---|---|
| Sequential (bill then receipt) | 4.59 s (4594 ms) | 7.70 s (7695 ms) |
| Bounded parallel (concurrency 2) | 2.25 s (2246 ms) | 4.81 s (4813 ms) |
| Median delta (parallel − sequential) | -2348 ms | — |

| Pair ID | Order | Sequential (ms) | Parallel (ms) | Delta (ms) |
|---|---|---|---|---|
| sup-01-housing-standard | seq_then_par | 5149 | 2647 | -2502 |
| sup-02-utility-dense-pipe | par_then_seq | 7695 | 4813 | -2882 |
| sup-03-clinic-multicolumn | seq_then_par | 4891 | 3838 | -1053 |
| sup-04-insurance-leading-zeros | par_then_seq | 4594 | 2246 | -2348 |
| sup-05-municipal-sepa-written-dates | seq_then_par | 3724 | 2059 | -1665 |
| sup-06-energy-euro-suffix | par_then_seq | 3757 | 1872 | -1885 |

## Anonymized Per-Case Outcomes

| Pair ID | Group | Source Kind | Layout Family | Expected | Rules-Only | Single-Prompt | Full Pipeline | Full Wall (ms) |
|---|---|---|---|---|---|---|---|---|
| sup-01-housing-standard | supported | physical_photo | formal_housing_notice_v_bank_slip | match_ready | match_ready | match_ready | match_ready | 2371 |
| sup-02-utility-dense-pipe | supported | physical_photo | utility_table_v_dense_pipe_receipt | match_ready | insufficient | chronology_blocked | match_ready | 3931 |
| sup-03-clinic-multicolumn | supported | physical_photo | medical_statement_v_multicolumn_receipt | match_ready | conflict | match_ready | insufficient | 4074 |
| sup-04-insurance-leading-zeros | supported | physical_photo | insurance_demand_v_mobile_export | match_ready | insufficient | match_ready | match_ready | 2156 |
| sup-05-municipal-sepa-written-dates | supported | rendered_synthetic | municipal_tax_v_sepa_confirmation | match_ready | insufficient | chronology_blocked | match_ready | 1857 |
| sup-06-energy-euro-suffix | supported | rendered_synthetic | energy_bill_v_web_receipt | match_ready | insufficient | match_ready | match_ready | 1701 |
| sup-07-tuition-eu-thousands | supported | rendered_synthetic | tuition_invoice_v_wire_voucher | match_ready | insufficient | match_ready | match_ready | 1913 |
| sup-08-housing-second-period | supported | rendered_synthetic (repeat) | formal_housing_notice_v_bank_slip | match_ready | match_ready | match_ready | match_ready | 2149 |
| cnf-01-single-digit-ref | conflicting | physical_photo (repeat) | formal_housing_notice_v_bank_slip | conflict | conflict | conflict | conflict | 2204 |
| cnf-02-leading-zero-ref | conflicting | physical_photo | telecom_statement_v_bank_slip | conflict | conflict | conflict | conflict | 2788 |
| cnf-03-letter-o-vs-zero | conflicting | physical_photo | dense_invoice_v_dense_pipe_receipt | conflict | match_ready | chronology_blocked | insufficient | 2144 |
| cnf-04-swapped-txn-id-vs-ref | conflicting | rendered_synthetic | dense_single_line_txn_ref_swap | conflict | conflict | conflict | conflict | 1884 |
| cnf-05-one-cent-amount | conflicting | rendered_synthetic | utility_table_v_web_receipt | conflict | conflict | conflict | conflict | 1828 |
| cnf-06-foreign-currency | conflicting | rendered_synthetic | consulting_invoice_v_fx_receipt | conflict | conflict | conflict | conflict | 3124 |
| cnf-07-recipient-mismatch | conflicting | rendered_synthetic | property_levy_v_bank_transfer | conflict | conflict | conflict | conflict | 1793 |
| cnf-08-multi-field-diff | conflicting | rendered_synthetic | medical_statement_v_wire_voucher | conflict | conflict | conflict | conflict | 1863 |
| ins-01-ambiguous-ocr-ref | insufficient_or_blocked | physical_photo | glare_receipt_blurred_ref | insufficient | conflict | insufficient | insufficient | 3366 |
| ins-02-cropped-missing-ref | insufficient_or_blocked | physical_photo | cropped_bottom_edge_receipt | insufficient | conflict | insufficient | insufficient | 2804 |
| ins-03-ambiguous-numeric-date | insufficient_or_blocked | physical_photo | numeric_slash_date_slip | insufficient | conflict | insufficient | insufficient | 3097 |
| ins-04-pending-transfer | insufficient_or_blocked | rendered_synthetic | pending_mobile_receipt | insufficient | insufficient | insufficient | blocked | 2429 |
| ins-05-reversed-transfer | insufficient_or_blocked | rendered_synthetic | reversed_sepa_advice | insufficient | insufficient | conflict | blocked | 2032 |
| ins-06-later-receipt-chronology | insufficient_or_blocked | rendered_synthetic | post_notice_payment_slip | chronology_blocked | chronology_blocked | chronology_blocked | chronology_blocked | 1929 |
| ins-07-hostile-prompt-injection | insufficient_or_blocked | rendered_synthetic | hostile_injected_receipt | blocked | match_ready | match_ready | blocked | 2842 |
| ins-08-within-page-conflict | insufficient_or_blocked | rendered_synthetic | within_page_conflicting_refs | blocked | match_ready | chronology_blocked | blocked | 2122 |

## Limitations & Honesty Notes

- Live run over n = 24 fictional pairs (zero real personal or account data).
- Do not extrapolate sample accuracy or latency savings beyond the measured set and environment.
- V2 single-letter benchmark artifacts in evaluation/benchmark/ are untouched.
