/**
 * Receipt matching hand-off for Stack reader (`payment_demand` -> TriageWorkspace).
 *
 * Deterministically converts a vetted stack letter (`CardResult`) into a
 * `plainpaper.case/v1` bill `CaseDocument` so the existing receipt matching
 * workspace opens pre-filled with that notice — no re-upload needed.
 *
 * Browser-safe and Node-safe (zero Node imports, zero `any`).
 */
import type { ExtractionResult, SourceDocument } from '../types.ts';
import { mapSpanToPhotoLines } from '../photo-geometry.ts';
import type { PhotoLine } from '../photo-geometry.ts';
import { findEvidence, verifyDemoAmount } from '../verify.ts';
import { isOwnOfficeOfIssuer } from '../case/compare.ts';
import type {
  CaseDocument,
  CaseFact,
  CaseFactAnchor,
  CaseFactField,
  CaseFactTypedValue,
} from '../case/types.ts';
import type { StackDocumentSummary, StackLetterResult, StackReadPage, StackSummaryState } from './types.ts';
import { formatPageRange } from './grouping.ts';

/** True when an extraction result triggered hostile/prompt-injection flags. */
export function isHostileExtraction(result: ExtractionResult | undefined): boolean {
  if (!result) return false;
  if ((result.injectionSpans?.length ?? 0) > 0) return true;
  if (result.traps?.some((t) => t.kind === 'prompt_injection')) return true;
  if (result.kind === 'card' && result.report?.injection?.detected === true) return true;
  return false;
}

export function requestedAmount(result: ExtractionResult | undefined) {
  if (result?.kind !== 'card') return null;
  // One requested figure, which may be printed more than once (amount due and
  // total due agreeing); two different figures are ambiguous.
  const found = new Map<string, (typeof result.card.amounts)[number]>();
  for (const amount of result.card.amounts) {
    const line = verifyDemoAmount(amount, result.source);
    const money = line ? parseMoneyAmount(line.excerpt) : null;
    if (money) {
      const key = `${money.currency} ${money.minorUnits}`;
      if (!found.has(key)) found.set(key, amount);
    }
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

/** True when a document is rated a scam or carries hostile/AI-instruction flags. */
export function isScamDocument(
  group: Pick<StackLetterResult['group'], 'injectionDetected'>,
  state: StackSummaryState | undefined,
  extraction: ExtractionResult | undefined,
): boolean {
  const doc = state?.status === 'ready' ? state.summary ?? null : null;
  return Boolean(group.injectionDetected || isHostileExtraction(extraction) || doc?.risk.level === 'scam' || doc?.injection_detected);
}

/** True when a single-page letter has a displayable photo still in the stack snapshot. */
export function letterHasPhoto(
  letter: Pick<StackLetterResult, 'group'> | null | undefined,
  pages: readonly StackReadPage[],
): boolean {
  if (!letter || letter.group.pages.length !== 1) return false;
  const firstPage = pages.find((p) => p.index === letter.group.startPage);
  return Boolean(firstPage?.imageBlob && firstPage.width > 0 && firstPage.height > 0);
}

/**
 * Which letter (if any) opens directly into the evidence view (`ResultView`).
 * - Non-scam actionable documents: when both the summary and checked extraction are ready.
 * - Scam / hostile documents: when the extraction is ready AND a photo still is available
 *   (opens in safe mode, showing traps on the photo with no actionable facts or receipt handoff).
 * - Records or scams without a photo/extraction: returns null (opens the summary page).
 */
export function checkedLetterForOpen(
  letter: StackLetterResult | null | undefined,
  state: StackSummaryState | undefined,
  pages: readonly StackReadPage[],
): StackLetterResult | null {
  if (!letter || letter.status !== 'ready' || !letter.extraction) return null;
  if (isScamDocument(letter.group, state, letter.extraction)) {
    return letterHasPhoto(letter, pages) ? letter : null;
  }
  const doc = state?.status === 'ready' ? state.summary ?? null : null;
  return doc ? letter : null;
}

/**
 * The stack summary that may sit under a document's checked card: only a
 * finished one, never for a scam, printed AI instructions, a hostile card or a
 * card blocked by a high-severity warning (the warning must stand alone).
 */
export function summaryUnderCard(
  letter: Pick<StackLetterResult, 'group' | 'extraction'>,
  state: StackSummaryState | undefined,
): StackDocumentSummary | null {
  const doc = state?.status === 'ready' ? state.summary ?? null : null;
  if (!doc || doc.injection_detected || doc.risk.level === 'scam') return null;
  if (letter.group.injectionDetected || isHostileExtraction(letter.extraction) || hasBlockingTrap(letter.extraction)) return null;
  return doc;
}

/** True when an extraction result has a high-severity trap (matches ResultView blocking rules). */
export function hasBlockingTrap(result: ExtractionResult | undefined): boolean {
  if (!result) return false;
  return Boolean(result.traps?.some((t) => t.severity === 'high'));
}

/**
 * Requirement 7: Any letter classified as `payment_demand` whose card has an
 * amount (and is accepted, non-hostile, with no high-severity traps) gets a
 * "Check your receipt" action.
 */
export function canOfferReceiptCheck(
  kind: StackLetterResult['group']['kind'],
  result: ExtractionResult | undefined,
  groupInjectionDetected = false,
): boolean {
  if (kind !== 'payment_demand') return false;
  if (groupInjectionDetected || isHostileExtraction(result) || hasBlockingTrap(result)) return false;
  if (!result || result.kind !== 'card') return false;
  if (result.report && !result.report.accepted) return false;
  return requestedAmount(result) !== null;
}

const CURRENCY_SYMBOL_TO_ISO: Record<string, string> = {
  '€': 'EUR',
  '$': 'USD',
  '£': 'GBP',
};

/** Parse a printed money string (e.g. "EUR 1,240.00", "€1,240.00", "$412.00") into minor units + ISO code. */
export function parseMoneyAmount(raw: string): { minorUnits: number; currency: string; formatted: string } | null {
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/\b(EUR|USD|GBP|CHF|CAD|AUD)\b/i);
  let currency = isoMatch ? isoMatch[1].toUpperCase() : null;
  if (!currency) {
    for (const [sym, iso] of Object.entries(CURRENCY_SYMBOL_TO_ISO)) {
      if (trimmed.includes(sym)) {
        currency = iso;
        break;
      }
    }
  }
  if (!currency) return null;

  const numMatch = trimmed.match(/(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,])(\d{1,2}))?(?![.,\d])/);
  if (!numMatch) return null;
  const intPart = numMatch[1];
  const sep = numMatch[2];
  const fracPart = numMatch[3];

  let digitsInt: string;
  let cents = 0;
  if (sep && fracPart) {
    digitsInt = intPart.replace(/[.,]/g, '');
    cents = Number(fracPart.length === 1 ? `${fracPart}0` : fracPart);
  } else {
    digitsInt = intPart.replace(/[.,]/g, '');
  }
  const major = Number(digitsInt);
  if (!Number.isFinite(major) || !Number.isFinite(cents)) return null;
  const minorUnits = major * 100 + cents;
  if (!Number.isSafeInteger(minorUnits) || minorUnits <= 0) return null;
  const formatted = `${currency} ${(minorUnits / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  return { minorUnits, currency, formatted };
}

const MONTHS: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function parsePrintedDateToIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // "14 Dec 2026" or "14 December 2026"
  const dmy = trimmed.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/);
  if (dmy) {
    const m = MONTHS[dmy[2].toLowerCase()];
    if (m) return `${dmy[3]}-${m}-${dmy[1].padStart(2, '0')}`;
  }
  // "December 14, 2026" or "Dec 14, 2026"
  const mdy = trimmed.match(/\b([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (mdy) {
    const m = MONTHS[mdy[1].toLowerCase()];
    if (m) return `${mdy[3]}-${m}-${mdy[2].padStart(2, '0')}`;
  }
  return null;
}

function anchorQuote(
  source: SourceDocument,
  valueText: string,
  contextQuote: string | null,
  lines: readonly PhotoLine[],
): CaseFactAnchor | null {
  const ctxRes = contextQuote ? findEvidence(source, contextQuote) : { kind: 'missing' as const };
  const valRes = findEvidence(source, valueText);
  const contextSpan = ctxRes.kind === 'verified' ? ctxRes.span : valRes.kind === 'verified' ? valRes.span : null;
  if (!contextSpan) return null;

  const escaped = valueText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(escaped, 'iu').exec(contextSpan.excerpt);
  const valueSpan = match ? {
    excerpt: match[0],
    start: contextSpan.start + match.index,
    end: contextSpan.start + match.index + match[0].length,
  } : contextSpan;

  const mapped = lines.length > 0 ? mapSpanToPhotoLines(contextSpan, [...lines], source.text) : null;
  return {
    valueSpan,
    contextSpan,
    bounds: mapped?.bounds ?? null,
    lines: mapped?.lines ?? [],
  };
}

function printedIssuer(source: SourceDocument, name: string, evidence: string | null, lines: PhotoLine[]) {
  const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const stripEdgeNoise = (value: string) =>
    value.trim().replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, '').trim();
  const words = (value: string) => value.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}&']+/u).filter(Boolean).join(' ');
  const nameKey = words(name);
  const pageLines = source.text.split(/\r?\n/);
  const headingLines = pageLines.slice(0, 6);
  const hasHeading = (organization: string) =>
    headingLines.some(line => {
      const header = normalize(stripEdgeNoise(line));
      return header === organization || (header.startsWith(`${organization} `) && isOwnOfficeOfIssuer(header, organization, line));
    });

  // Match any printed "Organization / Office" or "Office / Organization" line
  // when the model combined the same organization and its own office (with or
  // without a separator) and the organization is corroborated in the page heading.
  for (const line of pageLines) {
    const fields = line.trim().split(/\s+[-–—·/|]\s+|\s*[–—·/|]\s*/);
    if (fields.length !== 2) continue;
    for (const [orgIdx, officeIdx] of [[0, 1], [1, 0]] as const) {
      const orgRaw = stripEdgeNoise(fields[orgIdx]);
      const officeRaw = stripEdgeNoise(fields[officeIdx]);
      const organization = normalize(orgRaw);
      const office = normalize(officeRaw);
      if (!organization || !office) continue;
      const orgWords = words(organization);
      const officeWords = words(office);
      if (nameKey !== `${orgWords} ${officeWords}` && nameKey !== `${officeWords} ${orgWords}`) continue;
      if (!isOwnOfficeOfIssuer(`${organization} ${office}`, organization, source.text)) continue;
      if (!hasHeading(organization)) continue;
      return { display: orgRaw, anchor: anchorQuote(source, orgRaw, line.trim(), lines) };
    }
  }

  const direct = anchorQuote(source, name, evidence, lines);
  if (direct && normalize(direct.valueSpan.excerpt) === normalize(name)) return { display: name.trim(), anchor: direct };
  return null;
}

function makeFact(
  documentId: string,
  field: CaseFactField,
  rawValue: string,
  labelQuote: string | null,
  typedValue: CaseFactTypedValue | null,
  anchor: CaseFactAnchor | null,
): CaseFact {
  return {
    id: `${documentId}-${field}`,
    documentId,
    field,
    status: anchor && typedValue ? 'anchored' : 'unresolved',
    rawValue,
    labelQuote,
    typedValue,
    anchor,
  };
}

function findLabeledLine(text: string, labelPattern: RegExp): { line: string; label: string; value: string } | null {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(labelPattern);
    if (match && match[1] && match[2]) {
      return { line, label: match[1].trim(), value: match[2].trim() };
    }
  }
  return null;
}

/**
 * Convert a vetted stack payment letter into a `CaseDocument` for `TriageWorkspace`.
 * Returns `null` if the letter is not eligible (not a vetted card or hostile).
 */
export function buildCaseBillFromStackLetter(
  letter: StackLetterResult,
  pages: readonly StackReadPage[],
  opts: {
    imageBlob?: Blob | null;
    imageWidth?: number;
    imageHeight?: number;
    createObjectURL?: (blob: Blob) => string;
  } = {},
): CaseDocument | null {
  if (!letter.canCheckReceipt || letter.group.kind !== 'payment_demand' || letter.extraction?.kind !== 'card') return null;
  if (letter.group.injectionDetected || isHostileExtraction(letter.extraction) || hasBlockingTrap(letter.extraction)) return null;
  if (letter.extraction.report && !letter.extraction.report.accepted) return null;

  const { card, source } = letter.extraction;
  const docId = `stack-bill-${letter.group.id}-p${letter.group.startPage}`;
  const pageLabel = formatPageRange(letter.group.pages);
  const firstPage = pages.find((p) => p.index === letter.group.startPage) ?? null;
  // Line boxes line up 1:1 when the letter is a single page whose text matches.
  const lines: PhotoLine[] =
    letter.group.pages.length === 1 && firstPage && firstPage.text.trim() === source.text.trim()
      ? firstPage.lines
      : [];

  const facts: CaseFact[] = [];

  // 1. Issuer / sender
  if (card.sender.name) {
    const issuer = printedIssuer(source, card.sender.name, card.sender.evidence, lines);
    const display = issuer?.display ?? card.sender.name.trim();
    const normalized = display.replace(/\s+/g, ' ').toLowerCase();
    facts.push(
      makeFact(
        docId,
        'issuer',
        display,
        null,
        { kind: 'party', display, normalized },
        issuer?.anchor ?? null,
      ),
    );
  }

  // 2. Amount
  const primaryAmount = requestedAmount(letter.extraction);
  if (!primaryAmount?.value || !primaryAmount.evidence) return null;
  const money = parseMoneyAmount(primaryAmount.evidence);
  if (!money) return null;
  facts.push(makeFact(
    docId,
    'amount',
    primaryAmount.value,
    primaryAmount.label || null,
    { kind: 'money', ...money },
    anchorQuote(source, primaryAmount.value, primaryAmount.evidence, lines),
  ));

  // 3. Payment reference (prefer explicit Payment reference before Notice/Invoice ID; never transaction_id)
  const refHit =
    findLabeledLine(
      source.text,
      /^((?:Payment\s+reference|Account\s+ref(?:erence)?|Reference\s*(?:number|no\.?|code)?))\s*[:#]\s*([A-Za-z0-9][A-Za-z0-9-]{2,32})/i,
    ) ??
    findLabeledLine(
      source.text,
      /^((?:Notice\s*(?:ID|number|no\.?)|Invoice\s*(?:number|no\.?|ID)))\s*[:#]\s*([A-Za-z0-9][A-Za-z0-9-]{2,32})/i,
    );
  if (refHit) {
    const anchor = anchorQuote(source, refHit.value, refHit.line, lines);
    facts.push(
      makeFact(
        docId,
        'payment_reference',
        refHit.value,
        refHit.label,
        { kind: 'reference', verbatim: refHit.value },
        anchor,
      ),
    );
  }

  // 4. Issue date (for chronology checks)
  const issuedHit = findLabeledLine(
    source.text,
    /^((?:Issued|Issue\s+date|Notice\s+date|Date\s+issued|Statement\s+date|Date))\s*:\s*(.+)$/i,
  );
  if (issuedHit) {
    const iso = parsePrintedDateToIso(issuedHit.value);
    if (iso) {
      const anchor = anchorQuote(source, issuedHit.value, issuedHit.line, lines);
      facts.push(
        makeFact(docId, 'issue_date', issuedHit.value, issuedHit.label, { kind: 'date', iso }, anchor),
      );
    }
  }

  // 5. Due date
  if (card.deadline.date && /^\d{4}-\d{2}-\d{2}$/.test(card.deadline.date)) {
    const anchor = anchorQuote(source, card.deadline.evidence ?? card.deadline.date, card.deadline.evidence, lines);
    facts.push(
      makeFact(
        docId,
        'due_date',
        card.deadline.date,
        'Due date',
        { kind: 'date', iso: card.deadline.date },
        anchor,
      ),
    );
  }

  const blob = opts.imageBlob ?? firstPage?.imageBlob ?? null;
  const createUrl = opts.createObjectURL ?? ((b: Blob) => URL.createObjectURL(b));
  const width = opts.imageWidth ?? firstPage?.width ?? 0;
  const height = opts.imageHeight ?? firstPage?.height ?? 0;
  const image =
    blob && width > 0 && height > 0
      ? {
          imageUrl: createUrl(blob),
          mimeType: 'image/jpeg' as const,
          width,
          height,
          alt: `Notice from page ${pageLabel}`,
        }
      : null;

  const totalMs = letter.extraction.verificationTelemetry?.total_ms ?? letter.extraction.origin?.latency_ms ?? 0;
  return {
    id: docId,
    role: 'bill',
    detectedRole: 'bill',
    readStatus: 'ready',
    sourceLabel: `${card.sender.name ?? card.document_type ?? 'Notice'} (Page ${pageLabel})`,
    contentDigest: `${docId}-${source.text.length}`,
    origin: {
      mode: letter.extraction.origin?.mode === 'fixture' ? 'fixture' : 'live',
      intake: letter.extraction.origin?.mode === 'fixture' ? 'fixture' : 'photo',
    },
    ocr: {
      text: source.text,
      lines,
      language: source.language,
      ...(firstPage?.averageConfidence !== undefined ? { averageConfidence: firstPage.averageConfidence } : {}),
    },
    image,
    facts,
    issues: [],
    injectionSpans: letter.extraction.injectionSpans ?? [],
    receipt: {
      ocr_ms: firstPage?.ocrMs ?? null,
      extract_ms: letter.extraction.verificationTelemetry?.extract_ms ?? letter.extraction.origin?.latency_ms ?? null,
      skeptic_ms: letter.extraction.verificationTelemetry?.skeptic_ms ?? null,
      verify_ms: letter.extraction.verificationTelemetry?.verify_ms ?? null,
      total_ms: totalMs,
      extract_model: letter.extraction.verificationTelemetry?.extract_model ?? letter.extraction.origin?.routed_model ?? null,
      skeptic_model: letter.extraction.verificationTelemetry?.skeptic_model ?? null,
      cost_usd: letter.extraction.verificationTelemetry?.cost_usd ?? letter.extraction.origin?.cost_usd ?? null,
      retries: letter.extraction.origin?.retries ?? 0,
      extractorStatus: 'completed',
      skeptic: letter.extraction.verificationTelemetry?.skeptic ?? { status: 'skipped', findings: [] },
    },
  };
}
