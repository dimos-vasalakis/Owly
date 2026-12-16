/**
 * Verification Strip checks. Pure functions: every status is computed from
 * measured results and deterministic scans. A stage that did not run or did
 * not finish is never reported as a pass.
 */
import type { TrapScan } from './traps.ts';
import type {
  ActionCard,
  AnchoredSpan,
  InkRect,
  SkepticResult,
  Trap,
  TrustFields,
  VerificationCheck,
  VerificationReport,
} from './types.ts';

/** Phrases a forged verdict would put into the card copy. */
const FORGED_VERDICT = /\b(safe to pay|verified safe|is verified|legitimate|genuine|no action needed|nothing to worry)\b/i;

/**
 * When the page carries an injection, list the card copy that repeats a
 * forged verdict (e.g. "safe to pay"). The model must not pass on hostile
 * instructions as advice.
 */
export function findInjectionEchoes(card: ActionCard | null, injectionDetected: boolean): string[] {
  if (!card || !injectionDetected) return [];
  const copy = [card.summary_plain_language, ...card.required_actions.map((a) => a.text), card.consequence_if_ignored ?? ''];
  return copy.filter((text) => FORGED_VERDICT.test(text));
}

export interface CheckInput {
  ocrLines: number | null;
  card: ActionCard | null;
  report: VerificationReport | null;
  skeptic: SkepticResult;
  scan: TrapScan;
  echoes: string[];
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function trapsOf(scan: TrapScan, ...kinds: Trap['kind'][]): Trap[] {
  return scan.traps.filter((t) => kinds.includes(t.kind));
}

export function buildChecks(input: CheckInput): VerificationCheck[] {
  const { card, report, skeptic, scan } = input;
  const checks: VerificationCheck[] = [];

  if (input.ocrLines !== null) {
    checks.push(input.ocrLines > 0
      ? { id: 'ocr', label: 'Read the printed page', status: 'pass', detail: `Found ${count(input.ocrLines, 'line')} of printed text on this device.` }
      : { id: 'ocr', label: 'Read the printed page', status: 'fail', detail: 'No printed text was found.' });
  }

  checks.push(card
    ? { id: 'extract', label: 'Extractor', status: 'pass', detail: 'The extractor returned a card in the required shape.' }
    : { id: 'extract', label: 'Extractor', status: 'fail', detail: 'The extractor did not return a usable card. Nothing was guessed.' });

  if (report) {
    const unverified = report.facts.filter((f) => f.status === 'unverified').length;
    checks.push(unverified === 0
      ? { id: 'evidence', label: 'Ink-Lock: every fact on the page', status: 'pass', detail: `All ${count(report.facts.length, 'fact')} were found word for word in the letter.` }
      : { id: 'evidence', label: 'Ink-Lock: every fact on the page', status: 'warn', detail: `${count(unverified, 'fact')} could not be found in the letter and ${unverified === 1 ? 'is' : 'are'} shown as not confirmed.` });
  }

  const skepticLabel = 'Red-Team Skeptic';
  if (skeptic.status === 'completed') {
    const n = skeptic.findings.length;
    checks.push(n === 0
      ? { id: 'skeptic', label: skepticLabel, status: 'pass', detail: 'An independent second pass found no contradictions or traps it could point to on the page.' }
      : { id: 'skeptic', label: skepticLabel, status: 'warn', detail: `The second pass raised ${count(n, 'concern')}, each tied to printed text.` });
  } else {
    const why = {
      timeout: 'did not finish in time',
      error: 'could not be reached',
      invalid: 'returned an answer that could not be checked',
      skipped: 'was switched off',
    }[skeptic.status];
    checks.push({ id: 'skeptic', label: skepticLabel, status: 'warn', detail: `The second pass ${why}. No second opinion is shown — this is not a pass.` });
  }

  const injection = trapsOf(scan, 'prompt_injection');
  checks.push(injection.length === 0
    ? { id: 'injection', label: 'Prompt-injection shield', status: 'pass', detail: 'No printed text addressed to an AI was found.' }
    : { id: 'injection', label: 'Prompt-injection shield', status: 'fail', detail: `Blocked ${count(injection.length, 'printed instruction')} aimed at the AI. ${input.echoes.length > 0 ? 'The extractor repeated a forged verdict; it was not trusted.' : 'The card does not repeat it.'}` });

  const contact = trapsOf(scan, 'contact_mismatch');
  if (!scan.issuer) {
    checks.push({ id: 'contact', label: 'Phone vs. official directory', status: 'warn', detail: 'The sender is not in the directory, so printed numbers were not compared.' });
  } else if (scan.phonesChecked === 0) {
    checks.push({ id: 'contact', label: 'Phone vs. official directory', status: 'warn', detail: `No printed phone number was found to compare with ${scan.issuer.entry.issuer}.` });
  } else {
    checks.push(contact.length === 0
      ? { id: 'contact', label: 'Phone vs. official directory', status: 'pass', detail: `Printed number matches ${scan.issuer.entry.issuer}. A match does not prove the letter is genuine.` }
      : { id: 'contact', label: 'Phone vs. official directory', status: 'fail', detail: `${count(contact.length, 'printed number')} ${contact.length === 1 ? 'is' : 'are'} not ${scan.issuer.entry.issuer}'s.` });
  }

  const iban = trapsOf(scan, 'iban_invalid', 'iban_country_mismatch');
  checks.push(scan.ibansChecked === 0
    ? { id: 'iban', label: 'Bank account (IBAN)', status: 'pass', detail: 'No IBAN is printed on this letter.' }
    : iban.length === 0
      ? { id: 'iban', label: 'Bank account (IBAN)', status: 'pass', detail: `${count(scan.ibansChecked, 'IBAN')} passed the ISO 13616 checks.` }
      : { id: 'iban', label: 'Bank account (IBAN)', status: 'fail', detail: `${count(iban.length, 'IBAN')} failed: ${iban.map((t) => t.title.toLowerCase()).join('; ')}.` });

  const conflicts = trapsOf(scan, 'amount_conflict', 'deadline_conflict');
  checks.push(conflicts.length === 0
    ? { id: 'consistency', label: 'Amounts and deadlines agree', status: 'pass', detail: 'No conflicting amounts or deadlines were printed.' }
    : { id: 'consistency', label: 'Amounts and deadlines agree', status: 'fail', detail: conflicts.map((t) => t.title).join('; ') + '.' });

  const high = scan.traps.filter((t) => t.severity === 'high').length;
  const accepted = Boolean(report?.accepted) && high === 0 && input.echoes.length === 0;
  checks.push(accepted
    ? { id: 'gate', label: 'Safe to show as verified', status: 'pass', detail: 'Every check above passed or only warned.' }
    : { id: 'gate', label: 'Safe to show as verified', status: 'fail', detail: card ? 'This card needs a person to check it before you act on it.' : 'There is no card to show.' });

  return checks;
}

/** Attach deterministic photo bounds to every span in the trust fields. */
export function anchorTrustFields(
  fields: Required<Pick<TrustFields, 'traps' | 'injectionSpans'>> & Pick<TrustFields, 'verificationTelemetry'>,
  boundsOf: (span: AnchoredSpan) => InkRect | null,
): void {
  const anchor = (span: AnchoredSpan) => {
    span.bounds = boundsOf(span);
  };
  for (const trap of fields.traps) {
    anchor(trap.span);
    trap.related?.forEach(anchor);
  }
  fields.injectionSpans.forEach(anchor);
  for (const finding of fields.verificationTelemetry?.skeptic.findings ?? []) {
    if (finding.span) anchor(finding.span);
  }
}
