/**
 * Decision 0005: parallel multi-receipt triage, synchronous invalidation, and
 * deterministic EN · ES · ΕΛ comparison copy.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { compareCase } from '../app/src/lib/case/compare.ts';
import { buildCaseDraft } from '../app/src/lib/case/response.ts';
import { isApprovalValidForCase } from '../app/src/lib/case/state.ts';
import {
  TRIAGE_MAX_CANDIDATES,
  createInitialTriageState,
  createReadQueue,
  evaluateTriage,
  transitionTriage,
} from '../app/src/lib/case/triage.ts';
import type { CaseTriageAction, CaseTriageState } from '../app/src/lib/case/triage.ts';
import {
  CASE_COPY,
  TRIAGE_EXPLANATION_CODES,
  explainCandidate,
  renderExplanation,
} from '../app/src/lib/case/case-copy.ts';
import { CARD_LANGUAGES } from '../app/src/lib/card-translation.ts';
import type { CaseDocument, CaseTransitionOptions } from '../app/src/lib/case/types.ts';
import {
  CASE_FIXTURE_AMBIGUOUS_REF,
  CASE_FIXTURE_REFUSED_HOSTILE,
  CASE_FIXTURE_SHEET_A,
  CASE_FIXTURE_SHEET_B,
  CASE_FIXTURE_SHEET_C,
  CASE_FIXTURE_SHEET_D,
} from './case-fixtures.ts';

const OPTS: CaseTransitionOptions = { compare: compareCase, buildDraft: buildCaseDraft };
const T = '2026-12-17T10:00:00.000Z';

function run(state: CaseTriageState, ...actions: CaseTriageAction[]): CaseTriageState {
  return actions.reduce((s, a) => transitionTriage(s, a, OPTS), state);
}

function withBill(): CaseTriageState {
  let s = createInitialTriageState('case-triage-test');
  s = run(s, { type: 'CASE', action: { type: 'START_READ', role: 'bill', sourceLabel: 'A', intake: 'fixture', startedAt: T } });
  return run(s, {
    type: 'CASE',
    action: { type: 'RESOLVE_READ', role: 'bill', generation: s.case.slots.bill.generation, document: CASE_FIXTURE_SHEET_A },
  });
}

function add(state: CaseTriageState, ...ids: string[]): CaseTriageState {
  return run(state, {
    type: 'ADD_CANDIDATES',
    startedAt: T,
    entries: ids.map((id) => ({ id, sourceLabel: id, intake: 'fixture' as const })),
  });
}

function resolve(state: CaseTriageState, id: string, document: CaseDocument): CaseTriageState {
  const c = state.triage.candidates.find((x) => x.id === id)!;
  return run(state, { type: 'RESOLVE_CANDIDATE', id, generation: c.generation, document });
}

function approve(state: CaseTriageState): CaseTriageState {
  return run(state, { type: 'CASE', action: { type: 'APPROVE_DRAFT', approvedAt: T } });
}

/** Same printed content as Sheet B but different image bytes (a second photo). */
const SHEET_B_SECOND_PHOTO: CaseDocument = {
  ...CASE_FIXTURE_SHEET_B,
  id: 'sha256:9999999999999999',
  contentDigest: '9'.repeat(64),
};

test('stack of four: each receipt is judged on its own, unique match auto-selected and drafted', () => {
  let s = add(withBill(), 'c', 'd', 'h', 'b');
  assert.equal(s.triage.candidates.length, 4);
  assert.equal(s.case.slots.receipt.status, 'empty', 'nothing selected while all are reading');

  // Out-of-order completion: B (the match) lands before the rest.
  s = resolve(s, 'b', CASE_FIXTURE_SHEET_B);
  assert.equal(s.triage.selectedId, 'b');
  assert.equal(s.case.verdict, 'match_ready');
  assert.ok(s.case.draft, 'draft built for the unique match');

  s = resolve(s, 'h', CASE_FIXTURE_REFUSED_HOSTILE);
  s = resolve(s, 'd', CASE_FIXTURE_SHEET_D);
  s = resolve(s, 'c', CASE_FIXTURE_SHEET_C);

  const summary = evaluateTriage(s.case.slots.bill, s.triage.candidates);
  const outcomes = Object.fromEntries(summary.evaluations.map((e) => [e.candidateId, e.outcome]));
  assert.deepEqual(outcomes, { c: 'conflict', d: 'conflict', h: 'blocked', b: 'match' });
  assert.equal(summary.uniqueMatchId, 'b');
  assert.equal(s.case.verdict, 'match_ready', 'other candidates never disturb the match');
  assert.ok(s.case.draft);
  assert.equal(s.case.draft!.documentIds.receipt, CASE_FIXTURE_SHEET_B.id);
});

test('late result for a replaced or removed candidate is discarded', () => {
  let s = add(withBill(), 'x');
  const firstGen = s.triage.candidates[0].generation;
  s = run(s, { type: 'REPLACE_CANDIDATE', id: 'x', sourceLabel: 'x2', intake: 'fixture', startedAt: T });
  const before = s;
  s = run(s, { type: 'RESOLVE_CANDIDATE', id: 'x', generation: firstGen, document: CASE_FIXTURE_SHEET_B });
  assert.equal(s, before, 'stale generation ignored');

  s = run(s, { type: 'REMOVE_CANDIDATE', id: 'x' });
  const afterRemove = s;
  s = run(s, { type: 'RESOLVE_CANDIDATE', id: 'x', generation: firstGen + 1, document: CASE_FIXTURE_SHEET_B });
  assert.equal(s, afterRemove, 'result for removed candidate ignored');
  assert.equal(s.case.slots.receipt.status, 'empty');
});

for (const [name, action] of [
  ['removing', { type: 'REMOVE_CANDIDATE', id: 'b' }],
  ['deselecting', { type: 'SELECT_CANDIDATE', id: null, startedAt: T }],
  ['replacing', { type: 'REPLACE_CANDIDATE', id: 'b', sourceLabel: 'new', intake: 'fixture', startedAt: T }],
  ['retrying', { type: 'RETRY_CANDIDATE', id: 'b', startedAt: T }],
] as const) {
  test(`${name} the active match revokes draft and approval synchronously`, () => {
    let s = add(withBill(), 'b', 'c');
    s = resolve(s, 'b', CASE_FIXTURE_SHEET_B);
    s = resolve(s, 'c', CASE_FIXTURE_SHEET_C);
    s = approve(s);
    assert.ok(s.case.approval);
    assert.ok(isApprovalValidForCase(s.case));
    const approval = s.case.approval;
    const revision = s.case.revision;

    s = run(s, action as CaseTriageAction);
    assert.ok(s.case.revision > revision, 'revision bumped');
    assert.equal(s.case.draft, null);
    assert.equal(s.case.approval, null);
    assert.equal(isApprovalValidForCase(s.case, approval), false, 'old approval cannot be replayed');
    assert.notEqual(s.case.verdict, 'match_ready');
  });
}

test('replaced match whose new read fails stays withdrawn; restore needs fresh approval', () => {
  let s = add(withBill(), 'b');
  s = resolve(s, 'b', CASE_FIXTURE_SHEET_B);
  s = approve(s);
  const oldApproval = s.case.approval;
  s = run(s, { type: 'REPLACE_CANDIDATE', id: 'b', sourceLabel: 'blurry', intake: 'fixture', startedAt: T });
  const gen = s.triage.candidates[0].generation;
  s = run(s, {
    type: 'FAIL_CANDIDATE',
    id: 'b',
    generation: gen,
    error: { code: 'ocr_failed', message: 'Could not read.', recovery: [], retryable: true },
  });
  assert.equal(s.case.approval, null);
  assert.equal(s.case.draft, null);
  assert.equal(s.case.verdict, 'blocked');

  s = run(s, { type: 'RETRY_CANDIDATE', id: 'b', startedAt: T });
  s = resolve(s, 'b', CASE_FIXTURE_SHEET_B);
  assert.ok(s.case.draft, 'draft rebuilt');
  assert.equal(s.case.approval, null, 'no approval carried over');
  assert.equal(isApprovalValidForCase(s.case, oldApproval), false);
});

test('two different matching receipts never unlock a draft', () => {
  let s = add(withBill(), 'b', 'b2');
  s = resolve(s, 'b', CASE_FIXTURE_SHEET_B);
  s = approve(s);
  assert.ok(s.case.approval);

  s = resolve(s, 'b2', SHEET_B_SECOND_PHOTO);
  assert.equal(s.case.verdict, 'insufficient');
  assert.equal(s.case.draft, null);
  assert.equal(s.case.approval, null);
  assert.equal(s.case.findings[0].ruleId, 'triage.ambiguous_match');

  s = run(s, { type: 'REMOVE_CANDIDATE', id: 'b2' });
  assert.equal(s.case.verdict, 'match_ready');
  assert.ok(s.case.draft);
  assert.equal(s.case.approval, null, 'needs a fresh approval');
});

test('identical image bytes count once', () => {
  let s = add(withBill(), 'b', 'copy');
  s = resolve(s, 'b', CASE_FIXTURE_SHEET_B);
  s = resolve(s, 'copy', CASE_FIXTURE_SHEET_B);
  const summary = evaluateTriage(s.case.slots.bill, s.triage.candidates);
  assert.equal(summary.evaluations[1].outcome, 'blocked');
  assert.equal(summary.evaluations[1].duplicateOf, 'b');
  assert.equal(summary.uniqueMatchId, 'b');
  assert.equal(s.case.verdict, 'match_ready');
});

test('stack is capped at five and extra entries are reported, not read', () => {
  let s = add(withBill(), 'a1', 'a2', 'a3', 'a4');
  s = add(s, 'a5', 'a6', 'a7');
  assert.equal(s.triage.candidates.length, TRIAGE_MAX_CANDIDATES);
  assert.equal(s.triage.overflow, 2);
});

test('manual pick of a non-matching receipt shows its conflict and blocks drafting', () => {
  let s = add(withBill(), 'b', 'c');
  s = resolve(s, 'b', CASE_FIXTURE_SHEET_B);
  s = resolve(s, 'c', CASE_FIXTURE_SHEET_C);
  s = run(s, { type: 'SELECT_CANDIDATE', id: 'c', startedAt: T });
  assert.equal(s.case.verdict, 'conflict');
  assert.equal(s.case.draft, null);
  assert.equal(s.case.slots.receipt.document?.id, CASE_FIXTURE_SHEET_C.id);
});

test('receipts added before the notice wait; the match is picked once the notice is read', () => {
  let s = add(createInitialTriageState('case-early'), 'b');
  s = resolve(s, 'b', CASE_FIXTURE_SHEET_B);
  assert.equal(evaluateTriage(s.case.slots.bill, s.triage.candidates).evaluations[0].outcome, 'insufficient');
  s = run(s, { type: 'CASE', action: { type: 'START_READ', role: 'bill', sourceLabel: 'A', intake: 'fixture', startedAt: T } });
  s = run(s, {
    type: 'CASE',
    action: { type: 'RESOLVE_READ', role: 'bill', generation: s.case.slots.bill.generation, document: CASE_FIXTURE_SHEET_A },
  });
  assert.equal(s.triage.selectedId, 'b');
  assert.equal(s.case.verdict, 'match_ready');
});

test('receipt-slot case actions are owned by the stack and ignored', () => {
  const s = add(withBill(), 'b');
  const next = run(s, { type: 'CASE', action: { type: 'REMOVE_SLOT', role: 'receipt' } });
  assert.equal(next, s);
});

test('bounded fan-out: never more than the limit in flight, completion order preserved', async () => {
  const queue = createReadQueue(3);
  const finished: number[] = [];
  const delays = [40, 5, 25, 1, 15];
  const jobs = delays.map((ms, i) =>
    queue.run(async () => {
      assert.ok(queue.active <= 3);
      await new Promise((r) => setTimeout(r, ms));
      finished.push(i);
      return i;
    }),
  );
  assert.equal(queue.active, 3);
  assert.equal(queue.queued, 2);
  const results = await Promise.all(jobs);
  assert.deepEqual(results, [0, 1, 2, 3, 4]);
  assert.equal(queue.peak, 3);
  assert.notDeepEqual(finished, [0, 1, 2, 3, 4], 'out-of-order completion');
});

test('aborted queued reads are skipped without running', async () => {
  const queue = createReadQueue(1);
  let ran = 0;
  const controller = new AbortController();
  const first = queue.run(async () => {
    ran++;
    await new Promise((r) => setTimeout(r, 5));
  });
  const second = queue.run(async () => {
    ran++;
  }, controller.signal);
  controller.abort();
  await Promise.all([first, second]);
  assert.equal(ran, 1);
  assert.equal(await second, undefined);
});

/* ------------------------------------------------------------------------- */
/* EN · ES · ΕΛ copy                                                          */
/* ------------------------------------------------------------------------- */

function explanationFor(doc: CaseDocument) {
  let s = add(withBill(), 'x');
  s = resolve(s, 'x', doc);
  const [evaluation] = evaluateTriage(s.case.slots.bill, s.triage.candidates).evaluations;
  return explainCandidate(evaluation, doc);
}

test('mismatch explanations pick the right reason', () => {
  assert.equal(explanationFor(CASE_FIXTURE_SHEET_B).code, 'match');
  assert.deepEqual(explanationFor(CASE_FIXTURE_SHEET_C), {
    code: 'same_amount_different_reference',
    values: { bill: '842719', receipt: '842718', position: 6 },
  });
  assert.equal(explanationFor(CASE_FIXTURE_SHEET_D).code, 'right_digits_wrong_field');
  assert.equal(explanationFor(CASE_FIXTURE_REFUSED_HOSTILE).code, 'hostile');
  assert.equal(explanationFor(CASE_FIXTURE_AMBIGUOUS_REF).code, 'reference_missing');
});

test('every language has every key and keeps printed values byte-for-byte', () => {
  const values = { bill: '842719', receipt: '842718', position: 6 };
  for (const lang of CARD_LANGUAGES) {
    const copy = CASE_COPY[lang];
    for (const code of TRIAGE_EXPLANATION_CODES) {
      const { title, detail } = renderExplanation({ code, values }, lang);
      assert.ok(title.trim().length > 0, `${lang}.${code} title`);
      assert.ok(detail.trim().length > 0, `${lang}.${code} detail`);
      assert.ok(!detail.includes('undefined'), `${lang}.${code} detail`);
    }
    for (const code of ['same_amount_different_reference', 'reference_mismatch'] as const) {
      const { detail } = renderExplanation({ code, values }, lang);
      assert.ok(detail.includes('842719') && detail.includes('842718'), `${lang}.${code}`);
    }
    assert.ok(renderExplanation({ code: 'right_digits_wrong_field', values }, lang).detail.includes('842719'));
    for (const list of Object.values(copy.checklist)) assert.ok(list.length > 0);
  }
  assert.equal(CASE_COPY.en.explanation.right_digits_wrong_field.title, 'Right digits, wrong field');
  assert.equal(CASE_COPY.en.bottomLine, 'Only the issuer can confirm your balance.');
});

test('fixed copy never invents numbers: only inserted values carry digits', () => {
  for (const lang of CARD_LANGUAGES) {
    for (const code of TRIAGE_EXPLANATION_CODES) {
      const { title, detail } = renderExplanation({ code, values: { bill: 'B', receipt: 'R', position: 0 } }, lang);
      const digits = `${title} ${detail}`.replace(/0/g, '').match(/\d/g);
      assert.equal(digits, null, `${lang}.${code} prints its own digits`);
    }
  }
});

test('switching language changes only wording, not the explanation', () => {
  const explanation = explanationFor(CASE_FIXTURE_SHEET_C);
  const rendered = CARD_LANGUAGES.map((lang) => renderExplanation(explanation, lang));
  assert.equal(new Set(rendered.map((r) => r.title)).size, 3);
  for (const r of rendered) assert.match(r.detail, /842719[\s\S]*842718/);
});
