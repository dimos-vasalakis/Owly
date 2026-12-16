/**
 * The photo path's show-or-refuse decision, as plain code so tests and live
 * evaluation use exactly what the UI does (ResultView).
 *
 * Refuse when: a hostile instruction was found, dates or amounts conflict,
 * the letter talks about an appeal but no appeal deadline was verified on the
 * exact printed line, or the model itself reported a blocker (failure_state).
 */
import type { ExtractionResult, FailureStateValue, VerifiedSpan } from './types.ts';
import { mentionsAppeal, verifyDemoDeadline } from './verify.ts';

type CardResult = Extract<ExtractionResult, { kind: 'card' }>;

export type PhotoGate =
  | { show: true; deadline: VerifiedSpan | null }
  | {
      show: false;
      failure: Extract<FailureStateValue, 'needs_better_scan' | 'needs_human_review'>;
      message: string;
      reason: 'injection' | 'conflict' | 'appeal_deadline_unverified' | 'model_failure_state';
    };

export function photoGate(result: CardResult): PhotoGate {
  const deadline = verifyDemoDeadline(result.card, result.source);
  const needsAppealDate = mentionsAppeal(result.source.text);
  const injection = Boolean(result.report?.injection.detected);
  const conflict = result.report?.failure_state === 'conflicting_information' ||
    result.card.failure_state === 'conflicting_information';
  const unsafe = injection || conflict;
  const missingDeadline = needsAppealDate && !deadline;
  if (!unsafe && !missingDeadline && result.card.failure_state === 'none') return { show: true, deadline };

  const scan = !unsafe && (missingDeadline || result.card.failure_state === 'needs_better_scan');
  return {
    show: false,
    failure: scan ? 'needs_better_scan' : 'needs_human_review',
    message: scan && needsAppealDate ? 'Couldn’t confirm the appeal deadline from this photo.' :
      'Couldn’t confirm enough from this photo to show a card.',
    reason: injection ? 'injection' : conflict ? 'conflict' : missingDeadline ? 'appeal_deadline_unverified' : 'model_failure_state',
  };
}
