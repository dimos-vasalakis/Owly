/**
 * Pure page-to-letter grouping for Owly Stack reader.
 *
 * Merges consecutive non-irrelevant pages into logical "letters" using:
 *   1. The classifier's `continues_previous` signal, AND
 *   2. Simple deterministic heuristics: matching printed reference/account/case
 *      number or matching letterhead sender across adjacent pages.
 *
 * Irrelevant pages never merge into actionable letters and are returned
 * separately so the UI can collapse them cleanly.
 *
 * Browser-safe and Node-safe (zero DOM/Node imports, zero `any`).
 */
import type {
  StackLetterGroup,
  StackLetterPageSpan,
  StackPageClassification,
  StackPageKind,
} from './types.ts';

export interface ClassifiedPageInput {
  index: number;
  label: string;
  text: string;
  classification: StackPageClassification;
}

export interface StackGroupingResult {
  /** Actionable letters (`payment_demand` and `deadline_or_action`), sorted by urgency then page order. */
  actionable: StackLetterGroup[];
  /** Informational letters/pages (`informational`), in page order. */
  informational: StackLetterGroup[];
  /** Irrelevant pages, in page order, ready to collapse in the overview. */
  irrelevant: Array<{ index: number; label: string; why: string }>;
}

const KIND_PRIORITY: Record<StackPageKind, number> = {
  payment_demand: 0,
  deadline_or_action: 1,
  informational: 2,
  irrelevant: 3,
};

const GENERIC_HEADER_RE =
  /^(?:page\s+\d+|synthetic|fictional|demo|sample|confidential|continued|terms\s+and\s+conditions|appendix|attachment|notice|letter|statement|invoice|final\s+notice)/i;

/**
 * Extract a normalized letterhead/sender signature from the top non-empty lines
 * of a page, ignoring generic labels like "SYNTHETIC DEMO" or "Page 2 of 3".
 */
export function extractSenderSignature(text: string): string | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 6 && l.length <= 80);

  for (const line of lines.slice(0, 4)) {
    if (GENERIC_HEADER_RE.test(line)) continue;
    // Skip lines that are mostly digits/dates or key: value fields.
    if (/^\d[\d\s./-]*$/.test(line)) continue;
    if (/^[a-z\s]{2,20}:\s/i.test(line)) continue;
    const normalized = line
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (normalized.length >= 8 && normalized.split(' ').length >= 2) {
      return normalized;
    }
  }
  return null;
}

const REFERENCE_RE =
  /(?:payment\s+ref(?:erence)?|notice\s*(?:id|no\.?|number|#)|case\s*(?:id|no\.?|number|#)|claim\s*(?:id|no\.?|number|#)|invoice\s*(?:id|no\.?|number|#)|account\s*(?:no\.?|number|#)|ref(?:erence)?\s*(?:no\.?|number|#)?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{3,24})/gi;

/** Extract normalized printed reference / notice / case IDs from a page. */
export function extractReferenceTokens(text: string): string[] {
  const tokens = new Set<string>();
  for (const match of text.matchAll(REFERENCE_RE)) {
    const raw = (match[1] ?? '').trim().toUpperCase();
    // Require at least 3 digits so ordinary English words never count as IDs.
    if ((raw.match(/\d/g) ?? []).length >= 3) {
      tokens.add(raw);
    }
  }
  return Array.from(tokens);
}

function sharesReference(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const set = new Set(a);
  return b.some((token) => set.has(token));
}

/**
 * Determine whether `curr` continues `prev` into the same letter.
 * Both pages must be non-irrelevant and consecutive (`curr.index === prev.index + 1`).
 */
export function shouldMergePages(prev: ClassifiedPageInput, curr: ClassifiedPageInput): boolean {
  if (prev.classification.kind === 'irrelevant' || curr.classification.kind === 'irrelevant') {
    return false;
  }
  if (curr.index !== prev.index + 1) {
    return false;
  }
  if (curr.classification.continues_previous) {
    return true;
  }
  const prevRefs = extractReferenceTokens(prev.text);
  const currRefs = extractReferenceTokens(curr.text);
  if (sharesReference(prevRefs, currRefs)) {
    return true;
  }
  const prevSender = extractSenderSignature(prev.text);
  const currSender = extractSenderSignature(curr.text);
  if (prevSender && currSender && prevSender === currSender) {
    // Only merge by sender if the pages don't carry *different* explicit reference IDs.
    if (prevRefs.length > 0 && currRefs.length > 0 && !sharesReference(prevRefs, currRefs)) {
      return false;
    }
    return true;
  }
  return false;
}

function buildGroup(id: string, members: ClassifiedPageInput[]): StackLetterGroup {
  const pageSpans: StackLetterPageSpan[] = [];
  const parts: string[] = [];
  let cursor = 0;

  let kind: StackPageKind = members[0].classification.kind;
  let why = members[0].classification.why;
  let language = members[0].classification.language;
  let injectionDetected = false;

  for (const member of members) {
    if (parts.length > 0) cursor += 2; // '\n\n' between pages
    const pageText = member.text.trim();
    const start = cursor;
    const end = start + pageText.length;
    parts.push(pageText);
    pageSpans.push({ page: member.index, start, end });
    cursor = end;

    if (KIND_PRIORITY[member.classification.kind] < KIND_PRIORITY[kind]) {
      kind = member.classification.kind;
      why = member.classification.why;
      language = member.classification.language;
    }
    if (member.classification.injection_detected) {
      injectionDetected = true;
    }
  }

  const pages = members.map((m) => m.index);
  return {
    id,
    pages,
    startPage: pages[0],
    endPage: pages[pages.length - 1],
    kind,
    language,
    why,
    text: parts.join('\n\n'),
    pageSpans,
    injectionDetected,
  };
}

/**
 * Group classified pages into actionable letters, informational items, and
 * irrelevant pages. Actionable letters are ordered by urgency (`payment_demand`
 * before `deadline_or_action`) and then by earliest page number.
 */
export function groupClassifiedPages(pages: readonly ClassifiedPageInput[]): StackGroupingResult {
  const sorted = [...pages].sort((a, b) => a.index - b.index);
  const irrelevant: Array<{ index: number; label: string; why: string }> = [];
  const rawGroups: ClassifiedPageInput[][] = [];

  for (const page of sorted) {
    if (page.classification.kind === 'irrelevant') {
      irrelevant.push({
        index: page.index,
        label: page.label,
        why: page.classification.why,
      });
      continue;
    }

    const currentGroup = rawGroups[rawGroups.length - 1];
    const lastMember = currentGroup ? currentGroup[currentGroup.length - 1] : null;
    if (lastMember && shouldMergePages(lastMember, page)) {
      currentGroup.push(page);
    } else {
      rawGroups.push([page]);
    }
  }

  const actionable: StackLetterGroup[] = [];
  const informational: StackLetterGroup[] = [];

  rawGroups.forEach((members, idx) => {
    const group = buildGroup(`letter-${idx + 1}`, members);
    if (group.kind === 'payment_demand' || group.kind === 'deadline_or_action') {
      actionable.push(group);
    } else {
      informational.push(group);
    }
  });

  actionable.sort((a, b) => {
    const pDiff = KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
    if (pDiff !== 0) return pDiff;
    return a.startPage - b.startPage;
  });

  return { actionable, informational, irrelevant };
}

/** Format a sorted list of 1-based page numbers cleanly, e.g. "17", "17–18", "2, 4". */
export function formatPageRange(pages: readonly number[]): string {
  if (pages.length === 0) return '';
  if (pages.length === 1) return String(pages[0]);
  const isContiguous = pages.every((p, i) => i === 0 || p === pages[i - 1] + 1);
  if (isContiguous) return `${pages[0]}–${pages[pages.length - 1]}`;
  return pages.join(', ');
}
