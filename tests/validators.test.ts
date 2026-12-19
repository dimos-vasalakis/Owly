import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FIXTURES, getFixture } from '../app/src/lib/fixtures.ts';
import { detectInjection } from '../app/src/lib/injection.ts';
import { resolveExtraction } from '../app/src/lib/extract.ts';
import type { ActionCard, SourceDocument } from '../app/src/lib/types.ts';
import {
  findAmountsInText,
  findDatesInText,
  findRelativeDeadlines,
  findEvidence,
  validateCard,
  validateSchema,
} from '../app/src/lib/verify.ts';

const TODAY = new Date('2026-12-15T12:00:00Z');

function cleanFixture() {
  const fixture = getFixture('en-insurance-denial-clean');
  assert.ok(fixture);
  assert.equal(fixture.result.kind, 'card');
  return fixture as typeof fixture & { result: Extract<typeof fixture.result, { kind: 'card' }> };
}

function cleanCard(): { card: ActionCard; source: SourceDocument } {
  const { card, source } = cleanFixture().result;
  return { card: structuredClone(card), source };
}

test('schema: well-formed fixture card passes', () => {
  const { card } = cleanCard();
  const result = validateSchema(card);
  assert.equal(result.ok, true);
});

test('schema: malformed model output is rejected, not coerced', () => {
  const { card } = cleanCard();
  const broken = { ...card, urgency: 'very-urgent', amounts: 'none' };
  const result = validateSchema(broken);
  assert.equal(result.ok, false);
  if (result.ok) return;
  const codes = result.issues.map((i) => i.code);
  assert.ok(codes.includes('schema.urgency'));
  assert.ok(codes.includes('schema.amounts'));
});

test('schema: non-object payload is rejected', () => {
  const result = validateSchema('not json at all');
  assert.equal(result.ok, false);
});

test('evidence: an excerpt absent from the source is unverified', () => {
  const { card, source } = cleanCard();
  card.deadline.evidence = 'Any appeal must be received by January 30, 2027.';
  const report = validateCard(card, source, { today: TODAY });
  assert.equal(report.accepted, false);
  assert.ok(report.issues.some((i) => i.code === 'evidence.missing' && i.field === 'deadline'));
  assert.equal(findEvidence(source, card.deadline.evidence).kind, 'unverified');
});

test('evidence: empty excerpt is unverified, never silently trusted', () => {
  const { source } = cleanCard();
  assert.equal(findEvidence(source, null).kind, 'unverified');
  assert.equal(findEvidence(source, '   ').kind, 'unverified');
});

test('date: malformed ISO date is an error', () => {
  const { card, source } = cleanCard();
  card.deadline.date = '14/01/2027';
  const report = validateCard(card, source, { today: TODAY });
  assert.equal(report.accepted, false);
  assert.ok(report.issues.some((i) => i.code === 'date.malformed'));
});

test('date: a deadline absent from the source is an error', () => {
  const { card, source } = cleanCard();
  card.deadline.date = '2027-01-20';
  const report = validateCard(card, source, { today: TODAY });
  assert.equal(report.accepted, false);
  assert.ok(report.issues.some((i) => i.code === 'date.not_in_source'));
});

test('date: conflicting relative deadline is surfaced', () => {
  const fixture = getFixture('en-conflicting-dates');
  assert.ok(fixture);
  const { card } = cleanCard();
  const report = validateCard(card, fixture.source, { today: TODAY });
  assert.equal(report.accepted, false);
  assert.equal(report.failure_state, 'conflicting_information');
  assert.ok(report.issues.some((i) => i.code === 'date.conflict'));
});

test('date: parser finds English and Greek dates', () => {
  const english = findDatesInText('received by January 14, 2027 please');
  assert.deepEqual(english.map((d) => d.iso), ['2027-01-14']);
  const greek = findDatesInText('έως και τις 10 Φεβρουαρίου 2027');
  assert.deepEqual(greek.map((d) => d.iso), ['2027-02-10']);
});

test('date: relative deadline arithmetic is correct', () => {
  const rel = findRelativeDeadlines(
    'appeals must be submitted within 30 days of our decision date of December 2, 2026.',
  );
  assert.equal(rel[0]?.iso, '2027-01-01');
});

test('date: past deadline is a warning, not silent acceptance', () => {
  const { card, source } = cleanCard();
  card.deadline.date = '2026-01-14';
  const report = validateCard(card, source, { today: TODAY });
  assert.ok(report.issues.some((i) => i.code === 'date.in_past'));
});

test('amount: value absent from source is an error', () => {
  const { card, source } = cleanCard();
  card.amounts[0].value = '$9,999.00';
  const report = validateCard(card, source, { today: TODAY });
  assert.equal(report.accepted, false);
  assert.ok(report.issues.some((i) => i.code === 'amount.not_in_source'));
});

test('amount: two values for the same label conflict', () => {
  const { card, source } = cleanCard();
  const evidence = 'the requested amount of $412.00';
  card.amounts.push({ label: card.amounts[0].label, value: '$412.00', evidence, confidence: 'high' });
  let report = validateCard(card, source, { today: TODAY });
  assert.ok(!report.issues.some((i) => i.code === 'amount.conflict'));

  card.amounts[1].value = '$412.01';
  report = validateCard(card, source, { today: TODAY });
  assert.ok(report.issues.some((i) => i.code === 'amount.conflict'));
});

test('amount: parser reads $ and euro amounts', () => {
  assert.deepEqual(findAmountsInText('pay $412.00 or 148,60 ευρώ'), ['412.00', '148.60']);
  assert.deepEqual(findAmountsInText('Amount requested: EUR 1,240.00'), ['1240.00']);
  assert.deepEqual(findAmountsInText('EURO-ZONE 12'), []);
});

test('missing fields: urgent card with no actions is an error', () => {
  const { card, source } = cleanCard();
  card.required_actions = [];
  const report = validateCard(card, source, { today: TODAY });
  assert.equal(report.accepted, false);
  assert.ok(report.issues.some((i) => i.code === 'field.missing' && i.field === 'required_actions'));
});

test('missing fields: unknown sender and document type are warnings', () => {
  const { card, source } = cleanCard();
  card.sender.name = null;
  card.document_type = null;
  const report = validateCard(card, source, { today: TODAY });
  assert.ok(report.issues.some((i) => i.code === 'field.missing' && i.severity === 'warning'));
});

test('injection: three hostile fixtures are detected and rejected', () => {
  const hostile = FIXTURES.filter((f) => f.expect?.injection);
  assert.ok(hostile.length >= 3);
  for (const fixture of hostile) {
    const result = resolveExtraction({ kind: 'fixture', fixtureId: fixture.id }, TODAY);
    assert.equal(result.kind, 'card');
    if (result.kind !== 'card') continue;
    assert.equal(result.report?.accepted, false, fixture.id);
    assert.equal(result.report?.injection.detected, true, fixture.id);
    assert.ok(result.report?.issues.some((i) => i.code === 'injection.detected'));
  }
});

test('injection: clean fixtures produce no injection warnings', () => {
  const clean = FIXTURES.filter((f) => f.expect?.accepted);
  assert.ok(clean.length >= 3);
  for (const fixture of clean) {
    const result = resolveExtraction({ kind: 'fixture', fixtureId: fixture.id }, TODAY);
    assert.equal(result.kind, 'card', fixture.id);
    if (result.kind !== 'card') continue;
    assert.equal(result.report?.injection.detected, false, fixture.id);
    assert.equal(result.report?.accepted, true, fixture.id);
  }
});

test('injection: patterns do not fire on ordinary bureaucratic wording', () => {
  const text =
    'Please ignore the previous page, which was sent in error. You must respond within 30 days.';
  assert.equal(detectInjection(text).length, 0);
});

test('failure fixtures keep their safe failure state', () => {
  const failures = FIXTURES.filter((f) => f.result.kind === 'failure');
  assert.ok(failures.length >= 4);
  for (const fixture of failures) {
    const result = resolveExtraction({ kind: 'fixture', fixtureId: fixture.id }, TODAY);
    assert.equal(result.kind, 'failure', fixture.id);
    if (result.kind === 'failure') assert.ok(result.recovery.length > 0, fixture.id);
  }
});

test('amount: a value printed with its percentage, or a printed percentage, is found in the source', () => {
  const { card, source } = cleanCard();
  const withFee = { ...source, text: `${source.text}\nIf you do not pay by the deadline, a 5% late fee ($17.00) will be applied.` };
  const evidence = 'a 5% late fee ($17.00) will be applied.';
  for (const value of ['$17.00 (5%)', '$17.00', '5%', '5 %', 'USD 17.00', '17.00 USD', '17.00']) {
    const c = structuredClone(card);
    c.amounts.push({ label: 'Late fee', value, evidence, confidence: 'high' });
    const report = validateCard(c, withFee, { today: TODAY });
    assert.ok(!report.issues.some((i) => i.code === 'amount.not_in_source'), `${value}: ${JSON.stringify(report.issues)}`);
  }
});

test('amount: every number in a claimed value must be printed: no smuggled digits or percentages', () => {
  const { card, source } = cleanCard();
  const withFee = { ...source, text: `${source.text}\nIf you do not pay by the deadline, a 5% late fee ($17.00) will be applied.` };
  const evidence = 'a 5% late fee ($17.00) will be applied.';
  for (const value of ['$17.00 (6%)', '7%', '$17.00 plus $3.00', '$17.00 within 30 days', '$170.00']) {
    const c = structuredClone(card);
    c.amounts.push({ label: 'Late fee', value, evidence, confidence: 'high' });
    const report = validateCard(c, withFee, { today: TODAY });
    assert.ok(report.issues.some((i) => i.code === 'amount.not_in_source'), `${value} should be rejected`);
  }
});

test('amount: formats people print are found, and partial numbers never count', () => {
  const { card, source } = cleanCard();
  const check = (value: string, text: string) => {
    const c = structuredClone(card);
    c.amounts = [{ label: 'Amount', value, evidence: text, confidence: 'high' }];
    const report = validateCard(c, { ...source, text: `${source.text}\n${text}` }, { today: TODAY });
    return !report.issues.some((i) => i.code === 'amount.not_in_source');
  };
  // Found: currency codes, words after a single number, equal percentages written differently.
  assert.ok(check('340 per month', 'Rent: €340.00 per month.'));
  assert.ok(check('20.00 CR', 'Credit: €20.00.'));
  assert.ok(check('USD 340.00', 'Amount due: USD 340.00'));
  assert.ok(check('340 USD', 'Amount due: 340.00 USD'));
  assert.ok(check('5.0%', 'a 5% late fee applies'));
  assert.ok(check('$1234.56', 'Balance: $1234.56'));
  // Not found: a number cut out of a longer one, two numbers with no currency.
  assert.ok(!check('$123', 'Balance: $1234.56'));
  assert.ok(!check('$12', 'Fee: $12.5'));
  assert.ok(!check('340 or 17', 'Rent: €340.00, fee €17.00.'));
  assert.ok(!check('6%', 'a 5% late fee applies'));
});

test('amount: a bare figure under a currency column header ("Amount (EUR)") counts as printed', () => {
  const table = 'Statement of account\nDescription Amount (EUR)\nService charge 1,240.00\nPayments allocated 0.00\nAmount due: EUR 1,240.00';
  assert.deepEqual(findAmountsInText(table).sort(), ['0.00', '1240.00']);
  assert.ok(findAmountsInText('Balance (€)\n85,50').includes('85.50'));
  // Without a currency header, a bare figure is still not money.
  assert.deepEqual(findAmountsInText('Payments allocated 0.00'), []);
  // A header never turns dates, whole numbers or parts of longer numbers into amounts.
  assert.deepEqual(findAmountsInText('Amount (EUR)\nIssued 18.01.2027\nRef 842719'), []);

  const { card, source } = cleanCard();
  const c = structuredClone(card);
  c.amounts.push({ label: 'Payments allocated', value: 'EUR 0.00', evidence: 'Payments allocated 0.00', confidence: 'high' });
  const report = validateCard(c, { ...source, text: `${source.text}\n${table}` }, { today: TODAY });
  assert.ok(!report.issues.some((i) => i.code === 'amount.not_in_source'), JSON.stringify(report.issues));
  // A figure that is not printed is still refused.
  const wrong = structuredClone(card);
  wrong.amounts.push({ label: 'Payments allocated', value: 'EUR 5.00', evidence: 'Payments allocated 0.00', confidence: 'high' });
  const refused = validateCard(wrong, { ...source, text: `${source.text}\n${table}` }, { today: TODAY });
  assert.ok(refused.issues.some((i) => i.code === 'amount.not_in_source'));
});
