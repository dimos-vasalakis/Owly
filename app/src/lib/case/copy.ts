/**
 * Deterministic comparison copy for Owly V3 (`plainpaper.case/v1`).
 *
 * Browser-safe pure TypeScript: zero Node imports, zero model calls. Never
 * mutates or reformats printed payment references (including leading zeros),
 * amounts, currency codes, ISO dates or party names.
 */
import { CASE_BOTTOM_LINE } from './types.ts';
import type {
  CaseCandidateStatusKey,
  CaseComparisonResult,
  CaseFinding,
  CaseFindingRuleId,
  CaseChecklistItem,
  CaseFindingCopy,
  CaseVerdictCopy,
  CaseVerdict,
  FormatCaseVerdictCopyFn,
} from './types.ts';

export const CASE_STATUS_PILL_COPY: Readonly<Record<CaseCandidateStatusKey, string>> = {
  match_ready: 'Match',
  conflict: 'Conflict',
  insufficient: 'Retake',
  chronology_blocked: 'Wrong date',
  blocked: 'Blocked',
  reading: 'Reading',
  failed: 'Failed',
  needs_documents: 'Needs photo',
};

export const CASE_REVOCATION_ANNOUNCEMENT =
  'Active receipt or bill changed. The previous reply draft and approval were cleared.';

export function formatCandidateStatusPill(status: CaseCandidateStatusKey): string {
  return CASE_STATUS_PILL_COPY[status];
}

/* ------------------------------------------------------------------------- */
/* Lossless token extraction from CaseFinding (never mutates printed tokens) */
/* ------------------------------------------------------------------------- */

type MissingDocsScope = 'bill_only' | 'receipt_only' | 'both';
type DocumentScope = 'bill' | 'receipt' | 'both';
type NonCompletedState = 'pending' | 'reversed' | 'failed' | 'other';

function detectMissingDocsScope(finding: CaseFinding | undefined): MissingDocsScope {
  if (!finding) return 'both';
  const combined = `${finding.headline} ${finding.reason}`;
  if (/add a receipt|bill has been read/i.test(combined)) {
    return 'receipt_only';
  }
  if (/add the bill|receipt has been read/i.test(combined)) {
    return 'bill_only';
  }
  return 'both';
}

function detectDocumentScope(text: string): DocumentScope {
  if (/both\b/i.test(text) || (/bill/i.test(text) && /receipt/i.test(text))) {
    return 'both';
  }
  if (/receipt/i.test(text)) {
    return 'receipt';
  }
  if (/bill/i.test(text)) {
    return 'bill';
  }
  return 'both';
}

function isWrongFieldReferenceCollision(finding: CaseFinding): boolean {
  if (finding.ruleId !== 'field.reference_mismatch') {
    return false;
  }
  return (
    finding.supportingFactIds.length > 0 ||
    /transaction\s+id/i.test(finding.reason)
  );
}

function extractReferenceMatchToken(finding: CaseFinding): string | null {
  const match = finding.reason.match(/payment reference\s+(.+?)\.?$/i);
  return match ? match[1] : null;
}

function extractReferenceMismatchTokens(finding: CaseFinding): {
  billRef: string | null;
  receiptRef: string | null;
  firstDiffPos: number | null;
} {
  let billRef = finding.diff?.billValue ?? null;
  let receiptRef = finding.diff?.receiptValue ?? null;

  if (billRef === null || receiptRef === null) {
    const match = finding.reason.match(
      /payment reference\s+(.+?),\s*while the receipt prints\s+([^.]+?)(?:\.|$)/i,
    );
    if (match) {
      billRef = billRef ?? match[1];
      receiptRef = receiptRef ?? match[2];
    }
  }

  let firstDiffPos: number | null =
    finding.diff !== null && finding.diff.firstDiffIndex !== null
      ? finding.diff.firstDiffIndex + 1
      : null;

  if (firstDiffPos === null) {
    const posMatch = finding.reason.match(/character\s+(\d+)/i);
    if (posMatch) {
      firstDiffPos = Number(posMatch[1]);
    }
  }

  return { billRef, receiptRef, firstDiffPos };
}

function extractAmountMatchTokens(finding: CaseFinding): {
  amount: string | null;
  currency: string | null;
} {
  const fullMatch = finding.reason.match(/Both documents show\s+(.+?)\s*\(([A-Z]{3})\)\.?$/);
  if (fullMatch) {
    return { amount: fullMatch[1], currency: fullMatch[2] };
  }
  const amountOnly = finding.reason.match(/show\s+(.+?)\.?$/i);
  return { amount: amountOnly ? amountOnly[1] : null, currency: null };
}

function extractAmountMismatchTokens(finding: CaseFinding): {
  billAmount: string | null;
  receiptAmount: string | null;
} {
  let billAmount = finding.diff?.billValue ?? null;
  let receiptAmount = finding.diff?.receiptValue ?? null;

  if (billAmount === null || receiptAmount === null) {
    const match = finding.reason.match(
      /bill requests\s+(.+?),\s*while the receipt shows\s+(.+?)\.?$/i,
    );
    if (match) {
      billAmount = billAmount ?? match[1];
      receiptAmount = receiptAmount ?? match[2];
    }
  }

  return { billAmount, receiptAmount };
}

function extractCurrencyMismatchTokens(finding: CaseFinding): {
  billCurrency: string | null;
  billDisplay: string | null;
  receiptCurrency: string | null;
  receiptDisplay: string | null;
} {
  const match = finding.reason.match(
    /bill is in\s+([A-Z]{3})\s*\((.+?)\),\s*while the receipt is in\s+([A-Z]{3})\s*\((.+?)\)\.?$/i,
  );
  if (match) {
    return {
      billCurrency: match[1],
      billDisplay: match[2],
      receiptCurrency: match[3],
      receiptDisplay: match[4],
    };
  }
  return {
    billCurrency: null,
    billDisplay: finding.diff?.billValue ?? null,
    receiptCurrency: null,
    receiptDisplay: finding.diff?.receiptValue ?? null,
  };
}

function extractPartyMatchTokens(finding: CaseFinding): {
  billParty: string | null;
  receiptParty: string | null;
} {
  const match = finding.reason.match(
    /bill issuer\s*\((.+?)\)\s*matches the receipt recipient\s*\((.+?)\)\.?$/i,
  );
  if (match) {
    return { billParty: match[1], receiptParty: match[2] };
  }
  return { billParty: null, receiptParty: null };
}

function extractPartyMismatchTokens(finding: CaseFinding): {
  billParty: string | null;
  receiptParty: string | null;
} {
  let billParty = finding.diff?.billValue ?? null;
  let receiptParty = finding.diff?.receiptValue ?? null;

  if (billParty === null || receiptParty === null) {
    const match = finding.reason.match(
      /issuer\s+"(.+?)",\s*while the receipt names recipient\s+"(.+?)"/i,
    );
    if (match) {
      billParty = billParty ?? match[1];
      receiptParty = receiptParty ?? match[2];
    }
  }

  return { billParty, receiptParty };
}

function extractQuotedToken(text: string): string | null {
  const match = text.match(/"([^"]+)"/);
  return match ? match[1] : null;
}

function extractIsoDates(text: string): string[] {
  return text.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
}

function detectNonCompletedState(finding: CaseFinding): NonCompletedState {
  const combined = `${finding.headline} ${finding.reason}`.toLowerCase();
  if (/\bpending\b/.test(combined)) return 'pending';
  if (/\breversed\b/.test(combined)) return 'reversed';
  if (/\bfailed\b/.test(combined)) return 'failed';
  return 'other';
}

/* ------------------------------------------------------------------------- */
/* Deterministic copy table                                                  */
/* ------------------------------------------------------------------------- */

interface FindingText {
  headline: string;
  explanation: string;
}

type FindingFormatters = Readonly<
  Record<CaseFindingRuleId, (finding: CaseFinding) => FindingText>
>;

interface VerdictCopyTable {
  verdictFallbackHeadline: Readonly<Record<CaseVerdict, string>>;
  verdictFallbackNextAction: Readonly<Record<CaseVerdict, string>>;
  sameAmountDifferentRefHeadline: string;
  wrongFieldCollisionHeadline: string;
  lowLightHeadline: (scope: DocumentScope) => string;
  missingDocsNextAction: Readonly<Record<MissingDocsScope, string>>;
  blockedNextAction: Readonly<
    Record<
      | 'document.pending'
      | 'document.hostile'
      | 'document.wrong_role'
      | 'document.duplicate_bytes'
      | 'document.internal_contradiction'
      | 'document.failed',
      string
    >
  >;
  insufficientNextAction: Readonly<
    Record<
      | 'field.reference_insufficient'
      | 'field.status_not_completed'
      | 'field.status_insufficient'
      | 'field.amount_insufficient'
      | 'field.party_insufficient'
      | 'field.chronology_insufficient',
      string
    >
  >;
  findings: FindingFormatters;
  buildChecklist: (tokens: MatchedSummaryTokens) => CaseChecklistItem[];
}

interface MatchedSummaryTokens {
  reference: string | null;
  amount: string | null;
  billDate: string | null;
  receiptDate: string | null;
}

function formatScopeLabel(scope: DocumentScope): string {
  if (scope === 'bill') return 'the bill';
  if (scope === 'receipt') return 'the receipt';
  return 'both documents';
}

function formatNonCompletedLabel(state: NonCompletedState): string {
  return state === 'other' ? 'not completed' : state;
}

const COPY: VerdictCopyTable = {
  verdictFallbackHeadline: {
    needs_documents: 'Does this receipt belong to this bill?',
    blocked: 'Comparison blocked until the document issue is resolved.',
    conflict: 'The bill and receipt do not match.',
    insufficient: 'Not enough verified evidence to match.',
    chronology_blocked: 'Receipt is not earlier than notice.',
    match_ready: 'The details match. Was it credited?',
  },
  verdictFallbackNextAction: {
    needs_documents: 'Add a photo of the bill and a photo of the receipt.',
    blocked: 'Retry reading the failed document or replace it with a clearer photo.',
    conflict: 'Check whether another receipt matches this bill, or replace one of the documents.',
    insufficient: 'Retake or replace the unclear document so every required line is readable.',
    chronology_blocked:
      'Check whether an earlier receipt applies, or wait for the issuer to confirm on a later statement.',
    match_ready: 'Review the cautious reply draft before copying or printing.',
  },
  sameAmountDifferentRefHeadline: 'Same amount, different payment reference.',
  wrongFieldCollisionHeadline:
    'Right digits, wrong field (bank transaction ID, not payment reference).',
  lowLightHeadline: (scope) =>
    scope === 'both'
      ? 'Retake both documents in better light.'
      : `Retake ${formatScopeLabel(scope)} in better light.`,
  missingDocsNextAction: {
    receipt_only: 'Add a photo of the payment receipt to compare it with the bill.',
    bill_only: 'Add a photo of the bill or notice to compare it with the receipt.',
    both: 'Add a photo of the bill and a photo of the receipt.',
  },
  blockedNextAction: {
    'document.pending': 'Wait for the current document read to finish, or remove the pending slot.',
    'document.hostile': 'Remove the blocked document and upload an ordinary photo of the paperwork.',
    'document.wrong_role':
      'Remove the misplaced document and add the matching bill or receipt in the right slot.',
    'document.duplicate_bytes':
      'Replace one of the slots so you are comparing two separate documents.',
    'document.internal_contradiction':
      'Replace the page with conflicting values, or check the original paperwork with the issuer.',
    'document.failed': 'Retry reading the failed document or replace it with a clearer photo.',
  },
  insufficientNextAction: {
    'field.reference_insufficient':
      'Retake the receipt or bill with the payment reference clearly visible.',
    'field.status_not_completed':
      'Wait until the transfer is completed and upload a receipt showing a completed status.',
    'field.status_insufficient':
      'Upload a receipt where the completed payment status is clearly visible.',
    'field.amount_insufficient':
      'Retake the photo with the full amount and currency clearly visible.',
    'field.party_insufficient':
      'Retake the photo with the issuer and recipient names clearly visible.',
    'field.chronology_insufficient':
      'Retake the photo with unambiguous dates clearly visible on both documents.',
  },
  findings: {
    'documents.missing': (finding) => {
      const scope = detectMissingDocsScope(finding);
      if (scope === 'receipt_only') {
        return {
          headline: 'Add a receipt to compare.',
          explanation:
            'The bill has been read. Add a payment receipt to compare the printed details.',
        };
      }
      if (scope === 'bill_only') {
        return {
          headline: 'Add the bill to compare.',
          explanation:
            'The receipt has been read. Add the bill or payment notice to compare the printed details.',
        };
      }
      return {
        headline: 'Does this receipt belong to this bill?',
        explanation:
          'Add both the bill and the receipt so Owly can compare their printed details side by side.',
      };
    },
    'document.pending': (finding) => {
      const scope = detectDocumentScope(`${finding.headline} ${finding.reason}`);
      return {
        headline: `Reading ${formatScopeLabel(scope)}.`,
        explanation: `Owly is still reading ${formatScopeLabel(scope)}. Comparison and drafting stay disabled until reading finishes.`,
      };
    },
    'document.failed': (finding) => {
      const scope = detectDocumentScope(`${finding.headline} ${finding.reason}`);
      return {
        headline:
          scope === 'both'
            ? 'Both documents could not be read.'
            : `Could not read ${formatScopeLabel(scope)}.`,
        explanation:
          'Owly could not read every required line reliably. Retry or replace the failed photo with a clearer image.',
      };
    },
    'document.hostile': (finding) => {
      const scope = detectDocumentScope(finding.reason);
      return {
        headline: 'Document blocked due to embedded instructions.',
        explanation: `Owly detected text addressed to an AI system in ${formatScopeLabel(scope)} and refused to trust its fields.`,
      };
    },
    'document.wrong_role': () => ({
      headline: 'Document is in the wrong slot.',
      explanation:
        'A bill or receipt was placed in the wrong slot. Move each document to its matching slot before comparing.',
    }),
    'document.duplicate_bytes': () => ({
      headline: 'The exact same image is in both slots.',
      explanation:
        'Both slots contain identical image bytes. One document cannot serve as both the bill and the receipt.',
    }),
    'document.internal_contradiction': (finding) => {
      const scope = detectDocumentScope(finding.reason);
      return {
        headline: 'Conflicting details on the same page.',
        explanation: `Owly found contradictory values printed within ${formatScopeLabel(scope)} and blocked drafting.`,
      };
    },
    'field.reference_match': (finding) => {
      const ref = extractReferenceMatchToken(finding);
      return {
        headline: 'Payment references match.',
        explanation: ref
          ? `Both documents print the exact payment reference ${ref}.`
          : 'Both documents print the exact same payment reference.',
      };
    },
    'field.reference_mismatch': (finding) => {
      const { billRef, receiptRef, firstDiffPos } = extractReferenceMismatchTokens(finding);
      if (isWrongFieldReferenceCollision(finding)) {
        const detail =
          billRef && receiptRef
            ? `The bill prints payment reference ${billRef}, while the receipt prints payment reference ${receiptRef}. The matching digits ${billRef} appear in the receipt’s bank transaction ID, not its payment reference.`
            : 'The matching digits appear in the receipt’s bank transaction ID, not its payment reference. Owly does not treat a bank transaction ID as a payment reference.';
        return {
          headline: COPY.wrongFieldCollisionHeadline,
          explanation: detail,
        };
      }
      const posNote =
        firstDiffPos !== null ? ` They first differ at character ${firstDiffPos}.` : '';
      return {
        headline: 'Different payment reference.',
        explanation:
          billRef && receiptRef
            ? `The bill prints payment reference ${billRef}, while the receipt prints ${receiptRef}.${posNote}`
            : 'The payment reference printed on the bill does not match the payment reference on the receipt.',
      };
    },
    'field.reference_insufficient': (finding) => {
      if (!finding.reason.includes('does not show a readable payment reference')) {
        return { headline: 'Payment reference not verified.', explanation: finding.reason };
      }
      const scope = detectDocumentScope(`${finding.headline} ${finding.reason}`);
      return {
        headline: 'Cropped or missing reference.',
        explanation: `The payment reference is cropped, missing, or unreadable on ${formatScopeLabel(scope)}. Owly treats an unclear reference as insufficient evidence, not a mismatch.`,
      };
    },
    'field.amount_match': (finding) => {
      const { amount, currency } = extractAmountMatchTokens(finding);
      const amountText = amount ? (currency ? `${amount} (${currency})` : amount) : null;
      return {
        headline: 'Amounts match.',
        explanation: amountText
          ? `Both documents show ${amountText}.`
          : 'Both documents show the same amount and currency.',
      };
    },
    'field.amount_mismatch': (finding) => {
      const { billAmount, receiptAmount } = extractAmountMismatchTokens(finding);
      return {
        headline: 'Different amount.',
        explanation:
          billAmount && receiptAmount
            ? `The bill requests ${billAmount}, while the receipt shows ${receiptAmount}.`
            : 'The amount requested on the bill differs from the amount shown on the receipt.',
      };
    },
    'field.currency_mismatch': (finding) => {
      const { billCurrency, billDisplay, receiptCurrency, receiptDisplay } =
        extractCurrencyMismatchTokens(finding);
      let explanation = 'The bill and the receipt use different currencies.';
      if (billCurrency && billDisplay && receiptCurrency && receiptDisplay) {
        explanation = `The bill is in ${billCurrency} (${billDisplay}), while the receipt is in ${receiptCurrency} (${receiptDisplay}).`;
      } else if (billDisplay && receiptDisplay) {
        explanation = `The bill shows ${billDisplay}, while the receipt shows ${receiptDisplay} in a different currency.`;
      }
      return {
        headline: 'Different currency.',
        explanation,
      };
    },
    'field.amount_insufficient': () => ({
      headline: 'Amount or currency is unclear.',
      explanation:
        'Both documents need a clearly printed amount with an explicit currency before they can be compared.',
    }),
    'field.party_match': (finding) => {
      const { billParty, receiptParty } = extractPartyMatchTokens(finding);
      return {
        headline: 'Issuer and recipient match.',
        explanation:
          billParty && receiptParty
            ? `The bill issuer (${billParty}) matches the receipt recipient (${receiptParty}).`
            : 'The bill issuer matches the receipt recipient.',
      };
    },
    'field.party_mismatch': (finding) => {
      const { billParty, receiptParty } = extractPartyMismatchTokens(finding);
      return {
        headline: 'Different recipient.',
        explanation:
          billParty && receiptParty
            ? `The bill names issuer "${billParty}", while the receipt names recipient "${receiptParty}".`
            : 'The issuer named on the bill does not match the recipient named on the receipt.',
      };
    },
    'field.party_insufficient': () => ({
      headline: 'Issuer or recipient is unclear.',
      explanation:
        'Both the bill issuer name and the receipt recipient name must be printed clearly to compare them.',
    }),
    'field.status_completed': (finding) => {
      const rawStatus = extractQuotedToken(finding.reason);
      return {
        headline: 'Receipt marks transfer completed.',
        explanation: rawStatus
          ? `The receipt prints payment status "${rawStatus}".`
          : 'The receipt explicitly marks the transfer as completed.',
      };
    },
    'field.status_not_completed': (finding) => {
      const state = detectNonCompletedState(finding);
      const rawStatus = extractQuotedToken(finding.reason);
      const stateLabel = formatNonCompletedLabel(state);
      return {
        headline: 'Pending or reversed transfer.',
        explanation: rawStatus
          ? `The receipt status is "${rawStatus}" (${stateLabel}). Owly only supports a match when the transfer is explicitly marked completed.`
          : `The transfer is marked ${stateLabel}, not completed. Owly only supports a match when the transfer is explicitly marked completed.`,
      };
    },
    'field.status_insufficient': () => ({
      headline: 'Receipt payment status is unclear.',
      explanation:
        'The receipt does not clearly show whether the transfer completed. Upload a receipt showing a completed payment status.',
    }),
    'field.chronology_ok': (finding) => {
      const [receiptIso, billIso] = extractIsoDates(finding.reason);
      return {
        headline: 'Receipt predates the bill.',
        explanation:
          receiptIso && billIso
            ? `The receipt is dated ${receiptIso}, which is earlier than the bill issue date (${billIso}).`
            : 'The receipt completion date is earlier than the bill issue date.',
      };
    },
    'field.chronology_same_or_later': (finding) => {
      const [receiptIso, billIso] = extractIsoDates(finding.reason);
      const isSameDay =
        (receiptIso !== undefined && billIso !== undefined && receiptIso === billIso) ||
        /same day/i.test(`${finding.headline} ${finding.reason}`);
      let explanation: string;
      if (receiptIso && billIso) {
        explanation = isSameDay
          ? `The receipt completion date (${receiptIso}) is on the same day as the bill issue date (${billIso}), so it does not show a prior payment before the notice was issued. No pre-notice reconciliation draft is available.`
          : `The receipt completion date (${receiptIso}) is after the bill issue date (${billIso}), so it does not show a prior payment before the notice was issued. No pre-notice reconciliation draft is available.`;
      } else {
        explanation =
          'The receipt completion date is not earlier than the bill issue date, so no pre-notice reconciliation draft is available.';
      }
      return {
        headline: 'Receipt is not earlier than notice.',
        explanation,
      };
    },
    'field.chronology_insufficient': () => ({
      headline: 'Document dates are missing or ambiguous.',
      explanation:
        'Clear, unambiguous dates are needed on both the bill and the receipt to verify their order.',
    }),
  },
  buildChecklist: ({ reference, amount, billDate, receiptDate }) => {
    const billDetails = [billDate, amount, reference].filter((v): v is string => v !== null);
    const receiptDetails = [receiptDate, amount, reference].filter((v): v is string => v !== null);
    return [
      {
        id: 'attach_bill_notice',
        label: 'Copy of the bill or payment notice',
        note:
          billDetails.length > 0
            ? `Attach separately showing ${billDetails.join(', ')}. Owly never attaches or sends files automatically.`
            : 'Attach a clear copy of the bill or notice yourself. Owly never attaches or sends files automatically.',
      },
      {
        id: 'attach_payment_receipt',
        label: 'Copy of the completed payment receipt',
        note:
          receiptDetails.length > 0
            ? `Attach separately showing ${receiptDetails.join(', ')}. Hide bank account or card numbers you do not need to share.`
            : 'Attach a clear copy of the completed receipt yourself. Hide bank account or card numbers you do not need to share.',
      },
      {
        id: 'verify_official_contact',
        label: 'Send only through an official contact you find yourself',
        note: 'Use the issuer’s official website, portal, or member card rather than unverified details printed on a notice.',
      },
    ];
  },
};

/* ------------------------------------------------------------------------- */
/* Main deterministic verdict formatter                                      */
/* ------------------------------------------------------------------------- */

function extractMatchedSummaryTokens(findings: readonly CaseFinding[]): MatchedSummaryTokens {
  const refMatch = findings.find((f) => f.ruleId === 'field.reference_match');
  const amountMatch = findings.find((f) => f.ruleId === 'field.amount_match');
  const chronologyOk = findings.find((f) => f.ruleId === 'field.chronology_ok');

  const reference = refMatch ? extractReferenceMatchToken(refMatch) : null;
  const amount = amountMatch ? extractAmountMatchTokens(amountMatch).amount : null;
  const dates = chronologyOk ? extractIsoDates(chronologyOk.reason) : [];

  return {
    reference,
    amount,
    receiptDate: dates[0] ?? null,
    billDate: dates[1] ?? null,
  };
}

function selectVerdictHeadlineAndAction(
  comparison: CaseComparisonResult,
  findingCopies: readonly CaseFindingCopy[],
): { headline: string; nextAction: string } {
  const rawFindings = comparison.findings;
  const hasRule = (ruleId: CaseFindingRuleId) => rawFindings.some((f) => f.ruleId === ruleId);

  switch (comparison.verdict) {
    case 'needs_documents': {
      const missingFinding = rawFindings.find((f) => f.ruleId === 'documents.missing');
      const missingCopy = findingCopies.find((f) => f.ruleId === 'documents.missing');
      const scope = detectMissingDocsScope(missingFinding);
      return {
        headline: missingCopy?.headline ?? COPY.verdictFallbackHeadline.needs_documents,
        nextAction: COPY.missingDocsNextAction[scope],
      };
    }

    case 'blocked': {
      const firstBlocked = findingCopies.find((f) => f.outcome === 'blocked');
      let nextAction = COPY.verdictFallbackNextAction.blocked;
      if (firstBlocked) {
        switch (firstBlocked.ruleId) {
          case 'document.pending':
          case 'document.hostile':
          case 'document.wrong_role':
          case 'document.duplicate_bytes':
          case 'document.internal_contradiction':
          case 'document.failed':
            nextAction = COPY.blockedNextAction[firstBlocked.ruleId];
            break;
          default:
            nextAction = COPY.verdictFallbackNextAction.blocked;
        }
      }
      return {
        headline: firstBlocked?.headline ?? COPY.verdictFallbackHeadline.blocked,
        nextAction,
      };
    }

    case 'conflict': {
      const wrongFieldFinding = findingCopies.find((f) => f.isWrongFieldCollision);
      let headline: string;
      if (wrongFieldFinding) {
        headline = COPY.wrongFieldCollisionHeadline;
      } else if (hasRule('field.amount_match') && hasRule('field.reference_mismatch')) {
        headline = COPY.sameAmountDifferentRefHeadline;
      } else {
        const firstConflict = findingCopies.find((f) => f.outcome === 'conflict');
        headline = firstConflict?.headline ?? COPY.verdictFallbackHeadline.conflict;
      }
      return {
        headline,
        nextAction: COPY.verdictFallbackNextAction.conflict,
      };
    }

    case 'insufficient': {
      const isLowLight = /better light/i.test(comparison.headline);
      const refGap = findingCopies.find((f) => f.ruleId === 'field.reference_insufficient');
      const firstInsufficient = findingCopies.find((f) => f.outcome === 'insufficient');
      const headline = isLowLight
        ? COPY.lowLightHeadline(detectDocumentScope(comparison.headline))
        : (refGap ?? firstInsufficient)?.headline ?? COPY.verdictFallbackHeadline.insufficient;

      let nextAction = COPY.verdictFallbackNextAction.insufficient;
      if (hasRule('field.reference_insufficient')) {
        nextAction = COPY.insufficientNextAction['field.reference_insufficient'];
      } else if (hasRule('field.status_not_completed')) {
        nextAction = COPY.insufficientNextAction['field.status_not_completed'];
      } else if (hasRule('field.status_insufficient')) {
        nextAction = COPY.insufficientNextAction['field.status_insufficient'];
      } else if (hasRule('field.amount_insufficient')) {
        nextAction = COPY.insufficientNextAction['field.amount_insufficient'];
      } else if (hasRule('field.party_insufficient')) {
        nextAction = COPY.insufficientNextAction['field.party_insufficient'];
      } else if (hasRule('field.chronology_insufficient')) {
        nextAction = COPY.insufficientNextAction['field.chronology_insufficient'];
      }

      return { headline, nextAction };
    }

    case 'chronology_blocked': {
      const chronoFinding = findingCopies.find((f) => f.outcome === 'chronology_blocked');
      return {
        headline: chronoFinding?.headline ?? COPY.verdictFallbackHeadline.chronology_blocked,
        nextAction: COPY.verdictFallbackNextAction.chronology_blocked,
      };
    }

    case 'match_ready':
      return {
        headline: COPY.verdictFallbackHeadline.match_ready,
        nextAction: COPY.verdictFallbackNextAction.match_ready,
      };
  }
}

export const formatCaseVerdictCopy: FormatCaseVerdictCopyFn = (comparison: CaseComparisonResult): CaseVerdictCopy => {
  const findingCopies: CaseFindingCopy[] = comparison.findings.map((finding) => {
    const formatted = COPY.findings[finding.ruleId](finding);
    return {
      ruleId: finding.ruleId,
      outcome: finding.outcome,
      field: finding.field,
      headline: formatted.headline,
      explanation: formatted.explanation,
      isWrongFieldCollision: isWrongFieldReferenceCollision(finding),
    };
  });

  const { headline, nextAction } = selectVerdictHeadlineAndAction(
    comparison,
    findingCopies,
  );

  const summaryTokens = extractMatchedSummaryTokens(comparison.findings);

  return {
    verdict: comparison.verdict,
    statusPill: formatCandidateStatusPill(comparison.verdict),
    headline,
    nextAction,
    findings: findingCopies,
    checklistTitle: 'What to attach yourself',
    checklist: COPY.buildChecklist(summaryTokens),
    revocationAnnouncement: CASE_REVOCATION_ANNOUNCEMENT,
    bottomLine: CASE_BOTTOM_LINE,
  };
};
